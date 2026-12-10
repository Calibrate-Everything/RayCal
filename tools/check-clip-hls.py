#!/usr/bin/env python3
"""Check the built HLS graph and the timing/independence of every video fragment."""
from html.parser import HTMLParser
from pathlib import Path
import re
import runpy
import struct
import sys

from_build = runpy.run_path(str(Path(__file__).with_name("build-clip-hls.py")))
clip_ids = from_build["clip_ids"]()
ladder = from_build["renditions"]
rates = from_build["measured_rates"]
codec = from_build["h264_codec"]


def uint(data, offset):
    return struct.unpack_from(">I", data, offset)[0]


def boxes(data):
    offset = 0
    while offset < len(data):
        size, tag = struct.unpack_from(">I4s", data, offset)
        assert 8 <= size <= len(data) - offset, (tag, size, len(data), offset)
        yield tag, offset, data[offset + 8:offset + size]
        offset += size


def box(data, tag):
    return next((start, payload) for key, start, payload in boxes(data) if key == tag)


def check_fragment(path, expected_time):
    data = path.read_bytes()
    moof_offset, moof = box(data, b"moof")
    _, track = box(moof, b"traf")
    _, decode_time = box(track, b"tfdt")
    assert int.from_bytes(decode_time[4:], "big") == expected_time, path
    _, trun = box(track, b"trun")
    flags = uint(trun, 0) & 0xFFFFFF
    assert flags & 0x1 and flags & 0x4 and uint(trun, 4) > 0, path
    # First sample is explicitly marked sync and contains an AVC IDR.
    assert uint(trun, 12) & 0x03010000 == 0x02000000, path
    offset = moof_offset + uint(trun, 8)
    nal_types = []
    for _ in range(6):
        length = uint(data, offset)
        assert length > 0 and offset + 4 + length <= len(data), path
        nal = data[offset + 4] & 31
        nal_types.append(nal)
        if 1 <= nal <= 5:
            break
        offset += length + 4
    assert nal_types[-1] == 5, (path, nal_types)


def check_media(playlist, video):
    part = playlist.read_text().splitlines()
    assert {"#EXTM3U", "#EXT-X-TARGETDURATION:2", "#EXT-X-PLAYLIST-TYPE:VOD",
            '#EXT-X-MAP:URI="init.mp4"', "#EXT-X-ENDLIST"}.issubset(part), playlist
    init = playlist.with_name("init.mp4").read_bytes()
    assert box(init, b"ftyp"), playlist
    if video:
        assert "#EXT-X-INDEPENDENT-SEGMENTS" in part, playlist
        _, mdhd = box(box(box(box(init, b"moov")[1], b"trak")[1], b"mdia")[1], b"mdhd")
        timescale = uint(mdhd, 20 if mdhd[0] else 12)
        assert timescale > 0, playlist
    durations = []
    entries = [(float(a[8:].rstrip(",")), b) for a, b in zip(part, part[1:]) if a.startswith("#EXTINF:")]
    assert set(playlist.parent.iterdir()) == {playlist, playlist.with_name("init.mp4")} | {
        playlist.with_name(name) for _, name in entries
    }, playlist
    for index, (duration, name) in enumerate(entries):
        assert 0 < duration <= 2.05 and name == f"{index:03d}.m4s", (playlist, duration, name)
        path = playlist.with_name(name)
        assert path.is_file() and path.stat().st_size > 32, path
        if video:
            assert index == len(entries) - 1 or duration == 2, (playlist, duration)
            check_fragment(path, index * 2 * timescale)
        durations.append(duration)
    return durations


class Markup(HTMLParser):
    def __init__(self):
        super().__init__()
        self.clips = []

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key == "data-hls":
                assert tag == "div"
                self.clips.append(value)


def check(root):
    hls = root / "media/hls"
    assert {p.name for p in hls.iterdir()} == set(clip_ids), "HLS inputs must match overview and rails"
    html = root / "index.html"
    if html.is_file():
        markup = Markup()
        markup.feed(html.read_text())
        assert len(markup.clips) == len(clip_ids)
        assert {re.fullmatch(r"/(?:[^/]+/)*media/hls/([^/]+)/master\.m3u8", link)[1]
                for link in markup.clips} == set(clip_ids)
    total = 0
    for clip in clip_ids:
        parent = hls / clip
        lines = (parent / "master.m3u8").read_text().splitlines()
        assert lines[:3] == ["#EXTM3U", "#EXT-X-VERSION:7", "#EXT-X-INDEPENDENT-SEGMENTS"], clip
        audio = clip == "raycal-video"
        audio_peak = audio_avg = 0
        if audio:
            assert lines[3].startswith("#EXT-X-MEDIA:TYPE=AUDIO")
            assert 'URI="audio/index.m3u8"' in lines[3]
            audio_playlist = parent / "audio/index.m3u8"
            audio_duration = sum(check_media(audio_playlist, False))
            audio_peak, audio_avg = rates(audio_playlist.parent)
        else:
            assert not (parent / "audio").exists(), clip
        stream = lines[4 if audio else 3:]
        widths = ladder(clip)
        assert len(stream) == 2 * len(widths), clip
        previous_peak, timeline = 0, None
        for (width, expected_height, _, _), desc, relative in zip(widths, stream[::2], stream[1::2]):
            assert relative == f"{width}/index.m3u8", (clip, relative)
            playlist = parent / relative
            actual, = from_build["probe"](playlist.with_name("init.mp4"), "width,height", "v:0")
            assert (actual["width"], actual["height"]) == (width, expected_height), playlist
            durations = check_media(playlist, True)
            if timeline is not None:
                assert timeline == durations, (clip, width)
            if audio:
                assert abs(sum(durations) - audio_duration) < .05, (sum(durations), audio_duration)
            timeline = durations
            total += len(durations)
            peak, average = rates(playlist.parent)
            assert previous_peak < peak, (clip, width, peak, previous_peak)
            previous_peak = peak
            expected = codec(playlist.with_name("init.mp4")) + (",mp4a.40.2" if audio else "")
            assert desc == (
                f"#EXT-X-STREAM-INF:BANDWIDTH={peak + audio_peak},AVERAGE-BANDWIDTH={average + audio_avg},"
                f'RESOLUTION={width}x{expected_height},FRAME-RATE=30.000,CODECS="{expected}"'
                + (',AUDIO="narration"' if audio else "")
            ), (clip, desc)
    print(f"{len(clip_ids)} scoped adaptive titles, {total} aligned IDR-starting video fragments, measured rates")


if __name__ == "__main__":
    check(Path(sys.argv[1]) if len(sys.argv) == 2 else from_build["ROOT"] / "public")
