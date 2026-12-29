"""Check a built Pages artifact without a network connection (Python standard library)."""
import argparse
import filecmp
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("dist", nargs="?", default="dist", type=Path)
parser.add_argument("--base", default="/RayCal/")
args = parser.parse_args()
dist = args.dist.resolve()
base = args.base.rstrip("/") + "/"
origin = "https://artifact.invalid"
canonical = "https://calibrate-everything.github.io/RayCal/"
checked = set()


def asset(url, source):
    if not url or url.startswith(("#", "data:", "blob:")):
        return
    absolute = urlsplit(urljoin(origin + base + source, url))
    assert absolute.netloc == "artifact.invalid" and absolute.scheme == "https", (source, url)
    name = unquote(absolute.path)
    assert name.startswith(base), (source, url)
    path = (dist / name[len(base):]).resolve()
    assert path.is_relative_to(dist) and path.exists(), (source, url)
    checked.add(path)


class AssetParser(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.source = source
        self.canonicals = []
        self.robots = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta" and attrs.get("name") == "robots":
            self.robots.append(attrs["content"])
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonicals.append(attrs["href"])
            return
        for k, v in attrs.items():
            if not v:
                continue
            if k == "href" and tag == "a" and urlsplit(v).scheme:
                continue  # Reader-followed links are not runtime dependencies.
            if k in ("href", "src", "poster", "component-url", "renderer-url",
                     "data-base", "data-media", "data-film", "data-rf-src"):
                asset(v, self.source)
            elif k == "srcset":
                for candidate in v.split(","):
                    asset(candidate.strip().split()[0], self.source)
            elif k == "data-sources":
                for variant in json.loads(v):
                    asset(variant["url"], self.source)


for p in dist.rglob("*.html"):
    hp = AssetParser(p.relative_to(dist).as_posix())
    hp.feed(p.read_text())
    if hp.source == "index.html":
        assert hp.canonicals == [canonical], hp.canonicals
        assert ("noindex" in ",".join(hp.robots)) == (base != "/RayCal/"), hp.robots

for p in dist.rglob("*.css"):
    for url in re.findall(r"""url\(\s*['"]?([^'")]+)['"]?\s*\)""", p.read_text()):
        asset(url, p.relative_to(dist).as_posix())


def data(name):
    return json.loads((dist / name).read_text())


# These files are addressed by client-side controls, not HTML's src/srcset.
for group in data("media/manifest.json")["assets"].values():
    for v in group["variants"]:
        asset(base.rstrip("/") + v["src"], "")
for variants in data("fig-sizes/index.json").values():
    for _, image in variants:
        asset(image, "")
for case in data("explorer/featured.json"):
    for panel in ("stack", "sphere", "base", "ours", "support"):
        asset(case["path"] + panel + ".webp", "")
for record in data("explorer/videos/index.json").values():
    asset(record["src"], "")
    if record.get("webm"):
        asset(record["webm"], "")
for sphere in data("explorer/spheres/index.json").values():
    asset("explorer/spheres/" + sphere["file"], "")
for row in data("explorer/archive-media.json").values():
    if row.get("stack"):
        asset(row["stack"], "")
    if row.get("sphere"):
        asset("explorer/spheres/" + row["sphere"]["file"], "")
for group in data("explorer/domains/index.json")["groups"].values():
    for case in group.values():
        for mask in case.values():
            if mask != "opaque":
                asset("explorer/domains/" + mask, "")
for group in data("media/results/meta.json"):
    for i in range((len(group["rows"]) + 3) // 4):
        asset(f"explorer/strips/{group['id']}-{i}.jpg", "")
for seed in data("sphere/method/provenance.json")["seeds"]:
    asset("sphere/method/" + seed["file"], "")

# GitHub Pages publishes dist alone: no symlinks or fallback to the source tree.
public = Path(__file__).resolve().parents[1] / "public"
copied = 0
for p in public.rglob("*"):
    if p.is_file():
        output = dist / p.relative_to(public)
        assert not output.is_symlink() and filecmp.cmp(p, output, shallow=False), output
        copied += 1

print(f"{copied} public files copied intact; {len(checked)} local asset targets verified at {base}")
