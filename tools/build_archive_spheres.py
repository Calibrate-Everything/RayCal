# /// script
# requires-python = ">=3.12,<3.15"
# dependencies = ["numpy==2.5.2", "Pillow==12.3.0", "scipy==1.18.1"]
# ///
"""Recover display-only GT rays for the archive. Run: uv run tools/build_archive_spheres.py

Reuse the higher-resolution case-matched gallery clouds first. Otherwise decode the
*same row's* measured GT direction map, never the sphere projection, an analytic
surrogate, or a neighbor's camera. The support panel independently encodes the
scorer domain (invalid=white, valid red<=196 BEFORE JPEG). Use only a conservative
interior, not a claimed reconstruction of the full-resolution scorer mask.
"""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import struct
import subprocess

import numpy as np
from PIL import Image
from scipy.ndimage import binary_erosion

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT/'public'
SPHERES = PUBLIC/'explorer/spheres'
ARCHIVE = '92c4c4d98d44705d7cda134b7a97f5c4723433f4'
SQUARE = np.ones((7,7), dtype=bool)


def digest(b):
    return sha256(b).hexdigest()


def read(path, expected):
    b = path.read_bytes()
    assert digest(b) == expected, path
    return json.loads(b)


def crop(sprite, row, h, i):
    # build_results.py places 4-px gaps plus 12 extra after frames, GT and errors.
    widths = row['widths']
    x = sum(widths[:i]) + 4*i + 12*sum(k < i for k in (3,5,7))
    y = row['y']
    w = widths[i]
    assert x+w <= sprite.width and y+h <= sprite.height
    return np.asarray(sprite.crop((x, y, x+w, y+h)))


def packet(rgb, support, mask):
    assert rgb.shape == support.shape and rgb.shape[2] == 3
    # GT invalid=neutral gray (decoded length ~0); reject non-unit RGB values.
    r = rgb.astype(np.float64)/127.5 - 1
    norm = np.linalg.norm(r, axis=-1)
    # Support intensity never supplies a direction. This independently-rendered
    # GT domain is white only outside scorer support (black = valid no tracks).
    interior = binary_erosion((support[:,:,0] < 205) & (np.abs(norm-1) < .12),
                              structure=SQUARE, border_value=0)
    if mask is not None:
        # Independent cross-check: no accepted sample may lie in a verified
        # case-specific mask's exterior, even BEFORE using that mask.
        assert not (interior & ~mask).any()
        interior &= binary_erosion(mask, structure=SQUARE, border_value=0)
    ok = interior & (np.abs(norm-1) < .035)
    step = max(1, round(max(norm.shape)/80))
    ix = (slice(step//2,None,step),)*2
    a = r[ix][ok[ix]]
    assert len(a) > 500 and np.isfinite(a).all()
    q = np.rint(a/np.linalg.norm(a,axis=1)[:,None]*32767).astype('<i2')
    return b'RGB8'+struct.pack('<I',len(q))+q.tobytes(), step


def main(out, check=False):
    roster = read(PUBLIC/'media/results/meta.json','12c856d0acb232641b9124d6fd059b86953d41e23e376c0cc20ee293df9d0d3b')
    domains = read(PUBLIC/'explorer/domains/index.json','a806c2f2819ffff4f5d90237c5ab9d9dba8e95eaf085a24874f72ed813034dc6')['groups']
    featured = read(SPHERES/'index.json','5afdd6953a87bf70087159369dfb6bd2af9f2df0fbb6893366bf9b18def7130c')
    # Only byte-identical complete buffers are reused; camera family and case labels
    # are never a deduplication key. Always retain the actual source for each case.
    by_case = {}
    for r in featured.values():
        blob = (SPHERES/r['file']).read_bytes()
        assert digest(blob) == r['sha256'] and len(blob) == 8+6*r['samples']
        if r['case'] not in by_case or blob[:4] == b'RAYS':
            by_case[r['case']] = r
    blobs = {r['sha256']:r['file'] for r in by_case.values()}
    receipts = {}
    for g in roster:
        gid = g['id']
        rel = f'assets/results/{gid}.jpg'
        path = ROOT/rel
        source_hash = digest(path.read_bytes())
        # The original row roster and the whole sprite must match archived sources.
        assert subprocess.check_output(['git','-C',str(ROOT),'rev-parse',f'{ARCHIVE}:{rel}']).strip() == subprocess.check_output(['git','-C',str(ROOT),'hash-object',str(path)]).strip()
        with Image.open(path) as sprite:
            assert sprite.size == (g['width'],g['height']) and sprite.mode == 'RGB'
            for row in g['rows']:
                case = row['case']
                assert case not in receipts and len(row['widths']) == 9
                rgb = crop(sprite,row,g['ph'],5)
                support = crop(sprite,row,g['ph'],8)
                ref = domains.get(gid,{}).get(case,{}).get('map')
                mask = None
                if ref == 'opaque':
                    mask = np.ones(rgb.shape[:2], dtype=bool)
                elif ref:
                    file = PUBLIC/'explorer/domains'/ref
                    assert digest(file.read_bytes())+'.png' == ref
                    with Image.open(file) as im:
                        mask = np.asarray(im.getchannel('A').resize(rgb.shape[1::-1],Image.Resampling.NEAREST)) == 255
                f, step = packet(rgb,support,mask)
                if case in by_case:
                    receipts[case] = by_case[case]
                    continue
                h = digest(f)
                name = blobs.setdefault(h, f'archive/{h}.bin')
                p = SPHERES/name
                if not check and not p.exists():
                    p.parent.mkdir(parents=True,exist_ok=True)
                    p.write_bytes(f)
                assert p.read_bytes() == f
                receipts[case] = dict(case=case,file=name,precision='approximate • sampled 8-bit JPEG GT ray map',
                    source=f'{rel}, GT map at row y={row["y"]}',sourceSHA256=source_hash,
                    domain='Same-row GT support panel interior; rejects borders, invalid and non-unit colors'
                        + ('; verified scorer mask intersection' if ref else ''),
                    samples=(len(f)-8)//6,stride=step,sha256=h)
    assert len(receipts) == 1098 and by_case.keys() <= receipts.keys()
    data = (json.dumps(receipts,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    if not check:
        out.write_bytes(data)
    assert out.read_bytes() == data
    generated = {r['file'] for r in receipts.values() if r['file'].startswith('archive/')}
    assert generated == {str(p.relative_to(SPHERES)) for p in (SPHERES/'archive').glob('*.bin')}
    print(f'{len(receipts)} verified joins; {len(by_case)} existing case matches; {len(generated)} new distinct packets; '
          f'{sum((SPHERES/x).stat().st_size for x in generated):,} bytes; {Counter(r["precision"] for r in receipts.values())}')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--output',type=Path,default=Path('/tmp/raycal-archive-spheres.json'))
    p.add_argument('--check',action='store_true')
    a = p.parse_args()
    main(a.output,a.check)
