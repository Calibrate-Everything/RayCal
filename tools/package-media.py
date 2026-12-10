#!/usr/bin/env python3
"""Package an explicit media author manifest into a new static output directory."""
import argparse
import json
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

from media_delivery import LADDER, package_hls, responsive


def read_jobs(manifest):
    cfg = json.loads(manifest.read_text(encoding="utf-8"))
    if not isinstance(cfg, dict) or set(cfg) != {"version", "assets"} or cfg["version"] != 1:
        raise ValueError("expected a version-1 author manifest with an assets object")
    assets = cfg["assets"]
    if not isinstance(assets, dict) or not assets:
        raise ValueError("assets must be a nonempty object keyed by asset ID")
    jobs = {}
    for key, entry in assets.items():
        if not re.fullmatch(r"[a-zA-Z\d][a-zA-Z\d_-]*", key, re.ASCII):
            raise ValueError(f"{key}: use an alphanumeric asset ID (hyphens and underscores allowed)")
        if (not isinstance(entry, dict) or not {"source", "widths"} <= set(entry)
                or set(entry) - {"source", "widths", "quality", "hls"}):
            raise ValueError(f"{key}: expected source and widths; only quality and hls are optional")
        src = entry["source"]
        if not isinstance(src, str) or not src or Path(src).is_absolute():
            raise ValueError(f"{key}: source must be relative to the author manifest")
        source = (manifest.parent / src).resolve()
        ext = source.suffix.lower()
        movie = ext == ".mp4"
        if not source.is_file() or ext not in {".mp4", ".png", ".jpg", ".jpeg", ".webp"}:
            raise ValueError(f"{key}: source must be a local MP4, PNG, JPEG or WebP")
        widths = entry["widths"]
        if not isinstance(widths, list) or not widths or any(
                w != "native" and (type(w) is not int or w < (2 if movie else 1)) for w in widths):
            raise ValueError(f'{key}: widths must contain positive integer widths or "native"')
        quality = entry.get("quality", 88)
        if type(quality) is not int or not 1 <= quality <= 100 or (movie and "quality" in entry):
            raise ValueError(f"{key}: quality is an image-only integer in [1, 100]")
        hls = entry.get("hls", False)
        if type(hls) is not bool or (hls and not movie):
            raise ValueError(f"{key}: hls must be a boolean and can only be enabled for MP4")
        jobs[key] = source, widths, quality, hls
    return jobs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="version-1 author JSON; source paths are relative to it")
    parser.add_argument("--out", type=Path, required=True, help="new directory for generated assets")
    parser.add_argument("--url-prefix", required=True, help="deployment-independent site-root path, e.g. /media/tutorial")
    args = parser.parse_args()
    prefix = args.url_prefix.rstrip("/")
    if not re.fullmatch(r"(?:/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+", prefix):
        parser.error("--url-prefix must be a root-relative URL path with safe, nonempty path segments")
    out = args.out.absolute()
    if out.exists() or out.is_symlink():
        parser.error(f"{out} already exists; package to a fresh directory")
    try:
        jobs = read_jobs(args.manifest.resolve())
        out.parent.mkdir(parents=True, exist_ok=True)
        # Stage the entire package beside the final directory for an atomic publication.
        with TemporaryDirectory(prefix=".media-", dir=out.parent) as temp:
            staging = Path(temp) / "package"
            staging.mkdir()
            assets = {}
            for key, (source, widths, quality, hls) in jobs.items():
                result = responsive(source, staging, prefix, key, widths, image_quality=quality)
                if hls:
                    parent = staging / "hls" / key
                    parent.parent.mkdir(exist_ok=True)
                    package_hls(source, parent, LADDER)
                    result["hls"] = f"{prefix}/hls/{key}/master.m3u8"
                assets[key] = result
            (staging / "manifest.json").write_text(
                json.dumps({"version": 1, "assets": assets}, indent=2, sort_keys=True) + "\n",
                encoding="utf-8",
            )
            staging.rename(out)
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        parser.exit(1, f"Media packaging failed: {exc}\n")
    print(f"Packaged {len(assets)} assets to {out}")


if __name__ == "__main__":
    main()
