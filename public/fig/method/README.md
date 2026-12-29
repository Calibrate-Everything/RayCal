# RayCal interactive method

The overview uses the **label-free color artwork and soft mask embedded in the paper's Figure 2 PDF**. The optical artwork (including the glass arrows and scientific illustrations) is a 6300 × 2760 raster in the source, not a vector drawing. The browser renders the Noto Sans labels and interaction geometry as live SVG.

Click a region again, or press Escape, to collapse it. Desktop keeps the complete diagram stationary; small screens magnify the selected stage. The 1680-pixel phone overview or 2520-pixel desktop overview loads only near the viewport. A real selection that exceeds the preview's pixel density fetches just that stage's crop at the PDF's native resolution; it leaves the overview in place until the crop loads. No detail crops are requested for hover, the automatic peek, or the unzoomed desktop.

Regenerate from a pinned paper revision with Git, Poppler, and ImageMagick 7:
`python3 tools/build_rayframework.py /path/to/paper --ref <paper_commit>`.
See `provenance.json` for the input checksums. Run `node tools/build_rayframework.test.mjs` for the desktop/mobile geometry and interaction checks.
