# RayCal cold waterfall

From the repository root after `npm ci` and `npx playwright install chromium`:

```sh
node tools/measure-waterfall.mjs https://ray-cal.github.io/ tools/performance/public-after.json
# Separate shell for a production build:
npm run build && npm run preview -- --host 127.0.0.1 --port 4487
# Run against that local server:
node tools/measure-waterfall.mjs http://127.0.0.1:4487/RayCal/ /tmp/local.json
```

Fresh Chromium context per viewport, DPR 1, cache disabled, 10 Mbps down/5 Mbps up, 55 ms added latency. Public entry navigates through the actual ray-cal.github.io redirect. The recorded arrival includes both documents; the canonical document's Navigation Timing load and LCP exclude the first hop. Rows include monotonic request starts, first response, end, status and encoded bytes. Interaction steps center the second calibration example for 4.5 s and open the input-video chapter for 5.5 s. Counts are grouped by the phase at request start. Partial byte counts on streams are lower bounds (CDP does not always report in-progress bytes). These fixed observation windows are not total video file sizes or time-to-finish benchmarks. Local and public delivery are different; compare like with like. Repeat runs for timing distributions.

## Before: actual public, December 9, 2026

| viewport | arrival requests | arrival wire bytes | canonical LCP / load | initial URL → LCP / load¹ | rail / chapter requests |
|---|---:|---:|---:|---:|---:|
| 1440×920 | 17 | 240,362 | 3,116 / 4,148 ms | 3,861 / 4,893 ms | 26 / 18 |
| 390×844 | 22 | 309,800 | 672 / 1,086 ms | 1,008 / 1,422 ms | 27 / 19 |

¹ Approximate: add the measured delay before the canonical request (745 / 336 ms). One trace per viewport; neither LCP nor ranking of viewport speeds is a population estimate. The public rail and chapter both requested the correct movies but their clocks were still at zero at the sampling points.

Cold arrivals fetched an offscreen video poster and method-only typeface (85,152 desktop bytes combined); on the narrow public run, five distant quantitative table pictures also loaded. Entering the carousel armed distant slides, and opening the input chapter even requested Explorer's unrelated 3D module/movie. The input deck used three lossless master images (1,917,834 file bytes). Its display-only derivatives total 96,352 bytes; the original textures and all videos remain unchanged. Regenerate with `bash tools/build-method-card-previews.sh`.

[USF Carousel at fcf9c7a](https://github.com/Tom-Notch/USF/blob/fcf9c7a/src/components/Carousel.astro) activates expensive iframe sources only around the selected slide; [its framework](https://github.com/Tom-Notch/USF/blob/fcf9c7a/src/components/InteractiveFramework.tsx) uses lazy chapter media. RayCal uses viewport-aware poster requests clipped to the rail, panel-scoped font/data/media loading, and separate display posters and scientific textures. Keyboard controls, reduced motion, native video controls and centered autoplay remain available.

## Local production build: before → candidate

| viewport | arrival bytes | rail requests | chapter requests | Explorer movie / viewer requested by input chapter |
|---|---:|---:|---:|---|
| 1440×920 | 240,014 → 142,910 (−40.5%) | 7 → 3 | 37 → 31 | yes → no |
| 390×844 | 175,660 → 110,068 (−37.3%) | 16 → 4 | 33 → 30 | yes → no |

The local candidate includes the concurrent page edits. The number of cold requests was 16 → 17 at both sizes; bytes decreased, not the request count. Local timing showed no consistent LCP improvement (228 → 240 ms desktop; 196 → 196 ms narrow). Recheck after deployment; do not use these preview results as public measurements.
