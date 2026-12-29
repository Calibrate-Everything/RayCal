# Responsive stills and adaptive video

The components take URLs, not a paper's asset catalog. A static host serves
everything; no streaming server, application API, CDN, or runtime FFmpeg is
required. Native HLS handles Auto on compatible WebKit browsers. Other
compatible browsers load hls.js on Play and can expose a Quality selector with
Auto and manual rungs. A failed or unsupported HLS transport tries progressive
MP4; a clip with only MP4 is also valid.

## Author and package

Use Python 3.9+, FFmpeg/ffprobe with libx264 and AAC, and ImageMagick with WebP
support (or Pillow with WebP support). Start with a square-pixel MP4 with no
rotation metadata and either no audio or an AAC-LC first audio track. The HLS
packager reuses that track once across all rungs. Use single-frame PNG, JPEG or
WebP for the still and video poster. Supply alt text and any captions or
transcript in the page.

Create `author-media.json` next to your sources. IDs are independent of input
filenames; each source path is relative to this JSON:

```json
{
  "version": 1,
  "assets": {
    "diagram": { "source": "diagram.png", "widths": [480, 960, "native"] },
    "poster": { "source": "poster.jpg", "widths": [320, 640, 1280] },
    "walkthrough": { "source": "walkthrough.mp4", "widths": [640, 1280], "hls": true }
  }
}
```

```sh
python3 tools/package-media.py author-media.json \
  --out public/media/walkthrough-v1 --url-prefix /media/walkthrough-v1
```

- The command only writes to a **new** output directory. Pick a versioned
  directory on updates; it will not replace existing encodes. Keep originals
  outside the output. Ship the generated directory without moving or flattening
  its HLS init files, segments, or playlists. Do not publish masters unless
  you choose to.
- Widths clamp to the source. `"native"` includes a native-width variant;
  H.264 dimensions are even. Still WebP quality can be set with an optional
  `"quality"` from 1 to 100 (default 88).
- `"hls": true` adds 30 fps H.264 fMP4 with aligned two-second segments
  and measured bandwidth. Available rungs are 240p, 360p, 480p, 720p and
  1080p up to the source height, or one native-height rung below 240p. Use a
  sufficiently large master for adaptive playback. The `widths` settings
  choose progressive MP4 renditions independently.
- `manifest.json` in the output contains dimensions, byte counts and URLs for
  each asset ID, plus an `hls` master URL when packaged. Use a site-root
  `--url-prefix` matching the directory under `public`. Prepend the Astro base
  path only in the adapter, not in this manifest. Keep HLS child URLs relative.
  Serve playlists as `application/vnd.apple.mpegurl`, init and progressive MP4
  as `video/mp4`, and `.m4s` as `video/iso.segment`; serve byte ranges for MP4.
  For a separate media origin, configure CORS for the playlists and all parts.

## Render

Example frontmatter, from `src/pages/index.astro` or a similar page:

```astro
---
import Clip from '../components/Clip.astro';
import ResponsiveStill from '../components/ResponsiveStill.astro';
import { clipFromManifest, stillFromManifest } from '../lib/media-manifest';
import manifest from '../../public/media/walkthrough-v1/manifest.json';

const resolve = (path: string) => import.meta.env.BASE_URL.replace(/\/$/, '') + path;
const diagram = stillFromManifest(manifest, 'diagram', resolve, 960);
const movie = clipFromManifest(manifest, {poster: 'poster', mp4: 'walkthrough'}, resolve);
---
<ResponsiveStill media={diagram} alt="Description of the diagram"
  sizes="(max-width: 640px) 95vw, 640px"/>
<Clip media={movie} title="Walkthrough" quality startQuality="auto"
  sizes="(max-width: 640px) 95vw, 640px"/>
```

Provide `sizes` matching the actual CSS width so the browser picks a suitable
preview. The fourth argument to `stillFromManifest` caps preview candidates
(default 1280); the largest generated rendition is put in `data-lightbox-src`,
not in the preview `srcset`. To open an inspector, wrap the image in a labeled
button and call `setupImageLightbox(dialog).open(describeResponsiveStill(img),
{opener: button})` on click. `describeResponsiveStill` is exported by
`src/lib/site/responsive-still.js`: it paints already-decoded pixels, requests full
detail only on open, and retains the preview if the upgrade fails. Render
`src/components/ImageLightboxDialog.astro` once per page. See the fixture below
for the complete markup and listener.

Use `quality` for the optional selector (hls.js and at least two rungs only).
`startQuality="auto"` starts normally by bandwidth and player size.
`startQuality="top"` prefers the highest rung initially, not a manual lock.
The player does not need a rail, and a standalone clip never autoplays.
If your media already has URLs, omit the manifest and pass e.g.
`media={{mp4: '/media/walkthrough.mp4'}}` to `Clip`.

## Independent example and regression

The full page is [the media fixture](../tools/fixtures/media-delivery/index.astro).
Its [author manifest](../tools/fixtures/media-delivery/author.json) packages a
synthetic chart and test signal; no fixture binaries are checked in. From the
repository root:

```sh
npm ci
npx playwright install chromium
node tools/check-media-delivery.mjs
```

The test generates all files into a temporary directory, builds only the
fixture page, and serves the result under a nested base path. It plays actual
video, verifies Auto/manual HLS switching and AAC requests, and then verifies
playing MP4 after an invalid playlist or unavailable HLS transport. It also
checks narrow/wide preview selection, a deferred full-size lightbox upgrade,
and retention of the preview if that upgrade fails. To package the same demo
media independently, run
`bash tools/fixtures/media-delivery/generate.sh public/demo-media` with a new
destination; the fixture's root-relative prefix is `/demo-media`.
