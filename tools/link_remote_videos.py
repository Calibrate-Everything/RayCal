"""Point the explorer at input clips hosted outside GitHub Pages.

python tools/link_remote_videos.py EXPORT_DIR [--base URL]

EXPORT_DIR is the --out folder of export_input_videos.py run with --cases all; its files are uploaded
unchanged to the media host (default: the Ray-Cal/RayCal-media dataset on Hugging Face, videos/).
This script then
  - adds a "realtime" entry (remote URL, frame rate, frame count, duration) to every featured case in
    public/explorer/videos/index.json; featured quick-look clips stay on the page itself;
  - writes public/explorer/videos/archive.json for the full benchmark:
    {"base": URL, "fps": quick-look fps, "cases": {case: [real-time fps, real-time frames, quick-look frames]}}.
The page loads archive.json only with the full benchmark and keeps the local frame stack as poster and fallback.
"""
import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VIDEOS = ROOT/'public/explorer/videos'
BASE = 'https://huggingface.co/datasets/Ray-Cal/RayCal-media/resolve/main/videos/'


def main():
    p = argparse.ArgumentParser()
    p.add_argument('export', type=Path)
    p.add_argument('--base', default=BASE)
    a = p.parse_args()
    exported = json.loads((a.export/'index.json').read_text())
    for case in exported:
        for name in (f'{case}.mp4', f'{case}-rt.mp4'):
            assert (a.export/name).stat().st_size > 0, name
    featured = json.loads((VIDEOS/'index.json').read_text())
    for case, entry in featured.items():
        rt = exported[case]['realtime']
        entry['realtime'] = {**rt, 'src': a.base + f'{case}-rt.mp4'}
    (VIDEOS/'index.json').write_text(json.dumps(featured, indent=1)+'\n')
    fps = {e['fps'] for e in exported.values()}
    assert len(fps) == 1, fps
    archive = {'base': a.base, 'fps': fps.pop(),
               'cases': {c: [e['realtime']['fps'], e['realtime']['frames'], e['frames']]
                         for c, e in sorted(exported.items()) if c not in featured}}
    (VIDEOS/'archive.json').write_text(json.dumps(archive, separators=(',', ':'))+'\n')
    print(f'{len(featured)} featured real-time links; {len(archive["cases"])} full-benchmark cases in archive.json')


if __name__ == '__main__':
    main()
