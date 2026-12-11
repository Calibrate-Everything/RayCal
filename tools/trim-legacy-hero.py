"""Trim retired opening encodes only in the generated Pages artifact."""
import json
import re
import sys
from pathlib import Path

root = Path(sys.argv[1]).resolve()
if root.name != "dist" or not (root / "index.html").is_file():
    raise SystemExit("Expected a built dist/ directory")
p = root / "media/manifest.json"
m = json.loads(p.read_text())
assets = m["assets"]
keys = [k for k in assets if re.fullmatch(r"assets/hero/f\d{3}\.jpg", k)
        or k == "assets/video/hero.mp4"]
retired = {v["src"] for k in keys for v in assets.pop(k)["variants"]}
retained = {v["src"] for a in assets.values() for v in a["variants"]}
files = []
for url in sorted(retired - retained):
    if not re.fullmatch(r"/media/(?:f\d{3}-(?:640|1280)\.webp|hero-(?:640|1280)\.mp4)", url):
        raise ValueError(url)
    files.append(root / url.lstrip("/"))
print(f"Removing {len(files)} retired files ({sum(f.stat().st_size for f in files)} bytes) from dist only")
for f in files:
    f.unlink()
p.write_text(json.dumps(m, separators=(",", ":")) + "\n")
