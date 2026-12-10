"""Export every featured result's input video as a full-frame clip, offline.

python tools/export_input_videos.py BLIND_ROOT [BLIND_ROOT ...] [--frames 150] [--fps 25]

Each BLIND_ROOT holds the benchmark's blind cases as <case>/images.tar (the exact frames the
calibration read). For every featured result, the case's frames are sampled evenly across the whole
sequence (every k-th frame, at most --frames of them) and encoded uncropped as H.264, scaled down only
when wider than --max-width. public/explorer/videos/index.json maps each case to its clip with kind "full-frame" and the
source tar's SHA-256. No frame is synthesized, interpolated or cropped. Requires ffmpeg (FFMPEG env
var to override) and Pillow.
"""
import argparse
import hashlib
import io
import json
import math
import os
from pathlib import Path
import subprocess as sp
import tarfile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT/'public/explorer/videos'
FF = [os.environ.get('FFMPEG', 'ffmpeg'), '-nostdin', '-loglevel', 'error', '-y']
ENC = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
IMAGE = ('.png', '.jpg', '.jpeg')


def sha256(path):
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def export(tar_path, out, frames, fps, crf, max_width):
    with tarfile.open(tar_path) as tar:
        names = sorted(m.name for m in tar.getmembers() if m.isfile() and m.name.lower().endswith(IMAGE))
        stride = max(1, math.ceil(len(names)/frames))
        chosen = names[::stride][:frames]
        first = Image.open(io.BytesIO(tar.extractfile(chosen[0]).read())).convert('RGB')
        w, h = first.size
        scale = min(1.0, max_width / w)
        # whole frame, scaled to fit max_width; H.264 4:2:0 needs even sides
        ow, oh = 2 * round(w * scale / 2), 2 * round(h * scale / 2)
        write = sp.Popen(FF+['-f', 'rawvideo', '-s', f'{ow}x{oh}', '-r', str(fps), '-pix_fmt', 'rgb24', '-i', '-']
                         +ENC+['-crf', str(crf), str(out)], stdin=sp.PIPE)
        for name in chosen:
            im = Image.open(io.BytesIO(tar.extractfile(name).read())).convert('RGB')
            assert im.size == (w, h), (name, im.size)
            write.stdin.write((im if (ow, oh) == (w, h) else im.resize((ow, oh), Image.Resampling.LANCZOS)).tobytes())
        write.stdin.close()
        assert write.wait() == 0
    return dict(total=len(names), stride=stride, used=len(chosen), size=[w, h], out=[ow, oh])


def main():
    p = argparse.ArgumentParser()
    p.add_argument('roots', nargs='+', type=Path)
    p.add_argument('--frames', type=int, default=150)
    p.add_argument('--fps', type=int, default=25)
    p.add_argument('--crf', type=int, default=27)
    p.add_argument('--max-width', type=int, default=768)
    a = p.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    featured = json.loads((OUT.parent/'featured.json').read_text())
    index = {}
    for r in featured:
        case = r['case']
        if case in index:
            continue
        tar_path = next((root/case/'images.tar' for root in a.roots if (root/case/'images.tar').exists()), None)
        if tar_path is None:
            raise SystemExit(f'no input frames for {case} ({r["key"]})')
        out = OUT/f'{case}.mp4'
        info = export(tar_path, out, a.frames, a.fps, a.crf, a.max_width)
        index[case] = {
            'src': f'explorer/videos/{case}.mp4',
            'case': case,
            'provenance': f'{tar_path.parent.parent.parent.name}/blind/{case}/images.tar',
            'sourceSha256': sha256(tar_path),
            'kind': 'full-frame',
            'notes': (f'Full-frame input video: every {info["stride"]}th of the {info["total"]} input frames'
                      if info['stride'] > 1 else f'Full-frame input video: all {info["total"]} input frames')
                     + f', {info["used"]} frames at {a.fps} fps, uncropped'
                     + (f', scaled from {info["size"][0]}x{info["size"][1]} to {info["out"][0]}x{info["out"][1]}.' if info['out'] != info['size'] else '.'),
            'frames': info['used'],
            'fps': a.fps,
        }
        print(r['key'], case, info, f'{out.stat().st_size/1e6:.2f} MB', flush=True)
    (OUT/'index.json').write_text(json.dumps(index, indent=1)+'\n')
    stale = [f for f in OUT.glob('*.mp4') if f'explorer/videos/{f.name}' not in {v['src'] for v in index.values()}]
    for f in stale:
        f.unlink()
    print(f'{len(index)} clips; removed {len(stale)} unreferenced clips')


if __name__ == '__main__':
    main()
