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
p.add_argument('--output', type=Path, default=Path(__file__).resolve().parents[1] / 'public/fig/method')
args = p.parse_args()
dest = args.output
dest.mkdir(parents=True, exist_ok=True)
def git(*cmd):
    return subprocess.check_output(['git','-C',str(args.paper),*cmd])
src = 'fig/source/architecture/'
commit = git('rev-parse',args.ref).decode().strip()
archive = git('archive',commit,src+'web/assets',src+'native-layout.json',src+'web/Clear-Isolated-Plain.png','fig/pipeline.tex')
assets = {}
with tarfile.open(fileobj=io.BytesIO(archive)) as t:
    layout = json.load(t.extractfile(src+'native-layout.json'))
    regions = {panel['id']: panel['box'] for panel in layout['panels']}
    regions.update(frontend=[365,112,590,400], state=[1258,610,497,230],
                   output=[1850,30,225,323], support=[1850,353,225,245], mask=[1850,598,225,282])
    for id in ('outer','ba','pool'): del regions[id]
    (dest/'layout.json').write_text(json.dumps(
        {**{k:layout[k] for k in ('width','height','panels','arrows')}, 'regions':regions},
        indent=2)+'\n')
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
    native = root/'art-rgba.miff'
    subprocess.run(['magick',*map(str,images),'-compose','CopyOpacity','-composite',str(native)],check=True)
    width, height = layout['width'], layout['height']
    assert subprocess.check_output(['magick','identify','-format','%w %h',str(native)]).decode() == f'{3*width} {3*height}'
    def export(output, *options, photographic=False):
        encoding = ['-quality','92','-define','webp:use-sharp-yuv=true'] if photographic else ['-define','webp:lossless=true']
        subprocess.run(['magick',str(native),*options,*encoding,str(dest/output)],check=True)
    export('paper-art.webp','-resize','2520x1104!')
    export('paper-art-phone.webp','-resize','1680x736!')
    tile_pad = 40 # Extend past the spotlight's soft edge; never clip the selected artwork.
    tiles = {}
    for id, (x,y,w,h) in regions.items():
        x0,y0=max(0,x-tile_pad),max(0,y-tile_pad)
        x1,y1=min(width,x+w+tile_pad),min(height,y+h+tile_pad)
        crop=f'{3*(x1-x0)}x{3*(y1-y0)}+{3*x0}+{3*y0}'
        filename=f'paper-art-{id}-3x.webp'
        photographic = id in ('input','frontend')
        export(filename,'-crop',crop,'+repage',photographic=photographic)
        tiles[id]={'box':[x0,y0,x1-x0,y1-y0],'file':filename}
    (dest/'paper-detail.json').write_text(json.dumps({'pixelsPerUnit':3,'tiles':tiles},indent=2)+'\n')
    # Native mask.png alone omits the publication's circular clip and black mat.
    # Keep the composited inset and its black mat at native resolution.
    # The earlier 195 × 195 inset at (2258,744) was measured on the 1.2× plate.
    export('figure-mask.webp','-crop','488x488+5645+1860','+repage')
    assets['figure-mask.webp']={'source':pdf_path,'source_sha256':hashlib.sha256(pdf_data).hexdigest(),
        'processing':'Lossless 488 × 488 inset at (5645,1860) in the native 6300 × 2760 art plate. Black mat outside the white valid sensor.'}
    xml = ET.fromstring(subprocess.check_output(['pdftohtml','-zoom','1.333333','-xml','-i','-stdout',str(pdf)]))
    fonts={f.get('id'):float(f.get('size')) for f in xml.iter('fontspec')}
    labels=[]
    for t in xml.iter('text'):
        x,y,w,h=(float(t.get(k)) for k in ('left','top','width','height'))
        size=fonts[t.get('font')]
        labels.append(dict(text=''.join(t.itertext()),x=x+w/2,y=y+h*.80,size=size,width=w,italic=t.find('.//i') is not None))
    (dest/'paper-labels.json').write_text(json.dumps(labels,ensure_ascii=False,indent=2)+'\n')
assets['paper-art.webp']={'source':pdf_path,'source_sha256':hashlib.sha256(pdf_data).hexdigest(),'processing':'Embedded label-free artwork + native PDF soft mask, downsampled to 2520 × 1104, lossless WebP. No color remapping.'}
assets['paper-art-phone.webp']={**assets['paper-art.webp'],
    'processing':'Embedded label-free artwork + native PDF soft mask, downsampled to 1680 × 736, lossless WebP. No color remapping.'}
for id, tile in tiles.items():
    encoding = 'WebP quality 92 with lossless alpha' if id in ('input','frontend') else 'Lossless WebP'
    assets[tile['file']]={**assets['paper-art.webp'],
        'processing':f'{encoding} crop from the native 6300 × 2760 optical plate + soft mask, no resampling. Layout box: {tile["box"]}.'}
(dest/'provenance.json').write_text(json.dumps({'paper_commit':commit,'layout_source':src+'native-layout.json','paper_caption_tex':caption,'asset_processing':'Native RGBA optical plate and SVG verbatim; scientific PNG cutouts downsized proportionally to 680 px maximum edge and encoded as WebP quality 91. Illustration assets, not numerical data.','assets':assets},indent=2)+'\n')
