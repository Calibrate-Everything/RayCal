"""Build worthwhile VP9 alternatives to the indexed full-frame Explorer MP4s.

Usage: python3 tools/build-explorer-webm.py [--jobs 4] [--verify]
Requires FFmpeg with libvpx-vp9 and FFprobe. Uses the published full-frame MP4s
as the reference (sourceSha256 still identifies the upstream frame archive).
No temporal sampling, trimming, cropping, or scaling is applied here.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from fractions import Fraction
import json
import os
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory

PUBLIC = Path(__file__).resolve().parents[1] / 'public'
OUT = PUBLIC / 'explorer/videos'
FF = [os.environ.get('FFMPEG', 'ffmpeg'), '-nostdin', '-v', 'error', '-xerror', '-y']
FFPROBE = os.environ.get('FFPROBE', 'ffprobe')
MIN_MEAN_SSIM = .975
MIN_FRAME_SSIM = .95
# Do not serve a second lossy encoding for a trivial byte saving.
MAX_SIZE_PERCENT = 85
MIN_BYTES_SAVED = 32 * 1024
CRF = 37
MS = Fraction(1, 1000)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def probe(path, codec, item):
    data = json.loads(subprocess.check_output([
        FFPROBE, '-v', 'error', '-threads', '2', '-show_frames', '-show_streams',
        '-show_format',
        '-show_entries',
        'frame=best_effort_timestamp,width,height:stream=codec_name,width,height,pix_fmt,'
        'sample_aspect_ratio,time_base,r_frame_rate:format=duration',
        '-of', 'json', str(path),
    ]))
    streams = data['streams']
    require(len(streams) == 1, f'{path.name}: expected one silent video stream')
    s = streams[0]
    require(s['codec_name'] == codec and s['pix_fmt'] == 'yuv420p',
            f'{path.name}: expected {codec} / yuv420p')
    fps = Fraction(item['fps'])
    require(Fraction(s['r_frame_rate']) == fps, f'{path.name}: frame rate mismatch')
    width, height = s['width'], s['height']
    frames = data['frames']
    duration = Fraction(data['format']['duration'])
    require(len(frames) == item['frames'] and abs(duration - len(frames)/fps) <= MS,
            f'{path.name}: frame count or duration mismatch')
    tb = Fraction(s['time_base'])
    times = [f['best_effort_timestamp'] * tb for f in frames]
    require(all(abs(pts-i/fps) <= MS for i, pts in enumerate(times)),
            f'{path.name}: unexpected presentation timestamps')
    require(all((f['width'], f['height']) == (width, height) for f in frames),
            f'{path.name}: changing dimensions')
    sar = s.get('sample_aspect_ratio', '1:1')
    return (width, height, sar), times, duration


def compare(source, candidate, reference, item, workspace):
    dims, times, duration = probe(candidate, 'vp9', item)
    ref_dims, ref_times, ref_duration = reference
    require(dims == ref_dims and abs(duration-ref_duration) <= MS
            and all(abs(a-b) <= MS for a, b in zip(times, ref_times)),
            f'{candidate.name}: dimensions, aspect ratio or timing differ from MP4')
    subprocess.run(FF + [
        '-filter_complex_threads', '2', '-threads', '2', '-i', str(candidate),
        '-threads', '2', '-i', str(source), '-an',
        '-lavfi', '[0:v][1:v]ssim=stats_file=ssim.log', '-f', 'null', '-',
    ], cwd=workspace, check=True)
    scores = [float(x) for x in re.findall(
        r'\bAll:(\d+(?:\.\d+)?)', (workspace/'ssim.log').read_text())]
    require(len(scores) == item['frames'], f'{candidate.name}: incomplete SSIM comparison')
    return sum(scores)/len(scores), min(scores)


def process(case, item, temp, verify):
    src = OUT / f'{case}.mp4'
    webm = src.with_suffix('.webm')
    require(item['case'] == case and item['kind'] == 'full-frame'
            and item['src'] == src.relative_to(PUBLIC).as_posix(),
            f'{case}: expected an exact-case full-frame MP4')
    ref = probe(src, 'h264', item)
    if verify and 'webm' not in item:
        return None
    workspace = temp / case
    workspace.mkdir()
    candidate = webm if verify else workspace/webm.name
    if verify:
        require(item['webm'] == webm.relative_to(PUBLIC).as_posix(),
                f'{case}: unexpected VP9 path')
    else:
        subprocess.run(FF + [
            '-threads', '2', '-i', str(src), '-map', '0:v:0', '-an',
            '-fps_mode', 'passthrough', '-c:v', 'libvpx-vp9', '-threads', '2',
            '-row-mt', '1', '-cpu-used', '4', '-crf', str(CRF), '-b:v', '0',
            '-pix_fmt', 'yuv420p', str(candidate),
        ], check=True)
    src_size, vp9_size = src.stat().st_size, candidate.stat().st_size
    worth = (100*vp9_size <= MAX_SIZE_PERCENT*src_size
             and src_size-vp9_size >= MIN_BYTES_SAVED)
    if not worth and not verify:
        print(f'{case}: MP4 only (VP9 {vp9_size/src_size:.1%} of MP4)', flush=True)
        return None
    mean, worst = compare(src, candidate, ref, item, workspace)
    accepted = worth and mean >= MIN_MEAN_SSIM and worst >= MIN_FRAME_SSIM
    print(f'{case}: {"VP9" if accepted else "MP4 only"}; '
          f'{src_size} -> {vp9_size} bytes; SSIM mean {mean:.5f}, min {worst:.5f}', flush=True)
    if verify:
        require(accepted, f'{case}: indexed VP9 does not meet size and quality gates')
    return candidate if accepted else None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--jobs', type=int, default=4)
    parser.add_argument('--verify', action='store_true', help='Check indexed media without rebuilding it')
    args = parser.parse_args()
    index = OUT/'index.json'
    original = index.read_text()
    clips = json.loads(original)
    featured = json.loads((OUT.parent/'featured.json').read_text())
    require(set(clips) == {r['case'] for r in featured}, 'MP4 index must cover every featured case')
    with TemporaryDirectory(prefix='.vp9-', dir=PUBLIC.parent) as tmp:
        temp = Path(tmp)
        with ThreadPoolExecutor(max_workers=args.jobs) as pool:
            jobs = {case: pool.submit(process, case, item, temp, args.verify)
                    for case, item in clips.items()}
            kept = {case: path for case, job in jobs.items() if (path := job.result())}
        if not args.verify:
            require(index.read_text() == original, 'Explorer index changed during encoding')
            for case, item in clips.items():
                item.pop('webm', None)
                if case in kept:
                    dest = OUT/kept[case].name
                    kept[case].replace(dest)
                    item['webm'] = dest.relative_to(PUBLIC).as_posix()
            new_index = temp/'index.json'
            new_index.write_text(json.dumps(clips, indent=1)+'\n')
            new_index.replace(index)
    saved = sum((PUBLIC/i['src']).stat().st_size - (PUBLIC/i['webm']).stat().st_size
                for i in clips.values() if 'webm' in i)
    print(f'{len(clips)} full-frame MP4s; {len(kept)} VP9 alternatives; '
          f'{saved:,} bytes saved across preferred variants')


if __name__ == '__main__':
    main()
