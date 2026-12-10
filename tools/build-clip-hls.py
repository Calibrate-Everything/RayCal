#!/usr/bin/env python3
"""Build fMP4 HLS VOD for the overview and the two long-form clip rails."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import math
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public/media/hls"
SEGMENT_SECONDS = 2
FPS = 30
# Encoded height (not the nominal width), CRF, maximum kb/s.
LADDER = ((240, 27, 300), (360, 26, 540), (480, 25, 950),
          (720, 22, 3000), (1080, 21, 6500))
LADDERS = {"raycal-video": LADDER[:3] + ((720, 22, 3000), (1080, 21, 6500))}


def renditions(clip):
    src, = probe(ROOT / f"assets/video/{clip}.mp4", "width,height,sample_aspect_ratio", "v:0")
    sw, sh = src["width"], src["height"]
    sar = src.get("sample_aspect_ratio", "1:1")
    if sar not in ("1:1", "N/A"):
        raise ValueError(f"{clip}: expected square-pixel master; normalize SAR before packaging")
    ladder = LADDERS.get(clip, LADDER)
    heights = [row for row in ladder if row[0] <= sh]
    if not heights:
        heights = [(sh - sh % 2, *ladder[0][1:])]
    return [(min(sw - sw % 2, max(2, 2 * round(sw * h / sh / 2))), h, crf, rate)
            for h, crf, rate in heights]


def clip_ids():
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e",
         "import { CLIPS, WILD } from './src/lib/clips.js'; "
         "console.log(JSON.stringify(['raycal-video', "
         "...[...Object.values(CLIPS).flat(), ...WILD].map(([id]) => id)]))"],
        cwd=ROOT, text=True,
    ))


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def probe(path, entries, select):
    return json.loads(subprocess.check_output(
        ["ffprobe", "-v", "error", "-select_streams", select, "-show_entries",
         "stream=" + entries, "-of", "json", str(path)], text=True
    ))["streams"]


def package(master, parent, name, options):
    target = parent / name
    target.mkdir()
    run("ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(master), *options,
        "-f", "hls", "-hls_time", str(SEGMENT_SECONDS), "-hls_playlist_type", "vod",
        "-hls_segment_type", "fmp4", "-hls_flags", "independent_segments",
        "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename", "%03d.m4s",
        "index.m3u8", cwd=target)
    return target


def measured_rates(target):
    """RFC 8216 peak rate: contiguous segments at 0.5–1.5x target duration."""
    parts = (target / "index.m3u8").read_text().splitlines()
    unit = int(next(line.split(":")[1] for line in parts if line.startswith("#EXT-X-TARGETDURATION:")))
    segments = [(float(line[8:].rstrip(",")), (target / name).stat().st_size)
                for line, name in zip(parts, parts[1:]) if line.startswith("#EXTINF:")]
    peak = 0
    for i in range(len(segments)):
        seconds = size = 0
        for duration, count in segments[i:]:
            seconds += duration
            size += count
            if seconds > 1.5 * unit:
                break
            if seconds >= 0.5 * unit:
                peak = max(peak, size * 8 / seconds)
    average = sum(size for _, size in segments) * 8 / sum(seconds for seconds, _ in segments)
    return math.ceil(max(peak, average)), math.ceil(average)


def h264_codec(init):
    data = init.read_bytes()
    offset = data.index(b"avcC") + 4
    if data[offset] != 1:
        raise ValueError(f"Invalid AVC configuration: {init}")
    return "avc1." + data[offset + 1:offset + 4].hex()


def build(clip, staging):
    master = ROOT / f"assets/video/{clip}.mp4"
    parent = staging / clip
    parent.mkdir()
    lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-INDEPENDENT-SEGMENTS"]
    audio_peak = audio_avg = 0
    audio = probe(master, "codec_name,profile", "a:0")
    if audio:
        if audio != [{"codec_name": "aac", "profile": "LC"}]:
            raise ValueError(f"{clip}: narration must be AAC-LC")
        target = package(master, parent, "audio", ["-map", "0:a:0", "-c:a", "copy"])
        audio_peak, audio_avg = measured_rates(target)
        lines += ['#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="narration",NAME="English",LANGUAGE="en",'
                  'DEFAULT=YES,AUTOSELECT=YES,CHANNELS="1",URI="audio/index.m3u8"']
    for width, height, crf, limit in renditions(clip):
        target = package(master, parent, str(width), [
            "-map", "0:v:0", "-an", "-filter_threads", "2",
            "-vf", f"fps={FPS},scale={width}:{height}:flags=lanczos,setsar=1",
            "-c:v", "libx264", "-threads", "4", "-preset", "medium", "-crf", str(crf),
            "-maxrate", f"{limit}k", "-bufsize", f"{limit}k", "-pix_fmt", "yuv420p",
            "-g", str(FPS * SEGMENT_SECONDS), "-x264-params", "scenecut=0:open-gop=0",
        ])
        init = target / "init.mp4"
        stream, = probe(init, "width,height", "v:0")
        peak, avg = measured_rates(target)
        codec = h264_codec(init) + (",mp4a.40.2" if audio else "")
        lines += [
            f'#EXT-X-STREAM-INF:BANDWIDTH={peak + audio_peak},AVERAGE-BANDWIDTH={avg + audio_avg},'
            f'RESOLUTION={stream["width"]}x{stream["height"]},FRAME-RATE={FPS:.3f},CODECS="{codec}"'
            + (',AUDIO="narration"' if audio else ""),
            f"{width}/index.m3u8",
        ]
    (parent / "master.m3u8").write_text("\n".join(lines) + "\n")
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
