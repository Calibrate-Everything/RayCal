# RayCal interactive method

The overview uses the **label-free color artwork and soft mask embedded in the paper's Figure 2 PDF**, the very same rendered glass arrows, panels, and scientific illustrations. No flat arrows are drawn over the published connectors. The browser adds independently selectable Noto Sans labels at the original positions and interactive regions from the source layout. Neither theme recolors the science. The raw illustration cutouts remain available separately (the expanded sensor mask uses the original transparent-center, grey-corner cutout).

Click a region again, or press Escape, to collapse it. Desktop keeps the complete diagram stationary; small screens magnify the selected stage. The interaction follows the [USF Methodology section](https://tom-notch.github.io/USF/#methodology).

Regenerate from a pinned paper revision with Git, Poppler, and ImageMagick 7:
`python3 tools/build_rayframework.py /path/to/paper --ref <paper_commit>`.
See `provenance.json` for the input checksums. Run `node tools/build_rayframework.test.mjs` for the desktop/mobile geometry and interaction checks.
