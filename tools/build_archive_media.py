# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["Pillow==13.0.0"]
# ///
"""Build archive case media. First generate --spheres with build_archive_spheres.py.
uv run tools/build_archive_media.py ../CVPR-2027-Supplement-Review --spheres sphere-rows.json
Uses the actual publication .blend; all intermediate sheets are temporary.
The sprite columns are specified in build_results.py. All URLs are public-relative.
"""
import argparse, json, tempfile, subprocess
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1]
PUB=ROOT/'public'
OUT=PUB/'explorer'
read=lambda p:json.loads(p.read_bytes())

def build(args):
    meta=PUB/'media/results/meta.json'
    assert sha256(meta.read_bytes()).hexdigest()=='12c856d0acb232641b9124d6fd059b86953d41e23e376c0cc20ee293df9d0d3b'
    groups=read(meta)
    # Pin the actual 25 JPEGs, including their names (not merely the metadata).
    h=sha256()
    for gid in sorted(g['id'] for g in groups):
        path=ROOT/'assets/results'/(gid+'.jpg')
        h.update(path.name.encode()+sha256(path.read_bytes()).digest())
    assert h.hexdigest()=='7405cdc88362ff27d148b1a65a69cd6933042e042ff5eabec0a460cfc176b68b'
    rows={r['case']:(g,r) for g in groups for r in g['rows']}
    assert len(rows)==sum(len(g['rows']) for g in groups)==1098
    by_case={c:{} for c in rows}
    for f in read(OUT/'featured.json'):
        g,r=rows[f['case']]
        assert (g['id'],r['label'],r['best'])==(f['camera'],f['sequence'],f['best'])
        path=f['path']+'stack.webp'
        assert (PUB/path).is_file()
        by_case[f['case']]['stack']=path
    template={219:'euroc-0',140:'tumvi-0',280:'ta-erp-0',381:'kitti-pin-0'}
    blend=args.supp/'fig/source/supp-qual/stacks.blend'
    assert sha256(blend.read_bytes()).hexdigest()=='ab9be9119c91d46c3dd06acb543320dfa7161e3fea74b7d1c833a12486e43e2e'
    (OUT/'stacks').mkdir(exist_ok=True)
    buckets=defaultdict(list)
    for c,(g,r) in rows.items():
        if 'stack' in by_case[c]:continue
        url=f'explorer/stacks/{c}.webp'
        by_case[c]['stack']=url
        if not (args.reuse and (PUB/url).is_file()):
            assert g['ph']==140 and len(set(r['widths'][:4]))==1
            buckets[r['widths'][0]].append(c)
    with tempfile.TemporaryDirectory() as d:
        work=Path(d); jobs=defaultdict(list)
        cache={}
        for w,seq in buckets.items():
            for j in range(0,len(seq),16):
                cases=seq[j:j+16]
                job={'id':str(w)+'-'+str(j),'cases':cases}
                jobs[template[w]].append(job)
                atlas=Image.new('RGB',(4*w,16*140))
                for i,c in enumerate(cases):
                    g,r=rows[c];gid=g['id']
                    if gid not in cache:
                        # Decode a complete group's original JPEG, then discard
                        # after group transitions to keep peak memory bounded.
                        cache.clear()
                        cache[gid]=Image.open(ROOT/'assets/results'/(gid+'.jpg')).convert('RGB')
                    im=cache[gid]
                    assert im.size==(g['width'],g['height'])
                    for k in range(4):
                        x=k*(w+4);y=r['y']
                        assert x+w<=im.width and y+140<=im.height
                        atlas.paste(im.crop((x,y,x+w,y+140)),(k*w,i*140))
                atlas.save(work/(job['id']+'.png'),compress_level=1)
        if jobs:
            lst=work/'jobs.json';lst.write_text(json.dumps(jobs))
            subprocess.run([args.blender,'-b',str(blend),'--python-exit-code','1','--python',str(ROOT/'tools/blender_archive_stacks.py'),'--',str(lst),str(work)],check=True)
        for group in jobs.values():
            for job in group:
                for c in job['cases']:
                    tile=Image.open(work/(c+'.png')).convert('RGBA')
                    assert tile.size==(256,256)
                    a=tile.getchannel('A'); l,t,r,b=a.getbbox()
                    assert a.getextrema()==(0,255) and 0<l<r<256 and 0<t<b<256,(c,a.getbbox(),a.getextrema())
                    tile.crop((l,t,r,b)).save(PUB/by_case[c]['stack'],quality=82,method=4)
    if args.spheres:
        spheres=read(args.spheres)
        assert set(spheres)<=set(rows)
        for c,s in spheres.items():
            assert c==s['case'] and (OUT/'spheres'/s['file']).is_file() and s['source'] and s['precision']
            buf=(OUT/'spheres'/s['file']).read_bytes()
            assert sha256(buf).hexdigest()==s['sha256'] and buf[:4] in (b'RAYS',b'RGB8')
            assert int.from_bytes(buf[4:8],'little')==s['samples'] and len(buf)==8+6*s['samples']
            # Source hashes/sample counts are retained in the reproducible sphere
            # export receipts; the runtime only needs the four contract fields.
            by_case[c]['sphere']={k:s[k] for k in ('file','case','precision','source')}
    if args.spheres:
        assert all((PUB/v['stack']).is_file() for v in by_case.values())
        (OUT/'archive-media.json').write_text(json.dumps(by_case,separators=(',',':'))+'\n')
    print('Verified',len(by_case),'stacks;',len(spheres) if args.spheres else 0,'sphere joins')
if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('supp',type=Path);p.add_argument('--spheres',type=Path)
    p.add_argument('--blender',default='/Applications/Blender.app/Contents/MacOS/Blender')
    p.add_argument('--reuse',action='store_true',help='reuse existing output stacks')
    build(p.parse_args())
