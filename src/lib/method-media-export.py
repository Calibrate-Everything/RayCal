"""Export the matched method decks from s4-nominal-paired/production (argv[1]).
Requires Pillow, NumPy and ffmpeg. No GT/scorer ray data is used here.
"""
import colorsys, csv, hashlib, gzip, json, subprocess, sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(sys.argv[1])
out = Path(__file__).resolve().parents[2]/'public/fig/method-media'
out.mkdir(parents=True, exist_ok=True)
read = lambda p: json.loads(p.read_text())
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
transport = dict(line.split(None,1)[::-1] for line in (root/'provenance/transport/remote-sha256.txt').read_text().splitlines())
info = {}
for lens in ('fisheye','erp','pinhole'):
    inputs = root/'inputs/CarWelding'/lens
    receipt = read(inputs/'verified.json')
    assert receipt['verified_frames_csv_sha256'] == sha(inputs/'verified_frames.csv')
    audit = read(next((root/'reduced'/lens).glob('*/capture-audit.json')))
    assert audit['source_receipt']['images.tar'] == receipt['images_tar_sha256']
    assert audit['source_receipt']['case.json'] == receipt['blind_case_sha256']
    run = root/'runs'/lens/audit['job']
    endpoint = run/'result.npz'
    event = run/'trace'/audit['full_pool'][0]['event']
    bundle = run/'trace/rows'/(audit['full_pool'][0]['rows']+'.npz')
    for p in (event,bundle,endpoint):
        assert sha(p)==transport[str(p.relative_to(root))]
    frontend = json.load(gzip.open(event))
    assert frontend['kind']=='frontend' and frontend['frame_map']==list(range(600))
    assert frontend['rows']==bundle.stem
    with np.load(endpoint) as z:
        w,h=int(z['width']),int(z['height'])
        assert z['coordinate_convention'].item()=='x-forward_y-left_z-up'
        grid = np.ix_(np.r_[0:h-1:4,h-1],np.r_[0:w-1:4,w-1])
        rays,valid=z['rays'][grid],z['valid_mask'][grid].astype(bool)
        assert np.allclose(np.linalg.norm(rays[valid],axis=1),1,atol=1e-5)
        buf=np.zeros(rays.shape,dtype='<i2')
        buf[valid]=np.rint(32767*rays[valid]);buf.tofile(out/(lens+'.i16'))
    with np.load(bundle) as z:
        frames, ids, xy, visible = [z[k] for k in ('frame_id','track_id','pixel_xy','visible')]
    history = {}
    manifest=list(csv.DictReader((inputs/'verified_frames.csv').open()))
    enc = ['ffmpeg','-nostdin','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24',
           '-s',f'{w}x{h}','-r','10','-i','-','-an','-c:v','libx264','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart']
    pipes=[subprocess.Popen(enc+[str(out/f'{lens}-{s}.mp4')],stdin=subprocess.PIPE) for s in ('input','tracks')]
    for n in range(246,306):
        row=manifest[n]; assert int(row['source_index'])==n
        im=Image.open(inputs/row['path']).convert('RGB')
        raw=im.tobytes();assert hashlib.sha256(raw).hexdigest()==row['rgb24_sha256']
        assert im.size==(w,h)
        pipes[0].stdin.write(raw)
        if n==246: im.save(out/f'{lens}-input.webp',quality=86)
        draw=ImageDraw.Draw(im)
        # Stable track-ID thinning; short trails are consecutive, recorded
        # coordinates only. Break at visibility gaps and panorama seams.
        rows=np.flatnonzero((frames==n)&visible&(ids%8==0));assert len(rows)>10
        fresh={}
        for i in rows:
            key=int(ids[i]); pt=tuple(map(float,xy[i]))
            if not (0<=pt[0]<w and 0<=pt[1]<h): continue
            hist=history.get(key,[])
            if hist and abs(hist[-1][0]-pt[0])>w/2: hist=[]
            hist=(hist+[pt])[-7:]; fresh[key]=hist
            color=tuple(round(255*t) for t in colorsys.hsv_to_rgb((key*.61803398875)%1,.70,1))
            if len(hist)>1: draw.line(hist,fill=color,width=2)
            x,y=pt;draw.ellipse((x-2,y-2,x+2,y+2),fill=color,outline=(24,26,28))
        history=fresh
        if n==246: im.save(out/f'{lens}-tracks.webp',quality=86)
        pipes[1].stdin.write(im.tobytes())
    for p in pipes: p.stdin.close(); assert p.wait()==0
    info[lens]=dict(case=receipt['case_id'],job=audit['job'],sourceVideoSHA256=receipt['video_sha256'],
        verifiedFramesCsvSHA256=receipt['verified_frames_csv_sha256'],frontendEvent=event.name,
        frontendRows=bundle.stem,frontendArchiveSHA256=sha(bundle),nativeResultSHA256=sha(endpoint),
        nativeStatus=audit['native_status'],converged=audit['native_converged'],sourceFrames=[246,305],
        fps=10,pixels=[w,h],gridStride=4,gridIncludesLastPixel=True,
        exports={p.name:sha(p) for p in sorted(out.glob(lens+'*')) if p.is_file()})
(out/'matched-provenance.json').write_text(json.dumps(dict(
    source='s4-nominal-paired/production, TartanAir CarWelding/Data_easy/P000',
    notes='Full-pool RoMa v2 observations (track ID mod 8); not all visible tracks entered BA. Native delivered result, not ground truth. Full-resolution sensor frame, no crop. Rays: FLU little-endian int16 / 32767; zero triple means masked.',
    cameras=info),indent=2)+'\n')
