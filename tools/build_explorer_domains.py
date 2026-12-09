# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["Pillow==13.0.0", "numpy>=2,<3", "scipy>=1.14,<2"]
# ///
"""Reconstruct case-specific alpha for the archive's original unletterboxed crops."""
import argparse
from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import ConvexHull
from build_qualitative_gallery import alpha as gallery_alpha

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
OUT = PUBLIC / 'explorer/domains'
REV = '09795ee88b578c1f722b92a51843e0c9bd512723'
PANELS = ('sphere', 'map', 'base', 'ours', 'support')


def read(path):
    return json.loads(path.read_bytes())


def main(paper, check):
    # Pin actual bytes (including dirty working copies), not just the branch name.
    # Only Git-tracked, unmodified source files from this manuscript revision qualify.
    source = paper / 'fig/source'
    archive = PUBLIC / 'media/results/meta.json'
    assert sha256(archive.read_bytes()).hexdigest() == '12c856d0acb232641b9124d6fd059b86953d41e23e376c0cc20ee293df9d0d3b'
    tracked = dict(line.split('\t')[::-1] for line in subprocess.check_output(
        ['git','-C',str(paper),'ls-tree','-r',REV,'fig'],text=True).splitlines())

    def pinned(path):
        import hashlib
        data = path.read_bytes()
        blob = hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
        assert tracked[str(path.relative_to(paper))].endswith(' '+blob), path
        return path

    rows = {r['case']:(g,r) for g in read(archive) for r in g['rows']}
    groups = {}
    images = {}

    def record(case, panel, value):
        g, r = rows[case]
        masks = groups.setdefault(g['id'],{}).setdefault(case,{})
        # Distinct independent sources for one panel must agree.
        assert masks.setdefault(panel,value) == value, (case,panel)

    def encode(mask):
        mask = mask.convert('L')
        assert sum(mask.histogram()[1:255]) == 0
        if mask.getextrema() == (255,255):
            return 'opaque'
        # The browser reads the alpha channel, not PNG luminance.
        im = Image.new('LA',mask.size,(255,255))
        im.putalpha(mask)
        buf = BytesIO()
        im.save(buf,format='PNG')
        data = buf.getvalue()
        name = sha256(data).hexdigest()+'.png'
        images[name] = data
        return name

    # supcorr.py counts scoring support intersected with finite, nonzero ours.
    # A full intersection proves a full GT domain, even on a retried estimate.
    # For the ours panel require an exact score pair as well. A partial count
    # can never establish spatial correspondence to any other case's silhouette.
    pinned(source/'figure5/original/scripts/supcorr.py')
    pinned(source/'figure4/original/scripts/build.py')
    stats = [json.loads(l) for l in pinned(source/'figure5/original/supcorr.jsonl').read_text().splitlines()]
    assert len(stats) == len(rows) == len({x['case'] for x in stats}) == 1098
    for x in stats:
        case = x['case']
        g,r = rows[case]
        assert x['gid']==g['id'] and x['status']=='ok'
        if x['n_valid']==x['W']*x['H']:
            for key in ('map','support'):
                record(case,key,'opaque')
            if r['ours']==[x['mean_err'],x['p90_err']]:
                record(case,'ours','opaque')

    masks = source/'supp-qual/masks'
    roster = {r['id']:r for r in read(pinned(paper/'fig/supp-qual/rows.json'))}
    manifest = read(pinned(masks/'manifest.json'))['rows']
    assert len(roster)==len(manifest)==len({x['id'] for x in manifest})==50
    gallery = {r['id']:r for r in read(PUBLIC/'fig/gallery/cases.json')}
    for entry in manifest:
        rid,case = entry['id'],entry['case']
        g,r = rows[case]
        p = roster[rid]
        assert p['case']==case==gallery[rid]['case'] and p['group']==g['id']
        assert (p['best'],p['ours'],p['label'])==(r['best'],r['ours'],r['label'])
        assert p['best'][0]==entry['baseline']['method']
        for panel,kind in zip(PANELS,('sphere','gt','base','ours','gt')):
            receipt = entry['masks'][kind]
            path = masks/receipt['file']
            assert sha256(path.read_bytes()).hexdigest()==receipt['sha256']
            mask = Image.open(path).convert('L')
            assert list(mask.size[::-1])==receipt['shape_hw'] and mask.histogram()[255]==receipt['opaque_pixels']
            # Check both public gallery resolutions against the publication's
            # independent letterboxing path. Never use the padded tile in the archive.
            for suffix in ('','-150'):
                f = PUBLIC/'fig/gallery'/rid/(panel+suffix+'.webp')
                view = Image.open(f).convert('RGBA')
                expected = gallery_alpha(mask,(300,300))
                if suffix:
                    # Match Pillow's RGBA thumbnail/filter from the gallery exporter.
                    im = Image.new('RGBA',(300,300))
                    im.putalpha(expected)
                    im.thumbnail((150,150),Image.Resampling.LANCZOS)
                    expected = im.getchannel('A')
                assert view.size==expected.size and view.getchannel('A').tobytes()==expected.tobytes(), f
            record(case,panel,encode(mask))

    # The publication exports its raw masks BEFORE letterboxing. For the
    # sphere only, reproduce its hull from native, uncompressed sphere RGB.
    # Never threshold the lossy strip and never infer a method domain from GT.
    pinned(source/'figure4/render_raw.py')
    for key in ('pinhole','fisheye','multimodal','shear','erp','ucm','figure5'):
        folder = source/'figure4/data'/key
        info = read(pinned(folder/'info.json'))
        case = info['case']
        g,r = rows[case]
        assert info['sequence']==r['label']
        with np.load(pinned(folder/'data.npz'),allow_pickle=False) as z:
            for panel,field in (('map','scoring_mask'),('support','scoring_mask'),('base','base_valid'),('ours','ours_valid')):
                if panel=='base' and r['best']!=[info['baseline'],*info['baseline_mean_p90_deg']]: continue
                if panel=='ours' and r['ours']!=info['ours_mean_p90_deg']: continue
                a = z[field]
                assert a.dtype == np.bool_ and a.shape == (info['height'],info['width'])
                record(case,panel,encode(Image.fromarray(a)))
        native = Image.open(pinned(folder/'gt_sphere.png')).convert('RGB')
        assert native.size==(240,240)
        y,x = np.where(np.asarray(native).min(axis=2)<255)
        pts = np.column_stack((x,y))
        mask = Image.new('L',native.size)
        ImageDraw.Draw(mask).polygon([tuple(p) for p in pts[ConvexHull(pts).vertices]],fill=255)
        record(case,'sphere',encode(mask))

    values = [v for group in groups.values() for case in group.values() for v in case.values()]
    counts = Counter(k for group in groups.values() for case in group.values() for k in case)
    assert set(images)==set(values)-{'opaque'}
    output = dict(images)
    output['index.json'] = (json.dumps(dict(version=1,groups=groups),sort_keys=True,separators=(',',':'))+'\n').encode()
    OUT.mkdir(parents=True,exist_ok=True)
    if not check:
        for name,data in output.items():
            (OUT/name).write_bytes(data)
    for name,data in output.items():
        assert (OUT/name).read_bytes()==data,name
    assert {p.name for p in OUT.glob('*.png')}==set(images)
    print(f'{sum(map(len,groups.values()))}/{len(rows)} cases, {len(groups)} groups; {len(values)}/{5*len(rows)} panel entries '
          f'({values.count("opaque")} opaque, {len(values)-values.count("opaque")} references to {len(images)} alpha PNGs); {dict(sorted(counts.items()))}. '
          'Verified 50 gallery cases × 5 panels × 2 resolutions.')


if __name__=='__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('paper',type=Path)
    cli.add_argument('--check',action='store_true',help='Validate existing assets without writing them')
    args = cli.parse_args()
    main(args.paper.resolve(),args.check)
