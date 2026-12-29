#!/usr/bin/env python3
"""Build all local RayCal responsive images/videos; no network access required."""
import argparse
import concurrent.futures as futures
import json
import shutil
from collections import Counter
from pathlib import Path

from media_delivery import output as run, responsive, size

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/media"


def build(source, stem, force):
    movie = source.suffix == ".mp4"
    group = source.parent.name
    widths = ([640, 1280] if movie or group == "hero" else
              [320, 640, 1280] if group == "video" else [640, 1280, "native"])
    asset = responsive(source, OUT, "/media", stem, widths, force,
                       image_quality=88 if group in ("figures", "results") else 77)
    return source.relative_to(ROOT).as_posix(), asset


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
