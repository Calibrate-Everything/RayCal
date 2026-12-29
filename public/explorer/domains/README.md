# Verified per-panel archive domains

`index.json`: `{version:1,groups:{[groupId]:{[caseId]:{sphere,map,base,ours,support}}}}`. Each present panel value is a path relative to this directory (a PNG with the actual domain in its **alpha** channel) or the string `opaque` for a confirmed full rectangle. Unlisted entries are unknown: leave the original sprite panel unmasked. Scale the mask to **100% 100% of the individual unletterboxed panel crop**, never the whole strip or the square publication tile. Map and support share the GT domain; method and sphere masks are independent. Do not transfer masks across sequences or apply scoring masks to input photography.

Rebuild and audit with `uv run tools/build_explorer_domains.py /path/to/CVPR-2027-Supplement-Review`. The generator checks the gallery without changing its images or cases.json.

## Source audit

The generator uses the manuscript checkout at `09795ee88b578c1f722b92a51843e0c9bd512723` and checks its inputs against the corresponding Git blobs. Three independent sources are joined by benchmark case ID:

- S1–S5: `fig/source/supp-qual/masks/manifest.json` binds all four native masks for each of 50 cases by file hash, pixel count and shape; the baseline and both score pairs must also match. All 500 public gallery panel alpha channels (two resolutions) are checked, not rewritten.
- Figures 4–5: seven native case exports provide GT scoring masks, native 240×240 sphere silhouettes and method-specific validity. A changed RayCal estimate for the highlighted c013 case is **not** used on its archived error panel.
- Figure 5 support correlation: `n_valid` counts the intersection of GT validity and finite nonzero estimated rays. Only an intersection that fills the entire image proves a full GT rectangle. An opaque RayCal error panel also requires the exact archive score pair. Partial scalar counts never determine a mask's shape.

The index covers 672 of 1,098 cases across 25 groups: 672 GT maps, 672 support panels, 503 RayCal error panels, 56 baseline error panels and 56 spheres. Of these 1,959 entries, 1,805 are confirmed opaque; the other 154 reference 29 unique alpha PNGs. No per-panel domain is asserted for the other 426 cases. Many of the known masks belong to cases already displayed with publication plates. Of the 1,044 rows the current Explorer renders from original JPEG strips, 618 have at least one known domain and two have a verified nonrectangular mask. Missing evidence is not a rectangular-domain claim.

Run `uv run tools/build_explorer_domains.py /path/to/CVPR-2027-Supplement-Review --check` to reproduce and compare bytes without changing the site.
