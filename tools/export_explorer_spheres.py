"""Export only measured GT directions. Run with NumPy/Pillow and paths to the
Supplement-Review checkout and the full manuscript's .artifacts directory.
Format: 4-byte RAYS or RGB8 tag, uint32-LE count, count signed-normalized
int16-LE XYZ triplets in native forward/left/up. RGB8 marks JPEG-derived
approximate directions, NOT equivalent in precision to the underlying scorer.
"""
from pathlib import Path
from zipfile import ZipFile
from hashlib import sha256
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'public/explorer/spheres'
def digest(data): return sha256(data).hexdigest()
def read(p): return json.loads(p.read_text())
def native(r): return np.stack((r[...,2], -r[...,0], -r[...,1]), -1)

def write(key, rays, valid, tag, meta):
    step = max(1,round(max(valid.shape)/120))
    ij = (slice(step//2,None,step),)*2
    v = rays[ij][valid[ij]].astype(float)
    norm = np.linalg.norm(v,axis=1,keepdims=True)
    assert len(v)>500 and np.isfinite(v).all() and (norm>0.8).all()
    q=np.rint(v/norm*32767).astype('<i2')
    f=tag+struct.pack('<I',len(q))+q.tobytes()
    (OUT/(key+'.bin')).write_bytes(f)
    return dict(file=key+'.bin', samples=len(q), stride=step, sha256=digest(f),
                precision='sampled raw XYZ • signed 16-bit display' if tag==b'RAYS'
                else 'approximate • sampled 8-bit JPEG GT ray map', **meta)

def main(paper,archive):
    OUT.mkdir(exist_ok=True,parents=True)
    src=paper/'fig/source'
    by_key={}; by_case={}
    features={r['key']:r for r in read(ROOT/'public/explorer/featured.json')}
    for key in ['pinhole','fisheye','multimodal','shear','erp','ucm']:
        folder=archive/('fig4-full-circle-20261115/incoming/fig4-fisheye-tangential/data' if key=='fisheye' else
                        'figures345-20261115/raw/figures345-raw/figure4-and-5-panels')/key
        case=read(folder/'info.json')['case']
        assert case==features[key]['case']
        f=folder/'data.npz'
        with np.load(f) as d:
            rays=native(d['gt_rays']); valid=d['scoring_mask'].astype(bool)
        rgb=np.asarray(Image.open(src/'figure4/data'/key/'gt_ray_map.png'))
        assert np.abs(rgb[valid].astype(int)-np.rint(127.5*(rays[valid]+1))).max()<=1
        meta=dict(case=case, source=str(f.relative_to(archive)), sourceSHA256=digest(f.read_bytes()),
                  domain='scoring_mask', validPixels=int(valid.sum()))
        by_key[key]=write(key,rays,valid,b'RAYS',meta)
        by_case[case]=(rays,valid,meta)
    masks=src/'supp-qual/masks'
    rows=read(masks/'manifest.json')['rows']
    # The archive contains three canonical scorer files, byte-identical to the
    # original GT source of each corresponding TartanAir / Replica gallery row.
    known={}
    for f in (archive/'s6-table2-motion/benchmark/psc-ocean/init-study/table3/tartanair-pool60/scorer').glob('*/rays.npz'):
        known[digest(f.read_bytes())]=f
    raw_by_sha={r['gt_sha256']:by_case[r['case']] for r in rows if r['case'] in by_case}
    with ZipFile(src/'supp-qual/panels.zip') as pack:
        for row in rows:
            key,case,h=row['id'],row['case'],row['gt_sha256']
            assert case==features[key]['case']
            maskinfo=row['masks']['gt']
            mask=(masks/maskinfo['file']).read_bytes()
            assert digest(mask)==maskinfo['sha256']
            m=Image.open(io.BytesIO(mask)).convert('L')
            valid=np.array(m)>0
            meta=dict(case=case,scorerSHA256=h,maskSHA256=digest(mask),validPixels=int(valid.sum()))
            if h in known:
                f=known[h]
                with np.load(f) as d:
                    r=native(d['rays'].reshape(*valid.shape,3))
                    assert np.array_equal(d['support'].reshape(valid.shape),valid)
                meta.update(source=str(f.relative_to(archive)),sourceSHA256=h,domain='scorer support')
                by_key[key]=write(key,r,valid,b'RAYS',meta)
            elif h in raw_by_sha:
                r,v,reference=raw_by_sha[h]
                assert np.array_equal(v,valid)
                meta.update(source=reference['source'],sourceSHA256=reference['sourceSHA256'],
                            domain='scoring_mask; identical archived scorer digest')
                by_key[key]=write(key,r,v,b'RAYS',meta)
            else:
                member=f'supp-qualitative-assets/panels/{key}/06_gt_raymap.jpg'
                data=pack.read(member)
                im=Image.open(io.BytesIO(data)).convert('RGB')
                assert im.size==(300,300)
                # Exactly undo publication's integer centering; erode the mapped
                # valid domain to avoid JPEG/resampling bleed at its boundary.
                w,h=(max(1,round(x*300/max(m.size))) for x in m.size)
                tile=Image.new('L',(304,304))
                tile.paste(m.resize((w,h),Image.Resampling.NEAREST),(2+(300-w)//2,2+(300-h)//2))
                v=np.array(tile.filter(ImageFilter.MinFilter(5)).crop((2,2,302,302)))==255
                r=np.asarray(im).astype(float)/127.5-1
                v &= np.abs(np.linalg.norm(r,axis=-1)-1)<.045
                meta.update(source='fig/source/supp-qual/panels.zip#'+member,sourceSHA256=digest(data),
                            domain='GT mask interior; excludes non-unit and boundary colors')
                by_key[key]=write(key,r,v,b'RGB8',meta)
    assert set(by_key)==set(features) and len(features)==56
    (OUT/'index.json').write_text(json.dumps(by_key,indent=1)+'\n')
    print('Exported',len(by_key),'clouds;',sum(1 for x in by_key.values() if x['precision'].startswith('sampled')), 'from raw XYZ.')

if __name__=='__main__': main(*map(Path,sys.argv[1:]))
