"""Export Figure 2 source videos and posters; never edit the paper archive.

Tracks for the frontend cards come from tools/figure2-roma-tracks.py afterwards.

Usage: python tools/export-figure2-method.py DELIVERABLES_DIR PAPER_DIR KITTI_PROXY_DIR NEW_OUTPUT_DIR
KITTI_PROXY_DIR contains native.sha256 + source.mp4: see method-figure2.md.
Requires ffmpeg, OpenCV, Pillow, NumPy. Refuses an existing output directory.
"""
import argparse, hashlib, json, subprocess as sp
from pathlib import Path
import cv2
import numpy as np
from PIL import Image

read = lambda p: json.loads(p.read_text())
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
def rgb(p):
    return Image.open(p).convert('RGB')

def frame_proof(frame, target, quadrilateral):
    """Repeat the archived orthographic plate renderer from the native frame."""
    w,h=frame.size
    src=[[0,0],[w-1,0],[w-1,h-1],[0,h-1]]
    rows=[]; rhs=[]
    for (x,y),(u,v) in zip(quadrilateral,src):
        rows.extend([[x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]])
        rhs.extend([u,v])
    inv=np.linalg.solve(rows,rhs)
    paper=Image.open(target).convert('RGBA')
    rendered=frame.convert('RGBA').transform(paper.size,Image.Transform.PERSPECTIVE,inv,Image.Resampling.BICUBIC)
    assert rendered.tobytes()==paper.tobytes(),target

def decode(p):
    cap=cv2.VideoCapture(str(p));frames=[]
    assert cap.isOpened()
    while True:
        ok,im=cap.read()
        if not ok: break
        frames.append(im)
    cap.release()
    assert len(frames)==30,(p,len(frames))
    return frames

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ('archive','paper','proxy','out'): parser.add_argument(arg,type=Path)
    a=parser.parse_args()
    a.out.mkdir(parents=True,exist_ok=False)
    glass=a.archive/'calibration-architecture-glass-v2-20261111'
    real=a.archive/'calibration-architecture-real-20261110'
    timeline=read(glass/'video-provenance.json');case=read(glass/'video-source/case.json')
    assert timeline['selected']==[1,9,22] and case['case_id']=='table3-f037999bd5e65664b1c6'
    kitti=read(real/'data/roma-receipt.json')
    native_sha={key:val for val,key in (s.split() for s in (a.proxy/'native.sha256').read_text().splitlines())}
    proof={'figure':'fig/pipeline.tex → assets/architecture-clear-isolated.pdf',
           'panels':'fig/source/architecture/web/index.html + figure.js',
           'sourceBuilderSHA256':sha(glass/'render_video.py'),'sourceProvenanceSHA256':sha(glass/'video-provenance.json'),
           'cameras':{}}
    for name in ['fisheye','erp','c019']:
        iskit=name=='fisheye'
        original=a.proxy/'source.mp4' if iskit else glass/'web/assets'/('ERP.mp4' if name=='erp' else 'c019.mp4')
        paths=[(real/'data'/f'{i:010}.png' if iskit else glass/'video-source'/(name+'-frames')/f'{i:06}.png') for i in range(30)]
        digests=[native_sha[f'{i:010}.png'] if iskit else sha(p) for i,p in enumerate(paths)]
        if name=='erp': assert digests==[r['sha256'] for r in case['images'][:30]]
        srcframes=decode(original);matched=[]
        for plane,i in enumerate(timeline['selected']):
            p=paths[i]
            if iskit: assert sha(p)==native_sha[p.name]==kitti['source_sha256'][p.name]
            im=rgb(p)
            assert im.tobytes()==rgb(glass/'web/assets'/f'{name}-{plane}.png').tobytes()
            plate=a.paper/f'fig/source/architecture/web/assets/{name}-plane-{plane}.png'
            frame_proof(im,plate,timeline['planes'][name][plane])
            # Encoded clip is lossy but must reproduce the same view/time.
            full=cv2.cvtColor(np.asarray(im),cv2.COLOR_RGB2BGR)
            shape=srcframes[i].shape[:2][::-1];ref=cv2.resize(full,shape,interpolation=cv2.INTER_AREA)
            mae=float(np.abs(ref.astype(float)-srcframes[i]).mean())
            assert mae<9,(name,i,mae)
            matched.append(dict(frame=i,sourceSHA256=sha(p),paperPlaneSHA256=sha(plate),exactRGBAAfterPaperProjection=True,videoMeanAbsoluteDifference=round(mae,4)))
            if i==1: im.save(a.out/f'{name}-input.webp',lossless=True)
        video=a.out/f'{name}-input.mp4'
        sp.run(['ffmpeg','-nostdin','-loglevel','error','-i',str(original),'-map','0:v','-c','copy','-movflags','+faststart',str(video)],check=True)
        proof['cameras'][name]=dict(dataset=('KITTI-360 / 2013_05_28_drive_0000_sync / image_02/data_rgb' if iskit else timeline['source'].split(';')[0]),camera=({'fisheye':'Official KITTI-360 MEI fisheye image_02','erp':'360° × 180° virtual ERP, six synchronized faces','c019':timeline['c019']}[name]),fps=10,sourceIndices=list(range(30)),originalSize=list(im.size),clipSize=list(shape),sourceFramePngSHA256=digests,sourceVideoSHA256=sha(original),paperMatches=matched,exports={p.name:sha(p) for p in sorted(a.out.glob(name+'-*'))})
    (a.out/'provenance.json').write_text(json.dumps(proof,indent=2)+'\n')
if __name__=='__main__': main()
