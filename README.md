# RayCal: Calibrating Generic Ray Models for Any Camera from Video in the Wild

[Project page](https://ray-cal.github.io/) · [Benchmark results (JSON)](https://calibrate-everything.github.io/RayCal/results.json) · [Guide for automated readers (llms.txt)](https://calibrate-everything.github.io/RayCal/llms.txt)

RayCal estimates a viewing direction for every pixel from video captured by any camera with fixed intrinsics, without requiring a supplied camera prior. Its output is a dense pixel-to-ray map rather than a choice of lens model.

This repository contains the Astro source and self-hosted interactive visualizations for the **project website**, not the calibration implementation. The short project URL redirects to the hosted site and preserves section anchors. Use the direct resource URLs above for data files.

## Develop and publish

Use Node 24, run `npm ci`, then `npm run dev`. For a production preview use `npm run build && npm run preview` and open the printed localhost address with the `/RayCal/` path. The generated files under `public/` are build inputs. The original `assets/` directory is not copied into the published site.

Pushes to the **`website` branch of `Calibrate-Everything/RayCal`** automatically check and build the site. GitHub Actions uploads the generated `dist/` and deploys it to GitHub Pages only after the required checks pass. Never commit `dist/` or serve the repository root as the Astro site. The public site needs neither a local server nor a live Python process.

## Build media / verify

- Original posters, videos and result sprites: `python3 tools/media.py`; validate with `python3 tools/media_check.py`. See [media contracts](tools/media.md).
- Scientific figures are [generated from paper sources](tools/scientific-figures.md), not paper-page exports. After regeneration run `python3 tools/figure-sizes.py`. Diagrams use theme colors or USF-style CSS invert/hue rotation on line art. Ray-direction hues, numerical heatmaps and photographs preserve their meaning across themes.
- Results Explorer: the existing `tools/build_results.py` uses RAYCAL_ROOT to update the underlying results. After updating those, rebuild responsive media.
- Source maps and recordings used by the sphere viewer have checksums and pixel conventions in public/sphere/provenance.json and public/sphere/replay/manifest.json. Replay and video projection are separate experiments. This site never sends user videos or runs optimization.
- `node tools/check-page.mjs` tests theme persistence, cold-load media, cards and explorer. Set SITE_URL and optionally SHOTS for screenshots. `node tools/check_scientific_figures.mjs URL` checks rendered science figures.
- Postdeploy console check: install Google Chrome, then run `AUDIT_JSON=/tmp/raycal-console.json node tools/check-live-console.mjs`. It follows the public redirect, opens the lazy Viser iframe, exercises the UI, and fails on Chrome CDP warnings, exceptions, failed requests or failed interactions. Set `SITE_URL` to audit a local production preview instead. The JSON preserves informational messages and browser-canceled requests separately.
- USF reference: [website branch](https://github.com/Tom-Notch/USF/tree/website), commit fcf9c7a. See public/licenses/USF.txt.

For reusable UI boundaries and browser checks, see [site architecture](docs/site-architecture.md).
