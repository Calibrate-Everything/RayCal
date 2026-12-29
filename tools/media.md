# RayCal media inventory and rebuilds

For another project, see the [reusable delivery and authoring guide](../docs/media-delivery.md).
The tools below target RayCal’s checked-in sources and encodes.

`public/media/manifest.json` is an object with `version: 1` and `assets` keyed by original repository-relative path (e.g. `assets/video/wall.mp4`). Each value has `width`, `height` and an ascending `variants` array of `{width,height,src,bytes}`; `src` starts with `/media/` (prepend Astro BASE_URL when deploying to a subpath). Variants use `/media/<basename>-<actual width>.webp` for images, `.mp4` for H.264 videos. Source keys distinguish identically named posters and videos. Same-extension basename collisions between directories receive a directory prefix.

- Posters: 320, 640, 1280; videos: 640, 1280; hero scroll frames: 640, 1280. Widths clamp to the source width. 
- Results sprites: 640, 1280, native width. Keep the original meta.json row coordinates; scale original dimensions/offsets together independently of which WebP loads.
- Figures: 640, 1280, native width. Small legends use only native width.
- Build-time import the manifest; emit only the variant sets each component needs. Keep all movie sources unassigned until explicit play or an eligible centered rail preview.

Build with Python 3.9+, ImageMagick 7 with WebP support, and FFmpeg/ffprobe with libx264 and AAC:

```sh
python3 tools/media.py       # reuses current outputs; pass --force to change settings
python3 tools/media_check.py # verify dimensions, byte counts, duration, audio and fast-start atoms
```

The interactive opening uses `assets/video/hero.mp4` (1920×1080), not an enlargement of the 1600×900 legacy frame sequence. The 149 scroll poses match source frames 0, 4, …, 592; the three frames between those poses belong to other visual phases. `tools/build-hero-scrub.sh` extracts those poses into short-GOP H.264 clips: native 1920×1080 wide or native 960×1080 center crop for tall screens, with smaller wide/tall copies for metered connections. No sharpening or generated pixels are applied. HD uses CRF 19 to preserve thin rays, with independently decodable fragments every 15 frames. A single fetch starts on scroll. MediaSource feeds the H.264 decoder progressively; without it the same response becomes a Blob. The smaller CRF 25 copies for 3G are buffered whole. Reduced motion and data saver stay on the poster.

The script also creates both first-frame WebP posters and the inline 32×18 preview from the same master. Legacy responsive stills are retained in the media manifest but are not used by the opening.

## Adaptive long-form clips

`python3 tools/build-clip-hls.py` packages the narrated overview and every clip in the
Calibration Example and Web Videos rails from their repository masters. Pass clip IDs
to rebuild a subset; use `--jobs` to limit parallel encodes. Method/explorer clips
and the scroll hero are not inputs. Progressive MP4 renditions from the responsive
manifest remain the fallback.

The 30 fps AVC renditions (240p, 360p, 480p, 720p, 1080p up to source height, square pixels and aspect preserved to nearest even width) use aligned two-second closed
GOPs, fragmented MP4, and per-clip measured peak/average bandwidth in the master
playlist. The overview's losslessly remuxed AAC narration is a single shared alternate
audio track, not repeated across video renditions. All URLs are relative within the
static HLS package; there is no streaming server or runtime transcoder.

Safari uses native HLS; other supported browsers lazy-load hls.js and its ABR
controller. The overview never autoplays. Rails preview only the settled, visible center
clip, mute previews, and unload as the center clip changes or leaves the viewport.
Reduced motion and data saver disable autoplay. On an unavailable transport or
unrecoverable streaming error, play the responsive MP4 instead. The browser test
below checks automatic up/down switches while the same movie plays, not just that
variant URLs exist.

```sh
python3 tools/check-clip-hls.py
SITE_URL=http://127.0.0.1:4321/RayCal/ node tools/check-clip-hls.mjs
SITE_URL=http://127.0.0.1:4321/RayCal/ node tools/check-centered-playback.mjs
```

## Explorer full-frame clips

`public/explorer/videos/index.json` is keyed by benchmark case ID; multiple
featured examples can share the same case and clip. The full-frame H.264 files
are canonical and are never changed by the VP9 builder. The builder encodes
from those published MP4s, not the upstream tar archives, so the existing
`sourceSha256` continues to identify the upstream archive.

```sh
python3 tools/build-explorer-webm.py --jobs 4
python3 tools/build-explorer-webm.py --verify
SITE_URL=http://127.0.0.1:4321/RayCal/ node tools/check-explorer-formats.mjs
```

The optional progressive WebM must preserve decoded frame count, presentation
timestamps, duration, dimensions, and sample aspect ratio. Keep a VP9 variant
only if it saves at least 15% and 32 KiB and its all-plane SSIM against the
decoded MP4 is at least 0.975 on average and 0.95 on every frame. The client
falls back to the original MP4 when VP9 is unsupported or fails to load.
