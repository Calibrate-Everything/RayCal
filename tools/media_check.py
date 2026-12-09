#!/usr/bin/env python3
"""Check source coverage, metadata, video usability and bytes by group. Run after media.py."""
from collections import defaultdict
import json
import struct
from pathlib import Path
from media import ROOT, OUT, run, size


def probe(p):
    return json.loads(run("ffprobe", "-v", "error", "-show_entries",
                          "stream=codec_name,codec_type,pix_fmt:format=duration",
                          "-of", "json", p))


def faststart(p):
    with p.open("rb") as f:
        while header := f.read(8):
            length, atom = struct.unpack(">I4s", header)
            if atom == b"mdat" or length < 8:
                return False
            if atom == b"moov":
                return True
            f.seek(length - 8, 1)
    return False


def main():
    manifest = json.loads((OUT / "manifest.json").read_text())
    assets = manifest["assets"]
    assert manifest["version"] == 1
    sources = {p.relative_to(ROOT).as_posix() for group in ("hero", "video", "figures", "results")
               for p in (ROOT / "assets" / group).iterdir() if p.suffix in (".jpg", ".png", ".mp4")}
    assert set(assets) == sources, "manifest coverage mismatch"
    assert (OUT / "results/meta.json").read_bytes() == (ROOT / "assets/results/meta.json").read_bytes()
    totals = defaultdict(lambda: [0, 0, 0, 0])
    urls = set()
    for src, asset in assets.items():
        source = ROOT / src
        ow, oh = size(source)
        assert (ow, oh) == (asset["width"], asset["height"]), src
        vs = asset["variants"]
        widths = [v["width"] for v in vs]
        assert widths and widths == sorted(set(widths)) and max(widths) <= ow, src
        if src.endswith(".mp4"):
            original = probe(source)
        for v in vs:
            url = v["src"]
            assert url.startswith("/media/") and url not in urls, url
            urls.add(url)
            dest = ROOT / "public" / url.lstrip("/")
            assert dest.stat().st_size == v["bytes"] > 0, url
            w, h = size(dest)
            assert (w,h) == (v["width"],v["height"]) and abs(h-w*oh/ow) <= 1.01, url
            if src.endswith(".mp4"):
                p = probe(dest)
                video = next(s for s in p["streams"] if s["codec_type"] == "video")
                assert video["codec_name"] == "h264" and video["pix_fmt"] == "yuv420p", url
                assert abs(float(original["format"]["duration"])-float(p["format"]["duration"])) < 0.15, url
                assert {s["codec_type"] for s in p["streams"]} == {s["codec_type"] for s in original["streams"]}, url
                assert faststart(dest), url
        group = totals[(source.parent.name, source.suffix)]
        group[0] += source.stat().st_size
        group[1] += vs[0]["bytes"]
        group[2] += vs[-1]["bytes"]
        group[3] += sum(v["bytes"] for v in vs)
    print("group format        original       smallest        largest    all variants (bytes)")
    for key, nums in totals.items():
        print(f"{key[0]:8s} {key[1]:4s}", " ".join(f"{n:14,}" for n in nums))
    print(f"Validated {len(assets)} sources and {len(urls)} outputs.")


if __name__ == "__main__":
    main()
