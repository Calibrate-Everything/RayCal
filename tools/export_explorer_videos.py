"""Export ONLY exact-case moving input footage, offline.

python tools/export_explorer_videos.py RayCal-video-package-v2.zip \
    Spherical-Calibration/.artifacts/s4-nominal-paired/production/inputs/Supermarket/fisheye
Requires ffmpeg/ffprobe and Pillow. Never animate the four sampled paper stills.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess as sp
import tempfile
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'public/explorer/videos'
W, H = 1920, 1080
PREFIX = 'RayCal-video-package/'
FF = ['ffmpeg', '-nostdin', '-loglevel', 'error', '-y']
ENC = ['-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21',
       '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
def sha(b):
    return hashlib.sha256(b).hexdigest()

def clip(path, out, size):
    """Undo only the publisher's small opening zoom. Crop above the lower third."""
    w,h = size
    s = min(W/w,H/h)
    # Consistent source-pixel region over the opening. Upper image only:
    # fade has ended at frame 7, lower-third gradient starts at y=720,
    # and the two-panel transition does not start until frame 60.
    roi = (.024,.024,.976,.65 if w/h < 2 else .73)
    ow = min(640,round(w*(roi[2]-roi[0])/2)*2)
    oh = round(ow*(h*(roi[3]-roi[1]))/(w*(roi[2]-roi[0]))/2)*2
    read = sp.Popen(FF+['-i',str(path),'-frames:v','60','-an','-f','rawvideo','-pix_fmt','rgb24','-'], stdout=sp.PIPE)
    write = sp.Popen(FF+['-f','rawvideo','-s',f'{ow}x{oh}','-r','30','-pix_fmt','rgb24','-i','-']+ENC+[str(out)],stdin=sp.PIPE)
    for i in range(60):
        b=read.stdout.read(W*H*3)
        assert len(b)==W*H*3
        if i<7: continue
        rw,rh = (round(round(n*s)*(1+.05*i/84)) for n in (w,h))
        x,y = round((W-rw)/2), round((H-rh)/2)
        box=(x+rw*roi[0],y+rh*roi[1],x+rw*roi[2],y+rh*roi[3])
        # Source only: neither lower-third pixels nor borders are included.
        assert 2<=box[0]<box[2]<=W-2 and 2<=box[1]<box[3]<=716
        write.stdin.write(Image.frombytes('RGB',(W,H),b).resize((ow,oh),Image.Resampling.LANCZOS,box=box).tobytes())
    write.stdin.close()
    assert read.wait()==0 and write.wait()==0
    return roi

def main(archive, blind):
    OUT.mkdir(parents=True,exist_ok=True)
    featured=json.loads((OUT.parent/'featured.json').read_text())
    bykey={r['key']:r for r in featured}
    result={}
    with ZipFile(archive) as z, tempfile.TemporaryDirectory() as t:
        renderer=z.read(PREFIX+'scripts/render3.py')
        tsv=z.read(PREFIX+'scripts/clips.tsv')
        assert sha(renderer)=='e2eb6fb76dcd67fc1145f666c38e39dbb797f625f82418e59bbcd637f56b0535'
        assert sha(tsv)=='57d614d3d2d296597ead20ca9d27f5c36b72d6faa54696f1faea4e700254ec94'
        for line in tsv.decode().splitlines():
            key,root,case,*_=line.split('\t')
            if key not in bykey: continue
            assert case==bykey[key]['case']
            out=OUT/(key+'.mp4')
            item={'src':str(out.relative_to(ROOT/'public')), 'case':case}
            if key=='ta-fisheye-0':
                receipt=json.loads((blind/'verified.json').read_text())
                assert receipt['case_id']==case
                assert receipt['video_sha256']==sha((blind/'video.mp4').read_bytes())
                sp.run(FF+['-i',str(blind/'video.mp4'),'-frames:v','120']+ENC+[str(out)],check=True)
                item.update(provenance='s4-nominal-paired/production/inputs/Supermarket/fisheye/video.mp4 · verified.json',
                            sourceSha256=receipt['video_sha256'],notes='First 120 complete input frames at the native 10 Hz.',kind='full-frame')
            else:
                src=z.read(PREFIX+'clips/'+key+'.mp4')
                p=Path(t)/'source.mp4'
                p.write_bytes(src)
                item.update(provenance=f'RayCal-video-package-v2.zip · clips/{key}.mp4 · scripts/clips.tsv / render3.py',
                            sourceSha256=sha(src),kind='cropped-input',sourceRegion=clip(p,out,bykey[key]['size']),
                            notes='Cropped input excerpt, not the entire sensor field. Frames 7–59 of the supplement opening at presentation speed; title, borders and results are excluded.')
            result[case]=item
            print(key,case,flush=True)
    for case,item in result.items():
        p=ROOT/'public'/item['src']
        meta=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(p)]))['streams']
        assert len(meta)==1 and meta[0]['codec_name']=='h264' and meta[0]['pix_fmt']=='yuv420p'
        item.update(frames=int(meta[0]['nb_frames']),fps=int(meta[0]['r_frame_rate'].split('/')[0]))
        assert (item['frames'],item['fps']) in {(53,30),(120,10)}
        # Decode all frames, confirming motion independently of metadata.
        sums=sp.check_output(FF+['-i',str(p),'-f','framemd5','-']).splitlines()
        assert len({s.split(b',')[-1] for s in sums if not s.startswith(b'#')})>=15
    (OUT/'index.json').write_text(json.dumps(result,indent=2,ensure_ascii=False)+'\n')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive',type=Path)
    parser.add_argument('blind',type=Path)
    opts=parser.parse_args()
    main(opts.archive,opts.blind)
