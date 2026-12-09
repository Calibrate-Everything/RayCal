"""Export Figure 2 source videos and optical flow; never edit the paper archive.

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

TRAIL_FRAMES = 16
FLOW_DISPLAY = ('All live measured IDs; white hollow current-position ring; pale-blue trail '
                'through up to 16 consecutive observations (1.5 s), fading with sample age')

def draw_tracks(frame, histories):
    """Rasterize measured polylines; masks separate opacity from RGB and preserve hollow centers."""
    scale=min(frame.shape[:2])
    lines=[np.rint(np.asarray(h[-TRAIL_FRAMES:])*16).astype(np.int32) for h in histories]
    mask=np.zeros(frame.shape[:2],np.uint8)
    stroke=max(1,round(scale/300))
    for age in reversed(range(TRAIL_FRAMES-1)):
        alpha=round(235*((TRAIL_FRAMES-1-age)/(TRAIL_FRAMES-1))**1.3)
        for path in lines:
            if len(path)>=age+2:
                cv2.line(mask,tuple(path[-age-2]),tuple(path[-age-1]),alpha,stroke,cv2.LINE_AA,4)
    # Expose the actual feature inside each marker instead of covering it with ink.
    radius=round(16*max(2.25,scale/178))
    for path in lines:
        cv2.circle(mask,tuple(path[-1]),radius,0,-1,cv2.LINE_AA,4)
    painted=frame.copy()
    cv2.blendLinear(frame,np.full_like(frame,(255,203,130)),
                    1-mask.astype(np.float32)/255,mask.astype(np.float32)/255,painted)
    for path in lines:
        cv2.circle(painted,tuple(path[-1]),radius,(255,255,255),max(1,round(scale/460)),cv2.LINE_AA,4)
    return painted

def export_tracks(frames, out, name):
    """Sparse optical flow with forward/backward occlusion rejection; no hand paths."""
    cv2.setNumThreads(1);cv2.setRNGSeed(1)
    h,w=frames[0].shape[:2]
    enc=['ffmpeg','-nostdin','-loglevel','error','-f','rawvideo','-s',f'{w}x{h}','-pix_fmt','bgr24','-framerate','10','-i','-','-c:v','libx264','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart']
    pipe=sp.Popen(enc+[str(out/f'{name}-tracks.mp4')],stdin=sp.PIPE)
    lk=dict(winSize=(21,21),maxLevel=3,criteria=(cv2.TERM_CRITERIA_EPS|cv2.TERM_CRITERIA_COUNT,30,.01))
    prev=None;live={};nxt=0;records=[];counts=[]
    for n,frame in enumerate(frames):
        gray=cv2.cvtColor(frame,cv2.COLOR_BGR2GRAY)
        if prev is not None and live:
            keys=list(live)
            p=np.float32([live[k][-1] for k in keys]).reshape(-1,1,2)
            q,st,_=cv2.calcOpticalFlowPyrLK(prev,gray,p,None,**lk)
            back,ret,_=cv2.calcOpticalFlowPyrLK(gray,prev,q,None,**lk)
            consistent=(st.ravel()>0)&(ret.ravel()>0)&(np.linalg.norm(back-p,axis=2).ravel()<1)
            live={k:(live[k]+[xy])[-TRAIL_FRAMES:] for k,xy,ok in zip(keys,q[:,0],consistent)
                  if ok and 3<=xy[0]<w-3 and 3<=xy[1]<h-3}
        if n%5==0 and len(live)<100:
            mask=np.uint8(gray>10)*255
            min_dist=max(7,min(h,w)//28)
            for hist in live.values():
                cv2.circle(mask,tuple(np.rint(hist[-1]).astype(int)),min_dist,0,-1)
            pts=cv2.goodFeaturesToTrack(gray,100-len(live),.012,min_dist,mask=mask,blockSize=7)
            if pts is not None:
                for xy in pts[:,0]:
                    live[nxt]=[xy];nxt+=1
        painted=draw_tracks(frame,live.values());counts.append(len(live))
        for key,hist in live.items():
            x,y=hist[-1];records.append((n,key,float(x),float(y)))

        pipe.stdin.write(painted.tobytes());prev=gray
        if n==9: Image.fromarray(painted[:,:,::-1]).save(out/f'{name}-tracks.webp',lossless=True)
    pipe.stdin.close();assert pipe.wait()==0 and min(counts)>5
    a=np.array(records)
    np.savez_compressed(out/f'{name}-observations.npz',frame=a[:,0].astype('u1'),track=a[:,1].astype('<u2'),xy=a[:,2:].astype('<f4'))
    return dict(tracks=nxt, observations=len(a),minPerFrame=min(counts),maxPerFrame=max(counts))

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
           'flow':{'algorithm':'Shi–Tomasi corners + pyramidal Lucas–Kanade on successive decoded input frames','implementation':'OpenCV '+cv2.__version__,'roundTripMaxPx':1,'display':FLOW_DISPLAY,'coordinates':'Top-left, integer-centered pixel coordinates at exported clip resolution','note':'New optical-flow visualization, not the archived RoMa frontend or an optimizer result.'},'cameras':{}}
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
        tracks=export_tracks(srcframes,a.out,name)
        proof['cameras'][name]=dict(dataset=('KITTI-360 / 2013_05_28_drive_0000_sync / image_02/data_rgb' if iskit else timeline['source'].split(';')[0]),camera=({'fisheye':'Official KITTI-360 MEI fisheye image_02','erp':'360° × 180° virtual ERP, six synchronized faces','c019':timeline['c019']}[name]),fps=10,sourceIndices=list(range(30)),originalSize=list(im.size),clipSize=list(shape),sourceFramePngSHA256=digests,sourceVideoSHA256=sha(original),paperMatches=matched,tracking=tracks,exports={p.name:sha(p) for p in sorted(a.out.glob(name+'-*'))})
    (a.out/'provenance.json').write_text(json.dumps(proof,indent=2)+'\n')
if __name__=='__main__': main()
