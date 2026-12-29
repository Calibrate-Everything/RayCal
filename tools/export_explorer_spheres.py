"""Export the featured GT spheres from the exact scorer rays.
Run: python tools/export_explorer_spheres.py <psc-ocean/init-study/table3>
Each featured case reads <root>/scorer/<case>/rays.npz (see scorer_gt.py), samples
every stride-th pixel of the full-resolution scorer support (about 120 samples
across the long side) and writes a RAYS packet: 4-byte tag, uint32-LE count,
count signed-normalized int16-LE XYZ triplets in native forward/left/up.
"""
from pathlib import Path
import json, sys

from scorer_gt import DOMAIN, PRECISION, ScorerGT, digest, packet

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'public/explorer/spheres'


def main(table3):
    gt = ScorerGT(table3)
    OUT.mkdir(exist_ok=True, parents=True)
    features = json.loads((ROOT/'public/explorer/featured.json').read_text())
    by_key = {}
    for row in features:
        key, case = row['key'], row['case']
        rays, support, source, h = gt.load(case)
        f, step = packet(rays, support, 120)
        (OUT/(key+'.bin')).write_bytes(f)
        by_key[key] = dict(file=key+'.bin', samples=(len(f)-8)//6, stride=step, sha256=digest(f),
                           precision=PRECISION, case=case, source=source, sourceSHA256=h,
                           domain=DOMAIN, validPixels=int(support.sum()))
    assert len(by_key) == len(features) == 56
    (OUT/'index.json').write_text(json.dumps(by_key, indent=1, ensure_ascii=False)+'\n')
    print('Exported', len(by_key), 'clouds from exact scorer GT.')


if __name__ == '__main__':
    main(Path(sys.argv[1]))
