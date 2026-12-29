# RayCal logo design archive

The archive is repository-only: the site does not import it. Start with the [original Notability sketch](notability-sketch.png) or the [approved Pen-Section-04 preview](review/Pen-Section-04/preview.png).

## Review history

| Iteration | Contents |
| --- | --- |
| Faithful / Small (Dec 8, 2026) | Initial drawings, each as a standalone SVG and PNG in `review/` |
| Two-Rays (Dec 10) | Light and dark static SVG and 4096px PNG exports |
| Sphere-Section (Dec 10) | Adds the light and dark flow SVG exports |
| Pen-Section → -02 → -03 → -04 (Dec 10) | Four pen iterations; each has static/flow SVGs, 4096px PNGs and a preview. The first two include their original Python design scripts. |

[Inventory](review/inventory.tsv) records the original path, modification time (UTC), SHA-256 and storage location for every review file. The six original ZIPs are unchanged. Where a loose export was byte-identical to a ZIP member, only the ZIP copy is stored (`bundle.zip::member` in the inventory). Extract a ZIP alongside its preview to recover the original layout; for example:

```sh
cd design/logo/review/Pen-Section-04
unzip -n RayCal-Pen-Section-04.zip
```

**Sketch provenance.** The original Notability export, `Logo.pdf`, had one page. The rendered page was inspected: it showed only the black handwritten Ray/Cal mark, two yellow arrows and the multicolor C on otherwise blank paper. The archived PNG is a 720-dpi rendering cropped to that drawing, not the source PDF. It contains only PNG header, pixel data and end chunks: no PDF objects, text layers, annotations or document metadata.

## Tab icons

`public/favicon.svg` derives from the approved Pen-Section-04 static mark. It keeps the layered rays and lettering, thickens fine strokes, and uses the original C centerline with a continuous gradient so the mark survives at tab size. It has no background. Its own `prefers-color-scheme` query changes the ink and gold to the approved dark-browser colors independently of the site's theme button. The transparent 16/32/48px ICO is a fallback with medium-gray lettering for visibility on either background; ICO cannot contain a media query.

From the repository root, rebuild with `python3 design/logo/make-favicon.py` (Python 3.9+ and ImageMagick 7 with SVG support). Run `node tools/check-favicon.mjs` with Playwright Chromium installed to verify both browser schemes, actual lettering pixels and transparency.

## Directional gold

The production mark preserves the Pen-Section-04 silhouettes. In
`public/brand/raycal-pen-flow.svg`, each gold gradient travels one shaft length
from tail to tip per 3.6 seconds: R points inward and y points outward.
`public/brand/raycal-pen.svg` freezes the same gradients at their initial
phase for print and reduced motion. The original review exports remain unchanged.
