"""Make small lossless WebP panel alternatives for the network-facing HTML figures."""
from pathlib import Path
import json
import subprocess as sp
root=Path(__file__).resolve().parents[1]/'public'
dest=root/'fig-sizes'; dest.mkdir(exist_ok=True)
catalog={}
for p in sorted((root/'fig').rglob('*.webp')):
    w=int(sp.check_output(['magick','identify','-format','%w',p]))
    rel=p.relative_to(root/'fig'); ww=[]
    for width in [160,320,640]:
        if width>=w: continue
        out=dest/rel.parent/f'{rel.stem}-{width}.webp';out.parent.mkdir(parents=True,exist_ok=True)
        if not out.exists() or out.stat().st_mtime<p.stat().st_mtime:
            sp.run(['magick',p,'-resize',f'{width}x','-define','webp:lossless=true',out],check=True)
        ww.append([width,out.relative_to(root).as_posix()])
    catalog[rel.as_posix()]=ww+[[w,p.relative_to(root).as_posix()]]
(dest/'index.json').write_text(json.dumps(catalog))
