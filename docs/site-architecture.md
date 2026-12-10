# Maintaining the project page

RayCal is a research website, not a template distribution. Reuse the
reader-facing behavior without requiring another paper to understand ray maps.

## Sections and navigation

Edit the ordered list in `src/project/sections.ts` and supply a matching
named Astro slot in `src/pages/index.astro`. The list supplies both navigation
labels and reading order. Slots render at build time without a client router
or extra layout wrappers. Missing, duplicate or unlisted sections fail the
build. Keep section IDs stable: inbound paper and result links use them.

The page chooses which reading units reveal together. The observer, first-paint
guard and reduced-motion behavior live in `src/lib/site/section-arrival.ts`.

## What stays with the paper

Hero poses, camera-specific colors, chart denominators, baseline citations,
Explorer readiness and renderer lifecycles are research decisions. Keep them in
the corresponding project figures and data adapters. A missing paper URL is not
an invitation to infer one. Do not ship scientific datasets, organization marks
or generated video fragments as sample data for another paper.

## Verification

From a clean Node 24 checkout run `npm ci && npm run build`. Run
`npx playwright install chromium` and `python3 tools/check-site-smoke.py dist`
for the same browser smoke tests as CI (Linux may also need browser system
dependencies). The command serves the built site on loopback and closes the
server afterward. It checks mobile/desktop section order and anchors, theme
persistence and keyboard interaction, and requests made before offscreen
sections are needed. The per-feature tests in `tools/` are still needed when
changing scientific displays or media behavior.

## Component entry points

- Paper details, credit links and typography overrides: `src/lib/project.js`.
  For a second paper without media or a wordmark see [the header guide](../tools/paper-intro.md).
- Clip media: `src/project/clip-media.ts` converts RayCal's asset keys to poster,
  MP4 and optional HLS URLs. The player accepts those descriptors directly;
  carousel selection and advancement belong to the rail.
- Interactive method figures: [authoring contract and portable example](interactive-figure.md).
  Supply your own HTML/SVG regions and panels. RayCal-specific zoom, masks,
  spatial swipe navigation and scientific tiles remain in its adapter.
- Image inspection: `src/lib/site/image-lightbox.js` handles the modal and
  viewport; `src/project/scientific-image-lightbox.js` supplies RayCal image
  sources, overlays, and Explorer integration.
