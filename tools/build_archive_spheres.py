# /// script
# requires-python = ">=3.12,<3.15"
# dependencies = ["numpy==2.5.2"]
# ///
"""Build the archive GT spheres from the exact scorer rays.
Run after export_explorer_spheres.py:
  uv run tools/build_archive_spheres.py <psc-ocean/init-study/table3> [--output receipts.json]

Every case in the results roster reads <root>/scorer/<case>/rays.npz (see
scorer_gt.py) and samples every stride-th pixel of the full-resolution scorer
support (about 80 samples across the long side). Featured cases reuse their
denser featured packet. Identical packets (cameras that share one GT) are
stored once under archive/<sha256>.bin. The four runtime fields of each case's
`sphere` entry in archive-media.json are updated in place, and archive packets
that are no longer referenced are removed.
"""
import argparse
from collections import Counter
import json
from pathlib import Path

from scorer_gt import DOMAIN, PRECISION, ScorerGT, digest, packet

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT/'public'
SPHERES = PUBLIC/'explorer/spheres'
MEDIA = PUBLIC/'explorer/archive-media.json'


def read(path, expected=None):
    b = path.read_bytes()
    assert expected is None or digest(b) == expected, path
    return json.loads(b)


def main(table3, out=None, check=False):
    gt = ScorerGT(table3)
    roster = read(PUBLIC/'media/results/meta.json', '12c856d0acb232641b9124d6fd059b86953d41e23e376c0cc20ee293df9d0d3b')
    featured = read(SPHERES/'index.json')
    by_case = {}
    for r in featured.values():
        blob = (SPHERES/r['file']).read_bytes()
        assert digest(blob) == r['sha256'] and len(blob) == 8+6*r['samples'] and r['precision'] == PRECISION
        by_case.setdefault(r['case'], r)
    receipts = {}
    for g in roster:
        for row in g['rows']:
            case = row['case']
            assert case not in receipts
            rays, support, source, h = gt.load(case)
            if case in by_case:
                r = by_case[case]
                assert (r['source'], r['sourceSHA256']) == (source, h)
                receipts[case] = r
                continue
            f, step = packet(rays, support, 80)
            name = f'archive/{digest(f)}.bin'
            p = SPHERES/name
            if not check and not p.exists():
                p.parent.mkdir(parents=True, exist_ok=True)
                p.write_bytes(f)
            assert p.read_bytes() == f
            receipts[case] = dict(case=case, file=name, precision=PRECISION, source=source, sourceSHA256=h,
                                  domain=DOMAIN, validPixels=int(support.sum()),
                                  samples=(len(f)-8)//6, stride=step, sha256=digest(f))
    assert len(receipts) == 1098 and by_case.keys() <= receipts.keys()
    media = read(MEDIA)
    assert media.keys() == receipts.keys()
    for case, r in receipts.items():
        media[case]['sphere'] = {k: r[k] for k in ('file', 'case', 'precision', 'source')}
    data = json.dumps(media, separators=(',', ':'))+'\n'
    generated = {r['file'] for r in receipts.values() if r['file'].startswith('archive/')}
    stale = sorted(p for p in (SPHERES/'archive').glob('*.bin') if str(p.relative_to(SPHERES)) not in generated)
    if check:
        assert MEDIA.read_text() == data and not stale, f'{len(stale)} stale packets or outdated {MEDIA.name}'
    else:
        MEDIA.write_text(data)
        for p in stale:
            p.unlink()
        if out:
            out.write_text(json.dumps(receipts, ensure_ascii=False, separators=(',', ':'))+'\n')
    print(f'{len(receipts)} cases; {len(by_case)} featured reuses; {len(generated)} distinct archive packets; '
          f'{sum((SPHERES/x).stat().st_size for x in generated):,} bytes; {len(stale)} stale packets '
          f'{"found" if check else "removed"}; {Counter(r["precision"] for r in receipts.values())}')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('table3', type=Path)
    p.add_argument('--output', type=Path, help='optional full per-case receipts (hashes, sample counts)')
    p.add_argument('--check', action='store_true', help='verify the committed outputs without writing')
    a = p.parse_args()
    main(a.table3, a.output, a.check)
