"""Redraw only Figure 2 track overlays; keep measured coordinates and input media unchanged."""
import importlib.util, json, subprocess, tempfile
from pathlib import Path
import numpy as np
from PIL import Image

here=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('figure2',here/'export-figure2-method.py')
fig=importlib.util.module_from_spec(spec);spec.loader.exec_module(fig)
directory=here.parent/'public/fig/method-figure2'
provenance=directory/'provenance.json'
proof=json.loads(provenance.read_text())
with tempfile.TemporaryDirectory(dir=directory) as tmp:
    tmp=Path(tmp)
    for camera,info in proof['cameras'].items():
        video=directory/f'{camera}-input.mp4'
        measurements=directory/f'{camera}-observations.npz'
        for path in (video,measurements):
            assert fig.sha(path)==info['exports'][path.name],path
        with np.load(measurements) as obs:
            times,ids,xy=obs['frame'],obs['track'],obs['xy']
        frames=fig.decode(video)
        w,h=info['clipSize'];fps=info['fps']; history={}
        mp4=tmp/f'{camera}-tracks.mp4';poster=tmp/f'{camera}-tracks.webp'
        proc=subprocess.Popen(['ffmpeg','-nostdin','-v','error','-f','rawvideo','-s',f'{w}x{h}','-pix_fmt','bgr24','-framerate',str(fps),'-i','-','-c:v','libx264','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',str(mp4)],stdin=subprocess.PIPE)
        for i,frame in enumerate(frames):
            assert frame.shape[:2]==(h,w)
            rows=(times==i)
            history={k:(history.get(k,[])+[p])[-fig.TRAIL_FRAMES:] for k,p in zip(ids[rows],xy[rows])}
            frame=fig.draw_tracks(frame,history.values())
            if i==9: Image.fromarray(frame[:,:,::-1]).save(poster,lossless=True)
            proc.stdin.write(frame.tobytes())
        proc.stdin.close();assert proc.wait()==0
        assert len(fig.decode(mp4))==len(frames)
        for path in (mp4,poster): info['exports'][path.name]=fig.sha(path)
    proof['flow']['display']=fig.FLOW_DISPLAY
    (tmp/'provenance.json').write_text(json.dumps(proof,indent=2)+'\n')
    for path in tmp.iterdir():path.replace(directory/path.name)
