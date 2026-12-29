"""Export the input video of every explorer case (featured and full benchmark), offline.

python tools/export_input_videos.py BLIND_ROOT [BLIND_ROOT ...] [--cases featured|archive|all|ID,ID] [--out DIR]

Each BLIND_ROOT holds the benchmark's blind cases as <case>/case.json plus <case>/images.tar or <case>/images/
(the exact frames the calibration read). Every case gets two H.264 clips of the whole, uncropped frame:

  <case>.mp4      quick look: frames sampled evenly across the sequence (every k-th, at most --frames of them)
                  at --fps; this is what the page plays by default.
  <case>-rt.mp4   real time: every input frame, at the sequence's own frame rate (median spacing of the
                  case.json timestamps, e.g. 10 Hz TartanAir/Replica, 20 Hz EuRoC/TUM-VI, ~9.6 Hz KITTI-360).

16-bit frames (TUM-VI: 12-bit sensor values stored in the top bits) are reduced to 8 bits by a right shift of
8; nothing else changes pixel values. No frame is synthesized, interpolated or cropped; frames wider than the
width limit are scaled down. <out>/index.json maps each case to both clips with the source's SHA-256.
Requires ffmpeg (FFMPEG env var to override), numpy and Pillow.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
import hashlib
import io
import json
import math
import os
from pathlib import Path
import subprocess as sp
import tarfile

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
EXPLORER = ROOT/'public/explorer'
FF = [os.environ.get('FFMPEG', 'ffmpeg'), '-nostdin', '-loglevel', 'error', '-y']
ENC = ['-an', '-c:v', 'libx264', '-preset', 'slow', '-pix_fmt', 'yuv420p', '-movflags', '+faststart']
IMAGE = ('.png', '.jpg', '.jpeg')


def sha256(path):
    h = hashlib.sha256()
    paths = [path] if path.is_file() else sorted(p for p in path.iterdir() if p.suffix.lower() in IMAGE)
    for p in paths:
        with open(p, 'rb') as f:
            for block in iter(lambda: f.read(1 << 20), b''):
                h.update(block)
    return h.hexdigest()


class Frames:
    """The case's frames in order, from images.tar or images/."""

    def __init__(self, case_dir):
        tar = case_dir/'images.tar'
        if tar.exists():
            self.tar = tarfile.open(tar)
            self.names = sorted(m.name for m in self.tar.getmembers() if m.isfile() and m.name.lower().endswith(IMAGE))
            self.source = tar
        else:
            self.tar = None
            self.names = sorted(str(p) for p in (case_dir/'images').iterdir() if p.suffix.lower() in IMAGE)
            self.source = case_dir/'images'

    def read(self, name):
        data = self.tar.extractfile(name).read() if self.tar else open(name, 'rb').read()
        im = Image.open(io.BytesIO(data))
        if im.mode in ('I;16', 'I;16B', 'I;16L', 'I'):
            a = np.asarray(im, dtype=np.uint32)
            im = Image.fromarray((a >> 8 if a.max() > 255 else a).clip(0, 255).astype(np.uint8))
        return im.convert('RGB')


def native_fps(case_dir, count):
    meta = json.loads((case_dir/'case.json').read_text())
    ts = [i.get('timestamp_ns') for i in meta.get('images', []) if isinstance(i, dict)]
    if len(ts) == count and None not in ts and count > 1:
        dt = np.median(np.diff(np.asarray(ts, dtype=np.float64)))
        if dt > 0:
            return round(1e9/dt, 2)
    if meta.get('source_timestamp_last_ns') and count > 1:
        return round((count - 1)*1e9/meta['source_timestamp_last_ns'], 2)
    raise ValueError(f'{case_dir.name}: no timestamps')


