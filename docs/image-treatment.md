# Image treatment

Import `src/styles/image-theme.css` once in the page shell. RayCal imports it
via `src/styles/site.css`. An ordinary `<img>` needs no attribute; images
inserted after load also follow the root theme. Dark mode applies
`invert(1) hue-rotate(180deg)` to the rendered image (not the source file).
An explicit `data-theme="light"` or `"dark"` overrides the device setting;
`"device"` or an absent setting follows `prefers-color-scheme`.

Put `data-image-tone="preserve"` on an image, a `<picture>`, or a surrounding
element to inherit an opt-out across a whole group. The shared treatment adds neither a filter nor a shadow to preserved surfaces; use this when source colors must be exact or
another renderer owns the appearance. For example, the clip play button
preserves its poster to match video playback, and the RayCal wordmark uses its
own SVG color scheme. A soft edge on main-content images remains independent of
luminance adaptation; `data-image-depth="none"` suppresses just the edge.

```html
<img src="diagram.webp" alt="A block diagram">
<figure data-image-tone="preserve">
  <picture>
    <source srcset="capture.avif" type="image/avif">
    <img src="capture.webp" alt="Recorded colors in the reference capture">
  </picture>
  <figcaption>Reference capture; colors do not change with the theme.</figcaption>
</figure>
```

CSS does not filter `video`, `canvas`, or inline SVG by default. Add
`data-image-surface` to one non-IMG visual only if it should have the same
treatment as an HTML image. RayCal marks the Explorer's outer archive crop and
the framework's composed diagram, not their nested SVG images or masks.
Retracking's annotation SVG remains a separate, unfiltered overlay. The sphere
viewer still transforms only its scientific fragments after sRGB encoding; its
shell, alpha, and background are not part of that transform. Do not mark its
canvas as an image surface. Printing uses source colors.

RayCal's lightbox runs `copyImageTreatment(source, frame)` from
`src/lib/site/image-treatment.js` for each representation of the same image:
a temporary decoded-thumbnail canvas, the full-resolution IMG, or a cloned
archive SVG. This copies the policy, not its computed filter; an OS/manual
theme change while the dialog is open updates the page and modal together.
An SVG annotation remains separate and is not marked by copying an image's policy.

## Example and test

`src/components/ImageTreatmentExample.astro` contains neutral generated
swatches, with no paper assets. Place `<ImageTreatmentExample />` in a page's
`<main>` after loading the stylesheet. Mount `ImageLightbox.astro` outside
`<main>` if you want the example's `data-lightbox-src` to open the large image.
Run the focused browser check against the real built site:

```sh
SITE_URL=http://127.0.0.1:4377/RayCal/ node tools/check-image-treatment.mjs
SITE_URL=http://127.0.0.1:4377/RayCal/ node tools/check-image-lightbox.mjs
SITE_URL=http://127.0.0.1:4377/RayCal/ node tools/check-sphere-theme.mjs
```
