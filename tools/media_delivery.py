"""Project-independent encoders for responsive stills, progressive MP4 and fMP4 HLS."""
import json
import math
import shutil
import subprocess

SEGMENT_SECONDS = 2
FPS = 30
# Encoded height (not the nominal width), CRF, maximum kb/s.
LADDER = ((240, 27, 300), (360, 26, 540), (480, 25, 950),
          (720, 22, 3000), (1080, 21, 6500))

FFMPEG = shutil.which("ffmpeg") or "ffmpeg"
FFPROBE = shutil.which("ffprobe") or "ffprobe"


def output(*args):
    return subprocess.check_output([str(x) for x in args], text=True).strip()


def size(path):
    if path.suffix.lower() == ".mp4":
        dims = output(FFPROBE, "-v", "error", "-select_streams", "v:0",
                   "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", path)
    elif shutil.which("magick"):
        dims = output("magick", "identify", "-ping", "-format", "%wx%h", path)
    else:  # hosts without ImageMagick
        from PIL import Image
        with Image.open(path) as im:
            return im.size
    return tuple(map(int, dims.split("x")))


def responsive(source, out, url_prefix, stem, targets, force=False, image_quality=88):
    """Encode or reuse width variants and return the version-1 manifest asset."""
    width, height = size(source)
    movie = source.suffix.lower() == ".mp4"
    if movie and min(width, height) < 2:
        raise ValueError(f"{source}: source is too small for H.264")
    widths = {min(width, width if t == "native" else t) for t in targets}
    if movie:
        widths = {max(2, w - w % 2) for w in widths}
    variants = []
    for w in sorted(widths):
        dest = out / f"{stem}-{w}{'.mp4' if movie else '.webp'}"
        if force or not dest.exists() or dest.stat().st_mtime < source.stat().st_mtime:
            tmp = dest.with_name("." + dest.name)
            try:
                if movie:
                    # H.264 + AAC works natively on iOS, Android and desktop. Never upscale.
                    output(FFMPEG, "-nostdin", "-hide_banner", "-loglevel", "error", "-y",
                        "-threads", "3", "-i", source, "-map", "0:v:0", "-map", "0:a?",
                        "-vf", f"scale={w}:-2:flags=lanczos", "-filter_threads", "2",
                        "-c:v", "libx264", "-threads", "4", "-preset", "fast", "-crf", "26",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k",
                        "-map_metadata", "-1", "-movflags", "+faststart", tmp)
                elif not shutil.which("magick"):  # Pillow fallback: same sizes and qualities
                    from PIL import Image
                    with Image.open(source) as im:
                        im = im.convert("RGBA" if "A" in im.getbands() or "transparency" in im.info else "RGB")
                        if im.width > w:
                            im = im.resize((w, round(im.height * w / im.width)), Image.Resampling.LANCZOS)
                        im.save(tmp, "WEBP", method=4,
                                quality=image_quality)
                else:
                    output("magick", "-limit", "thread", "1", source, "-resize", f"{w}x>",
                        "-strip", "-define", "webp:method=4", "-quality",
                        str(image_quality), tmp)
                tmp.replace(dest)
            finally:
                tmp.unlink(missing_ok=True)
        actual_w, actual_h = size(dest)
        if w != actual_w:
            raise ValueError(f"{dest}: expected width {w}, got {actual_w}")
        variants.append(dict(width=w, height=actual_h, bytes=dest.stat().st_size,
                             src=f"{url_prefix}/{dest.name}"))
    return dict(width=width, height=height, variants=variants)


def renditions(master, ladder=LADDER):
    src, = probe(master, "width,height,sample_aspect_ratio", "v:0")
    sw, sh = src["width"], src["height"]
    if min(sw, sh) < 2:
        raise ValueError(f"{master}: source is too small for H.264")
    sar = src.get("sample_aspect_ratio", "1:1")
    if sar not in ("1:1", "N/A"):
        raise ValueError(f"{master}: expected square-pixel master; normalize SAR before packaging")
    heights = [row for row in ladder if row[0] <= sh]
    if not heights:
        heights = [(sh - sh % 2, *ladder[0][1:])]
    return [(min(sw - sw % 2, max(2, 2 * round(sw * h / sh / 2))), h, crf, rate)
            for h, crf, rate in heights]


def run(*args, cwd=None):
    subprocess.run(args, cwd=cwd, check=True)


def probe(path, entries, select):
    return json.loads(subprocess.check_output(
        [FFPROBE, "-v", "error", "-select_streams", select, "-show_entries",
         "stream=" + entries, "-of", "json", str(path)], text=True
    ))["streams"]


def package(master, parent, name, options):
    target = parent / name
    target.mkdir()
    run(FFMPEG, "-hide_banner", "-loglevel", "error", "-nostdin", "-i", str(master), *options,
        "-f", "hls", "-hls_time", str(SEGMENT_SECONDS), "-hls_playlist_type", "vod",
        "-hls_segment_type", "fmp4", "-hls_flags", "independent_segments",
        "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename", "%03d.m4s",
        "index.m3u8", cwd=target)
    # FFmpeg can round a very short final-only segment to a target of zero.
    playlist = target / "index.m3u8"
    contents = playlist.read_text()
    if "#EXT-X-TARGETDURATION:0\n" in contents:
        playlist.write_text(contents.replace("#EXT-X-TARGETDURATION:0\n", "#EXT-X-TARGETDURATION:1\n"))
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


def package_hls(master, parent, ladder=LADDER, audio_name="Audio", audio_language=None, audio_group="audio"):
    parent.mkdir()
    lines = ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-INDEPENDENT-SEGMENTS"]
    audio_peak = audio_avg = 0
    audio = probe(master, "codec_name,profile,channels", "a:0")
    if audio:
        if audio[0]["codec_name"] != "aac" or audio[0].get("profile") != "LC":
            raise ValueError(f"{master}: HLS audio must be AAC-LC (normalize the master first)")
        target = package(master, parent, "audio", ["-map", "0:a:0", "-c:a", "copy"])
        audio_peak, audio_avg = measured_rates(target)
        language = f',LANGUAGE="{audio_language}"' if audio_language else ""
        lines.append(f'#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="{audio_group}",NAME="{audio_name}"{language},'
                     f'DEFAULT=YES,AUTOSELECT=YES,CHANNELS="{audio[0]["channels"]}",URI="audio/index.m3u8"')
    for width, height, crf, limit in renditions(master, ladder):
        name = str(width)
        if (parent / name).exists():
            name = f"{width}x{height}"
        target = package(master, parent, name, [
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
            + (f',AUDIO="{audio_group}"' if audio else ""),
            f"{name}/index.m3u8",
        ]
    (parent / "master.m3u8").write_text("\n".join(lines) + "\n")
