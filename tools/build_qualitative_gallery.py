# /// script
# requires-python = ">=3.11"
# dependencies = ["Pillow==13.0.0"]
# ///
"""uv run tools/build_qualitative_gallery.py ../CVPR-2027-Supplement-Review

Use manuscript ref 09795ee88b578c1f722b92a51843e0c9bd512723.
Check every reported metric against the actual typeset plate with pdftotext.
Use native panels, Blender-rendered frame stacks and valid-domain masks, never
pixels or numbers sampled from the flattened plates. No dependency at site build.
"""
import argparse
from hashlib import sha256
import io
import json
import math
from pathlib import Path
import re
import subprocess
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/fig/gallery'
GROUPS = [
    ('main-benchmark', ('euroc','tumvi','kitti-pin','ta-pinhole','re-pinhole')),
    ('wide', ('ta-fisheye','re-fisheye','ta-erp','re-erp')),
    ('brown', tuple(f'dist-c{i:03}' for i in range(4,10))),
    ('brown-fisheye', tuple(f'dist-c{i:03}' for i in range(10,16))),
    ('complex', ('dist-c016','dist-c019','dist-c021','dist-c023')),
]
COLS = [('map','06_gt_raymap','gt'), ('sphere','05_gt_sphere','sphere'),
        ('base','07_error_best_baseline','base'), ('ours','08_error_ours','ours'),
        ('support','09_support_ours','gt')]


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def values(pdf):
    s = subprocess.check_output(['pdftotext','-layout',pdf,'-'],text=True)
    return re.findall(r'(\d+\.\d+°/\d+\.\d+°)\s+(\d+\.\d+°/\d+\.\d+°)\s+(\d+\.\d+%)',s)


def read(path):
    return json.loads(path.read_text())


def alpha(mask, size):
    # Same native binary domain, 300px tile letterboxing and integer offsets
    # as the publication's panel_layers.panel_alpha. Antialias only the edge.
    mask = mask.convert('L')
    if mask.width != mask.height:
        side = 300
        scale = side / max(mask.size)
        w,h = (max(1,round(d*scale)) for d in mask.size)
        f = math.ceil(max(mask.size)/side)
        tile = Image.new('L',(side*f,side*f))
        tile.paste(mask.resize((w*f,h*f),Image.Resampling.NEAREST),
                   (((side-w)//2)*f,((side-h)//2)*f))
        mask = tile
    return mask.resize(size, Image.Resampling.LANCZOS)


def save_panel(im, path, stack=False):
    path.parent.mkdir(parents=True,exist_ok=True)
    for size, suffix in [(360 if stack else 300,''),(150,'-150')]:
        view = im.copy()
        view.thumbnail((size,size),Image.Resampling.LANCZOS)
        view.save(path.with_name(path.name+suffix+'.webp'),lossless=not stack,quality=87,method=4)


def main(paper):
    fig = paper/'fig/supp-qual'
    source = paper/'fig/source/supp-qual'
    pack = source/'panels.zip'
    assert digest(pack)=='d392773954152a0f142b8d393189d43260e361317976fd1e61e2747b8e4b3151'
    scores = {s['id']:s for s in read(source/'support-scores.json')['rows']}
    stacks = read(source/'stack-provenance.json')['cases']
    rows = read(fig/'rows.json')
    main_rows = read(ROOT/'public/fig/scientific.json')['cases']
    def mainpair(ns):
        return '/'.join((f'{v:.1f}' if v>=10 else f'{v:.2f}')+'°' for v in ns)
    expected = [(mainpair(r['best']),mainpair(r['ours']),f"{r['support']:.2f}%") for r in main_rows]
    assert len(main_rows)==6 and sorted(expected)==sorted(values(paper/'fig/qualitative.pdf'))
    assert len(rows)==len(scores)==len(stacks)==50
    result = []
    with ZipFile(pack) as z:
        for fig_index,(name,groups) in enumerate(GROUPS,1):
            selection = [r for r in rows if r['group'] in groups]
            assert [r['id'] for r in selection]==[f'{g}-{i}' for g in groups for i in range(2)]
            verified = []
            for r in selection:
                rid=r['id']
                sc=scores[rid]
                assert sc['case']==r['case'] and sc['threshold']==1
                n,d = sc['supported_pixels'],sc['valid_pixels']
                assert 0<=n<=d and d>0
                pct = f'{100*n/d:.2f}'
                method,a,b=r['best']
                x,y=r['ours']
                verified.append((f'{a:.2f}°/{b:.2f}°',f'{x:.2f}°/{y:.2f}°',pct+'%'))
                stack=fig/'stacks'/f'{rid}.png'
                assert digest(stack)==stacks[rid]['png_sha256']
                im=Image.open(stack).convert('RGBA')
                save_panel(im.crop(im.getchannel('A').getbbox()),OUT/rid/'stack',True)
                for col,panel,domain in COLS:
                    im=Image.open(io.BytesIO(z.read(f'supp-qualitative-assets/panels/{rid}/{panel}.jpg'))).convert('RGB')
                    im.putalpha(alpha(Image.open(source/'masks'/rid/(domain+'.png')),im.size))
                    save_panel(im,OUT/rid/col)
                result.append(dict(fig=f'S{fig_index}',id=rid,title=r['title'].removeprefix('Distortion: '),
                                   sequence=r['label'],case=r['case'],baseline=method,
                                   best=[a,b],ours=[x,y],support=float(pct)))
            assert verified==values(fig/(name+'.pdf')), name
            print(f'Figure S{fig_index}: {len(verified)} rows checked against {name}.pdf')
    assert len({r['id'] for r in result})==50
    (OUT/'cases.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
    print('Figure 4 and S1–S5: all 56 rows, 336 displayed panels.')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('paper',type=Path)
    main(parser.parse_args().paper)
