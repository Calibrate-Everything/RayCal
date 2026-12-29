# /// script
# requires-python = ">=3.11"
# dependencies = ["Pillow==13.0.0"]
# ///
"""Verify Standard previews and write their provenance; uv run tools/build_standard_previews.py [--check].

Use each benchmark case's *published* GT sphere, not a generic camera model.
Pins refer to manuscript 09795ee88b578c1f722b92a51843e0c9bd512723.
"""
from argparse import ArgumentParser
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
from zipfile import ZipFile

from PIL import Image
from build_qualitative_gallery import alpha

ROOT = Path(__file__).resolve().parents[1]
CASES = {
    'EuRoC · pinhole': ('euroc', 'euroc-pool60'),
    'TUM-VI · fisheye': ('tumvi', 'tumvi-pool60'),
    'KITTI-360 · pinhole': ('kitti-pin', 'kitti360-pool60'),
    'TartanAir V2 · pinhole': ('ta-pinhole', 'tartanair-pool60'),
    'TartanAir V2 · fisheye': ('ta-fisheye', 'tartanair-pool60'),
    'TartanAir V2 · panorama': ('ta-erp', 'tartanair-pool60'),
    'Replica · pinhole': ('re-pinhole', 'replica-clean'),
    'Replica · fisheye': ('re-fisheye', 'replica-clean'),
    'Replica · panorama': ('re-erp', 'replica-clean'),
}


def pinned(path, pin):
    data = path.read_bytes()
    assert sha256(data).hexdigest() == pin, path
    return data


def main(paper, check):
    src = paper / 'fig/source/supp-qual'
    assert re.findall(r"standard\('([^']+)'", (ROOT/'src/lib/quantitative-results.ts').read_text()) == list(CASES)
    rows = json.loads(pinned(paper/'fig/supp-qual/rows.json', 'b90cade2b77a922959412b407e19409248913828d55a7e5fe76b0ba20cec77d3'))
    manifest = json.loads(pinned(src/'masks/manifest.json', 'db92a6b9a77ad76f0c51329d15e5444b999cddaacf35a05975083e07ba91dbad'))
    receipt = {}
    with ZipFile(BytesIO(pinned(src/'panels.zip', 'd392773954152a0f142b8d393189d43260e361317976fd1e61e2747b8e4b3151'))) as panels:
        for name, (group, pool) in CASES.items():
            example = group + '-0'
            row, = [r for r in rows if r['id'] == example and r['group'] == group and r['kind'] == 'main']
            m, = [r for r in manifest['rows'] if r['id'] == example and r['case'] == row['case']]
            scorer_input = f"{pool}/scorer/{row['case']}/rays.npz"
            assert m['gt_source'].endswith('/' + scorer_input)
            mask = m['masks']['sphere']
            assert mask['file'] == f'{example}/sphere.png'
            panel = f'supp-qualitative-assets/panels/{example}/05_gt_sphere.jpg'
            jpg = panels.read(panel)
            img = Image.open(BytesIO(jpg)).convert('RGB')
            img.putalpha(alpha(Image.open(BytesIO(pinned(src/'masks'/mask['file'], mask['sha256']))), img.size))
            img.thumbnail((150,150), Image.Resampling.LANCZOS)
            encoded = BytesIO()
            img.save(encoded, format='WEBP', lossless=True, quality=87, method=4)
            # Compare decoded RGBA, independent of WebP encoder version.
            asset = f'gallery/{example}/sphere-150.webp'
            served = Image.open(ROOT/'public/fig'/asset).convert('RGBA')
            assert img.size == served.size == (150, 150)
            assert Image.open(encoded).convert('RGBA').tobytes() == served.tobytes(), asset
            receipt[name] = dict(sequence=row['label'], case=row['case'], scorer_input=scorer_input,
                                 recorded_gt_sha256=m['gt_sha256'], native_panel=panel,
                                 panel_sha256=sha256(jpg).hexdigest(), mask_sha256=mask['sha256'], asset=asset)
            print(name, row['label'], 'OK')
    out = ROOT/'public/fig/quantitative/standard-provenance.json'
    data = json.dumps(receipt, ensure_ascii=False, indent=2) + '\n'
    if check:
        assert out.read_text() == data
    else:
        out.write_text(data)


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('paper', type=Path, nargs='?', default=ROOT.parent/'CVPR-2027-Supplement-Review')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    main(args.paper, args.check)
