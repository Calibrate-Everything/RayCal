#!/usr/bin/env python3
"""Build fMP4 HLS VOD for the overview and the two long-form clip rails."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

from media_delivery import LADDER, h264_codec, measured_rates, package_hls, probe
from media_delivery import renditions as video_renditions

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/media/hls"
LADDERS = {"raycal-video": LADDER[:3] + ((720, 22, 3000), (1080, 21, 6500))}


def renditions(clip):
    return video_renditions(ROOT / f"assets/video/{clip}.mp4", LADDERS.get(clip, LADDER))


def clip_ids():
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import { CLIPS, WILD } from './src/lib/clips.js'; "
         "console.log(JSON.stringify(['raycal-video', "
         "...[...Object.values(CLIPS).flat(), ...WILD].map(([id]) => id)]))"],
        cwd=ROOT, text=True,
    ))


def build(clip, staging):
    package_hls(ROOT / f"assets/video/{clip}.mp4", staging / clip, LADDERS.get(clip, LADDER),
                audio_name="English", audio_language="en", audio_group="narration")
    print(f"Packaged {clip}", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("clips", nargs="*", help="optional subset of supported clip IDs")
    parser.add_argument("--jobs", default=3, type=int)
    args = parser.parse_args()
    all_clips = clip_ids()
    clips = args.clips or all_clips
    if len(set(clips)) != len(clips) or not set(clips).issubset(all_clips):
        parser.error("Expected distinct clip IDs from the overview or two rails.")
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(prefix="raycal-hls-", dir=ROOT) as tmp:
        staging = Path(tmp)
        with ThreadPoolExecutor(max_workers=args.jobs) as executor:
            list(executor.map(lambda clip: build(clip, staging), clips))
        OUT.mkdir(exist_ok=True)
        for clip in clips:
            if (OUT / clip).exists():
                shutil.rmtree(OUT / clip)
            (staging / clip).rename(OUT / clip)


if __name__ == "__main__":
    main()