def encode(frames, names, out, fps, crf, max_width):
    first = frames.read(names[0])
    w, h = first.size
    scale = min(1.0, max_width/w)
    ow, oh = 2*round(w*scale/2), 2*round(h*scale/2)   # H.264 4:2:0 needs even sides
    write = sp.Popen(FF+['-f', 'rawvideo', '-s', f'{ow}x{oh}', '-r', f'{fps:g}', '-pix_fmt', 'rgb24', '-i', '-']
                     + ENC+['-crf', str(crf), '-g', str(max(1, round(fps*2))), str(out)], stdin=sp.PIPE)
    for name in names:
        im = frames.read(name)
        assert im.size == (w, h), (name, im.size)
        write.stdin.write((im if (ow, oh) == (w, h) else im.resize((ow, oh), Image.Resampling.LANCZOS)).tobytes())
    write.stdin.close()
    assert write.wait() == 0
    return [w, h], [ow, oh]


def export(job):
    case, case_dir, out_dir, a = job
    frames = Frames(case_dir)
    names = frames.names
    fps = native_fps(case_dir, len(names))
    stride = max(1, math.ceil(len(names)/a.frames))
    quick = names[::stride][:a.frames]
    size, scaled = encode(frames, quick, out_dir/f'{case}.mp4', a.fps, a.crf, a.max_width)
    encode(frames, names, out_dir/f'{case}-rt.mp4', fps, a.rt_crf, a.rt_max_width)
    seconds = round(len(names)/fps, 1)
    return case, {
        'src': f'explorer/videos/{case}.mp4',
        'case': case,
        'provenance': f'{case_dir.parent.parent.name}/blind/{case}/{frames.source.name}',
        'sourceSha256': sha256(frames.source),
        'kind': 'full-frame',
        'notes': (f'Full-frame input video: every {stride}th of the {len(names)} input frames'
                  if stride > 1 else f'Full-frame input video: all {len(names)} input frames')
                 + f', {len(quick)} frames at {a.fps} fps, uncropped'
                 + (f', scaled from {size[0]}x{size[1]} to {scaled[0]}x{scaled[1]}.' if scaled != size else '.'),
        'frames': len(quick),
        'fps': a.fps,
        'realtime': {'src': f'explorer/videos/{case}-rt.mp4', 'frames': len(names), 'fps': fps, 'seconds': seconds},
    }


def main():
    p = argparse.ArgumentParser()
    p.add_argument('roots', nargs='+', type=Path)
    p.add_argument('--cases', default='all', help='featured, archive, all, or comma-separated case IDs')
    p.add_argument('--out', type=Path, default=EXPLORER/'videos')
    p.add_argument('--frames', type=int, default=150)
    p.add_argument('--fps', type=int, default=25)
    p.add_argument('--crf', type=int, default=27)
    p.add_argument('--max-width', type=int, default=768)
    p.add_argument('--rt-crf', type=int, default=28)
    p.add_argument('--rt-max-width', type=int, default=512)
    p.add_argument('--jobs', type=int, default=8)
    a = p.parse_args()
    featured = [r['case'] for r in json.loads((EXPLORER/'featured.json').read_text())]
    archive = list(json.loads((EXPLORER/'archive-media.json').read_text()))
    wanted = {'featured': featured, 'archive': archive, 'all': featured + archive}.get(a.cases, a.cases.split(','))
    wanted = list(dict.fromkeys(wanted))
    a.out.mkdir(parents=True, exist_ok=True)
    jobs = []
    for case in wanted:
        case_dir = next((root/case for root in a.roots
                         if (root/case/'case.json').exists() and ((root/case/'images.tar').exists() or (root/case/'images').is_dir())), None)
        if case_dir is None:
            raise SystemExit(f'no input frames for {case}')
        jobs.append((case, case_dir, a.out, a))
    index_path = a.out/'index.json'
    index = json.loads(index_path.read_text()) if index_path.exists() else {}
    with ProcessPoolExecutor(a.jobs) as pool:
        for case, entry in pool.map(export, jobs):
            index[case] = entry
            q, r = a.out/f'{case}.mp4', a.out/f'{case}-rt.mp4'
            print(case, entry['realtime']['fps'], 'Hz', entry['realtime']['frames'], 'frames',
                  f'{q.stat().st_size/1e6:.2f} + {r.stat().st_size/1e6:.2f} MB', flush=True)
    index_path.write_text(json.dumps(index, indent=1)+'\n')
    print(f'{len(index)} cases in {index_path}')


if __name__ == '__main__':
    main()
