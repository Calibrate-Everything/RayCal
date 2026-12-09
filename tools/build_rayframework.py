"""Export the paper's label-free optical layer and individual scientific cutouts.
Usage: python3 tools/build_rayframework.py ../CVPR-2027-Spherical-Calibration
Input: fetched origin/main (or --ref <commit>); requires Git, Poppler and ImageMagick 7.
"""
import argparse, hashlib, io, json, subprocess, tarfile, tempfile
import xml.etree.ElementTree as ET
from pathlib import Path

p = argparse.ArgumentParser(description=__doc__)
p.add_argument('paper', type=Path)
p.add_argument('--ref', default='origin/main')
args = p.parse_args()
dest = Path(__file__).resolve().parents[1] / 'public/fig/method'
dest.mkdir(parents=True, exist_ok=True)
def git(*cmd):
    return subprocess.check_output(['git','-C',str(args.paper),*cmd])
src = 'fig/source/architecture/'
commit = git('rev-parse',args.ref).decode().strip()
archive = git('archive',commit,src+'web/assets',src+'native-layout.json',src+'web/Clear-Isolated-Plain.png','fig/pipeline.tex')
assets = {}
with tarfile.open(fileobj=io.BytesIO(archive)) as t:
    layout = json.load(t.extractfile(src+'native-layout.json'))
    (dest/'layout.json').write_text(json.dumps({k:layout[k] for k in ('width','height','panels','arrows')},indent=2)+'\n')
    optical = src+'web/Clear-Isolated-Plain.png'
    data = t.extractfile(optical).read()
    (dest/'liquid-glass.png').write_bytes(data)
    assets['liquid-glass.png'] = {'source':optical,'source_sha256':hashlib.sha256(data).hexdigest()}
    for m in t.getmembers():
        if not m.isfile() or '/web/assets/' not in m.name: continue
        name = Path(m.name).name
        data = t.extractfile(m).read()
        if name.endswith('.svg'):
            output = dest/name
            output.write_bytes(data)
        elif name.endswith('.png'):
            output = dest/(Path(name).stem+'.webp')
            subprocess.run(['magick','png:-','-resize','680x680>','-strip','-quality','91',str(output)], input=data,check=True)
        else: continue
        assets[output.name] = {'source':m.name,'source_sha256':hashlib.sha256(data).hexdigest()}
    caption = t.extractfile('fig/pipeline.tex').read().decode().strip()
# The publication export embeds a single rendered, label-free RGBA art layer
# and separate live type. Use the actual artwork rather than drawing flat SVG
# arrows over already composited glass. Preserve transparent outer margins.
pdf_path = 'assets/architecture-clear-isolated.pdf'
pdf_data = git('show',commit+':'+pdf_path)
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    pdf = root/'figure.pdf'
    pdf.write_bytes(pdf_data)
    subprocess.run(['pdfimages','-png',str(pdf),str(root/'art')],check=True)
    images = sorted(root.glob('art-*.png'))
    if len(images)!=2: raise ValueError('Expected one art plate and its soft mask')
    subprocess.run(['magick',*map(str,images),'-compose','CopyOpacity','-composite',
                    '-resize','2520x1104!','-define','webp:lossless=true',str(dest/'paper-art.webp')],check=True)
    # Native mask.png alone omits the publication's circular clip and black mat.
    # Crop the composited inset, excluding its exterior drop shadow, from the
    # very plate used in the overview. Coordinates refer to the 2520 × 1104 plate.
    subprocess.run(['magick',str(dest/'paper-art.webp'),'-crop','195x195+2258+744',
                    '+repage','-define','webp:lossless=true',str(dest/'figure-mask.webp')],check=True)
    assets['figure-mask.webp']={'source':pdf_path,'source_sha256':hashlib.sha256(pdf_data).hexdigest(),
        'processing':'Lossless 195 × 195 inset at (2258,744) in the published 2520 × 1104 art plate. Black mat outside the white valid sensor.'}
    xml = ET.fromstring(subprocess.check_output(['pdftohtml','-zoom','1.333333','-xml','-i','-stdout',str(pdf)]))
    fonts={f.get('id'):float(f.get('size')) for f in xml.iter('fontspec')}
    labels=[]
    for t in xml.iter('text'):
        x,y,w,h=(float(t.get(k)) for k in ('left','top','width','height'))
        size=fonts[t.get('font')]
        labels.append(dict(text=''.join(t.itertext()),x=x+w/2,y=y+h*.80,size=size,width=w,italic=t.find('.//i') is not None))
    (dest/'paper-labels.json').write_text(json.dumps(labels,ensure_ascii=False,indent=2)+'\n')
assets['paper-art.webp']={'source':pdf_path,'source_sha256':hashlib.sha256(pdf_data).hexdigest(),'processing':'Embedded label-free artwork + native PDF soft mask, downsampled to 2520 × 1104, lossless WebP. No color remapping.'}
(dest/'provenance.json').write_text(json.dumps({'paper_commit':commit,'layout_source':src+'native-layout.json','paper_caption_tex':caption,'asset_processing':'Native RGBA optical plate and SVG verbatim; scientific PNG cutouts downsized proportionally to 680 px maximum edge and encoded as WebP quality 91. Illustration assets, not numerical data.','assets':assets},indent=2)+'\n')
