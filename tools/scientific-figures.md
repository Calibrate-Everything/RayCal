# Scientific figures

The Astro build does not need Python, the paper checkout, fonts, or its PDFs. It
renders live HTML/SVG text and plots over individual checked-in scientific image
panels in `public/fig/`. Paths respect the configured GitHub Pages base.

To regenerate the plates from a local copy of the paper:

```sh
uv run --python 3.12 tools/build_scientific_figures.py ../CVPR-2027-Spherical-Calibration
python3 tools/build_rayframework.py ../CVPR-2027-Spherical-Calibration
```

Publication reference for this export: `faef3f8f4d81b17cfc7dc87404e52fb3df02d2c5`.
The scientific panel script consumes the working-tree copy of
`fig/source/{figure4,figure5,retracking}`; use that revision to reproduce these
panels. The architecture script supports selecting the revision with `--ref`.

* Qualitative: six cameras, each with a stack of four distinct source frames,
  GT map and sphere, baseline/RayCal angular errors and effective support. The
  paper renderer applies valid masks and the fisheye replacement metadata. Error
  panels use the accepted saturation transfer, not the archived alpha variant.
* Legend: the source renderer’s angular LUT with neutral gray at the origin;
  ring radius is `m/(m+1)` for error in degrees. The five support stops follow
  `log(1+s)/log(1001)`.
* Retracking: the collaborator’s source frames and warps; errors come from
  `arrays.npz` with the paper’s soft cividis palette, linear over 0–0.5°, and
  gray for undefined reference. The display overlays the two ROIs, contours of
  all 12 footprints and the source coordinates of the highlighted views.
* Support: the source renderer verifies observed pixel counts and reconstructs
  actual track segments for frame 430. The eight-bin curve and quartiles are
  from the 1,079-sequence summary, not sampled from the paper graph. The
  accompanying accessible table reports the bin-specific sample counts.

After building and previewing the site, run the desktop/mobile browser checks:

```sh
node tools/check_scientific_figures.mjs http://localhost:4321/RayCal/
```

Requires the Playwright Chromium browser (`npx playwright install chromium`).
