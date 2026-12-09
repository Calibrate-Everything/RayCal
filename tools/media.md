# Responsive media contract

`public/media/manifest.json` is an object with `version: 1` and `assets` keyed by original repository-relative path (e.g. `assets/video/wall.mp4`). Each value has `width`, `height` and an ascending `variants` array of `{width,height,src,bytes}`; `src` starts with `/media/` (prepend Astro BASE_URL when deploying to a subpath). Variants use `/media/<basename>-<actual width>.webp` for images, `.mp4` for H.264 videos. Source keys distinguish identically named posters and videos. Same-extension basename collisions between directories receive a directory prefix.

- Posters: 320, 640, 1280; videos: 640, 1280; hero scroll frames: 640, 1280. Widths clamp to the source width. 
- Results sprites: 640, 1280, native width. Keep the original meta.json row coordinates; scale original dimensions/offsets together independently of which WebP loads.
- Figures: 640, 1280, native width. Small legends use only native width.
- Build-time import the manifest; emit only the variant sets each component needs. For videos select one URL on explicit play; never preload the playlist.

Build with Python 3.9+, ImageMagick 7 with WebP support, and FFmpeg/ffprobe with libx264 and AAC:

```sh
python3 tools/media.py       # reuses current outputs; pass --force to change settings
python3 tools/media_check.py # verify dimensions, byte counts, duration, audio and fast-start atoms
```

The hero video poster source key is `assets/video/hero.jpg`; the original scroll sequence is `assets/hero/f001.jpg` through `assets/hero/f149.jpg`. Start with frame 001; never request the entire sequence on page load. The generator does not fetch remote assets. Science figures and result sprites use higher quality than photographic stills; no pixels are theme-inverted during conversion.

The opening scene paints a tiny inline first-frame preview beneath the high-priority responsive poster. To regenerate: `magick assets/hero/f001.jpg -thumbnail 32x18 -strip -quality 48 src/assets/hero-preview.webp`. No additional preview request is required.
