"""Independently project native FLU rays into the default Three.js camera.
Arguments: known-positive source directory and captures from ray-sphere-check.mjs.
"""
import numpy as n
from PIL import Image
from pathlib import Path
import sys
root, captures = map(Path, sys.argv[1:])
for case in ['archviz','replica']:
 src=n.array(Image.open(captures/(case+'-input.png')))[:,:,:3].astype(float)
 shot=n.array(Image.open(captures/(case+'-surface.png')))[:,:,:3].astype(float)
 h,w,c=shot.shape
 back=n.array([.6,1.6,-2.4]);back/=n.linalg.norm(back);cam=back*1.05/n.sin(n.deg2rad(25));right=n.cross([0,1,0],back);right/=n.linalg.norm(right);up=n.cross(back,right)
 z=n.load(root/(case+'-raw/native.npz'));d=z['rays'];valid=z['valid_mask']; y,x=n.mgrid[96:420:4,96:420:4].reshape(2,-1);flt=valid[y,x];y,x=y[flt],x[flt]
 world=1.004*d[y,x][:,[1,2,0]]*[-1,1,-1];rel=world-cam;dep=-rel@back
 f=.5*h/n.tan(n.deg2rad(25))*min(1,w/h)
 sx=n.rint(w/2-.5+f*rel.dot(right)/dep).astype(int);sy=n.rint(h/2-.5-f*rel.dot(up)/dep).astype(int)
 good=((cam-world)*world).sum(1)>.12;good &= (abs(sx-w/2)<.39*w)&(abs(sy-h/2)<.46*h);x,y,sx,sy=x[good],y[good],sx[good],sy[good]
 rgb=shot[sy,sx]
 errors=[n.abs(rgb-expect).mean() for expect in [src[y,x],src[511-y,x],src[y,511-x]]]
 assert errors[0]<12 and errors[0]*2<min(errors[1:]),(case,errors)
 print(case,len(x),"projected samples; mean absolute RGB error (matched, flipped Y, flipped X)",n.round(errors,2))
