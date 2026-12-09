# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["numpy>=2,<3", "Pillow>=11,<14", "scipy>=1.14,<2", "matplotlib>=3.9,<4"]
# ///
"""uv run tools/build_scientific_figures.py /path/to/CVPR-2027-Spherical-Calibration

Build figure 3–5 panels and their label/plot data, not screenshots or PDFs.
Uses the publication's own panel-only renderers (which write to its .cache),
not experimental solves. The static Astro build needs only the generated assets.
"""
import argparse
import json
from pathlib import Path
import subprocess
import sys

import contourpy
import numpy as np
from PIL import Image
from matplotlib.path import Path as MplPath

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('paper',type=Path)
args = parser.parse_args()
source = args.paper.expanduser().resolve() / 'fig/source'
out = Path(__file__).resolve().parents[1] / 'public/fig'
q = source/'figure4'
s = source/'figure5'
r = source/'retracking'
for folder in ['qualitative','support','retracking','legend']:
    (out/folder).mkdir(parents=True, exist_ok=True)

def read(p):
    return json.loads(p.read_text())

def run(p,*args):
    subprocess.run([sys.executable, str(p), *args], check=True)

def panel(target, image, size=None, trim=False):
    im = Image.open(image) if isinstance(image, Path) else image
    if trim:
        im = im.crop(im.getchannel('A').getbbox())
    if size:
        im.thumbnail((size,size), Image.Resampling.LANCZOS)
    im.save(out/(target+'.webp'), lossless=True, method=4)
    return im.size

run(q/'render_raw.py','--mode','saturation')
run(q/'render_stacks.py')
run(s/'render_tracks.py')
stats=read(q/'original/panels/meta.json') | read(q/'meta-overrides.json')
support=read(q/'support-percentages.json')
c=q/'.cache/saturation'
cases=[]
for key,name,family in [('pinhole','Pinhole','Radial + tangential'),('fisheye','Fisheye','Tangential'),('multimodal','Fisheye','Multimodal'),('shear','Fisheye','Non-radial shear'),('erp','ERP','Rotated'),('ucm','Catadioptric','Hyperbolic mirror')]:
    for view in ['map','sphere','base','ours','support']:
        panel(f'qualitative/{key}-{view}',c/f'{key}-{view}.png')
    panel(f'qualitative/{key}-stack',q/f'.cache/{key}-stack.png',440,True)
    cases.append(dict(key=key,name=name,family=family,sequence=stats[key]['sequence'], baseline=stats[key]['best'][0],best=stats[key]['best'][1:],ours=stats[key]['ours'],support=support[key]['percentage']))

curve=read(s/'original/summary.json')
direct=read(s/'.cache/track-verification.json')['direct_pixel_coverage']
support_info=dict(n=curve['n_cal'],bins=curve['bins'],ours=read(q/'data/figure5/info.json')['ours_mean_p90_deg'], frame=direct['frame_percent'],window=direct['window_percent'],covered=read(c/'verification.json')['cases']['figure5']['effective_ge1_percent'])
panel('support/frame',s/'.cache/track-overlay.png',768)
for col in ['ours','support']:
    panel('support/'+col,c/f'figure5-{col}.png')

# Wheel: exactly the accepted LUT/neutral blend, with labels/rings drawn by Astro.
sys.path.insert(0,str(q))
from render_raw import direction_lut
y,x=np.mgrid[-159.5:160:1,-159.5:160:1]
rad=np.hypot(x,y)/159.5
rgb=direction_lut()[np.rint(np.degrees(np.arctan2(y,x))).astype(int)%360]
rgba=np.dstack((128+np.minimum(rad,1)[...,None]*(rgb*255-128),(rad<=1)*255))
panel('legend/wheel',Image.fromarray(np.rint(rgba).astype(np.uint8)))

# Retracking: source panel rasters, full precision angular-error fields and
# original 12 view masks. No number or image is recovered from a PDF.
sys.path.insert(0,str(r))
from palettes import get_palette
from matplotlib.colors import to_hex
cm=get_palette('06-cividis')
raw=np.load(r/'data/arrays.npz')
height,width=raw['err_raw'].shape
for filename in ['frame_a','frame_b','view1_frameA','view1_frameB','view2_frameA','view2_frameB']:
    panel('retracking/'+filename,r/f'original/raw/{filename}.png')
for filename in ['reference_warp','warp_original_raster','warp_after_retracking','frame_a_views_dimmed']:
    panel('retracking/'+filename,r/f'original/as-shown/{filename}.png')
for filename in ['err_raw','err_guided']:
    e=raw[filename]
    rgb=cm(np.clip(np.nan_to_num(e)/0.5,0,1))[...,:3]
    rgb[~np.isfinite(e)]=.62
    panel('retracking/'+filename,Image.fromarray(np.rint(rgb*255).astype(np.uint8)))
footprints=[]
for i,mask in enumerate(raw['footprints']):
    contour=contourpy.contour_generator(z=mask.astype(float))
    segments=[]
    for points in contour.lines(.5):
        path=MplPath(points).cleaned(simplify=True)
        segments.append('M'+' L'.join(f'{x:g},{y:g}' for x,y in path.vertices[path.codes!=MplPath.STOP]))
    footprints.append(' '.join(segments))
retracking=dict(width=width,height=height,rois=read(r/'original/rois.json'),paths=footprints,centers=raw['label_xy'].tolist(),colors=[to_hex(cm(i)) for i in np.linspace(0,1,32)])
(out/'scientific.json').write_text(json.dumps(dict(cases=cases,support=support_info,retracking=retracking),ensure_ascii=False,separators=(',',':'))+'\n')
