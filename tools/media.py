#!/usr/bin/env python3
"""Build all local RayCal responsive images/videos; no network access required."""
import argparse
import concurrent.futures as futures
import json
import os
import shutil
import shutil
import subprocess as sp
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/media"


FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = shutil.which("ffprobe") or "ffprobe"


def run(*args):
    return sp.check_output([str(x) for x in args], text=True).strip()


def size(path):
    if path.suffix == ".mp4":
        dims = run(FFPROBE, "-v", "error", "-select_streams", "v:0",
                   "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", path)
    elif shutil.which("magick"):
        dims = run("magick", "identify", "-ping", "-format", "%wx%h", path)
    else:  # hosts without ImageMagick
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    return tuple(map(int, dims.split("x")))


def build(source, stem, force):
    width, height = size(source)
    movie = source.suffix == ".mp4"
    group = source.parent.name
    targets = ([640, 1280] if movie or group == "hero" else
               [320, 640, 1280] if group == "video" else [640, 1280, width])
    variants = []
    for w in sorted({min(width, t) for t in targets}):
        dest = OUT / f"{stem}-{w}{'.mp4' if movie else '.webp'}"
        if force or not dest.exists() or dest.stat().st_mtime < source.stat().st_mtime:
            tmp = dest.with_name("." + dest.name)
            try:
                if movie:
                    # H.264 + AAC works natively on iOS, Android and desktop. Never upscale.
                    run(FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                        "-threads", "3", "-i", source, "-map", "0:v:0", "-map", "0:a?",
                        "-vf", f"scale={w}:-2:flags=lanczos", "-filter_threads", "2",
                        "-c:v", "libx264", "-threads", "4", "-preset", "fast", "-crf", "26",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k",
                        "-map_metadata", "-1", "-movflags", "+faststart", tmp)
                elif not shutil.which("magick"):  # Pillow fallback: same sizes and qualities
                    from PIL import Image
                    with Image.open(source) as im:
                        im = im.convert("RGB")
                        if im.width > w:
                            im = im.resize((w, round(im.height * w / im.width)), Image.Resampling.LANCZOS)
                        im.save(tmp, "WEBP", method=4,
                                quality=88 if group in ("figures", "results") else 77)
                else:
                    run("magick", "-limit", "thread", "1", source, "-resize", f"{w}x>",
                        "-strip", "-define", "webp:method=4", "-quality",
                        "88" if group in ("figures", "results") else "77", tmp)
                tmp.replace(dest)
            finally:
                tmp.unlink(missing_ok=True)
        actual_w, actual_h = size(dest)
        if w != actual_w:
            raise ValueError(f"{dest}: expected width {w}, got {actual_w}")
        variants.append(dict(width=w, height=actual_h, bytes=dest.stat().st_size,
                             src=f"/media/{dest.name}"))
    return source.relative_to(ROOT).as_posix(), dict(width=width, height=height, variants=variants)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", type=int, default=3, choices=range(1, 17))
    parser.add_argument("--force", action="store_true", help="Re-encode after changing codec settings.")
    args = parser.parse_args()
    sources = sorted(p for d in ("video", "hero", "results", "figures")
                     for p in (ROOT / "assets" / d).iterdir() if p.suffix in (".mp4", ".jpg", ".png"))
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "results").mkdir(exist_ok=True)
    shutil.copyfile(ROOT / "assets/results/meta.json", OUT / "results/meta.json")
    def key(p):
        return p.stem, p.suffix == ".mp4"
    counts = Counter(map(key, sources))
    names = {p: p.stem if counts[key(p)] == 1 else f"{p.parent.name}-{p.stem}" for p in sources}
    if len(set((names[p], key(p)[1]) for p in sources)) != len(sources):
        raise ValueError("Ambiguous output filenames; rename conflicting inputs.")
    manifest = {}
    # Video and image pools are bounded independently to avoid starving either workload.
    with futures.ThreadPoolExecutor(max_workers=min(args.jobs, 2)) as videos, futures.ThreadPoolExecutor(max_workers=args.jobs) as images:
        tasks = [(videos if p.suffix == ".mp4" else images).submit(build, p, names[p], args.force) for p in sources]
        for done in futures.as_completed(tasks):
            path, data = done.result()
            manifest[path] = data
    tmp = OUT / ".manifest.tmp"
    tmp.write_text(json.dumps(dict(version=1, assets=manifest), separators=(",", ":"), sort_keys=True) + "\n")
    tmp.replace(OUT / "manifest.json")
    variants = [v for a in manifest.values() for v in a["variants"]]
    print(f"{len(manifest)} sources, {len(variants)} variants, {sum(v['bytes'] for v in variants):,} bytes")


if __name__ == "__main__":
    main()
