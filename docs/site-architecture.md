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
The first edge to enter determines the direction: content drops in from above or rises from below. Headings and leads move together even when the lead enters first. Delayed units keep their entry direction until ready.
For a new section, mark its reading units with `data-arrival`; these markers
are additive even when the project registers its own legacy selectors. For an
asynchronous display, set `data-arrival-ready="false"` on that unit in HTML
and set it to `true` after the first rendered frame (or a readable fallback).
It reveals once when both ready and in view. Do not create another observer or
animate individual canvases as well.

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

## Acceptance criteria for changes to these boundaries

1. **Clear ownership.** A maintainer can locate project content, the adapter,
   and shared behavior. A reusable module must not import RayCal's data or
   discover its controls via scientific section names.
2. **Demonstrated reuse.** Exercise the production component on unrelated
   content. Do not use a mock or a second implementation for the demo.
3. **Presentation parity.** Compare the migrated RayCal page to the pre-refactor
   production revision, not just to the demo. Check mobile/desktop and both
   themes. Match text, links, reading order, layout, figure annotations,
   image treatments, and interactive behavior in comparable states. Freeze
   motion and media for screenshot comparison. Any unexplained difference
   blocks release; CI success alone is not visual acceptance.

## Try everything together (without research assets)

From the repo root run `bash tools/build-site-kit-demo.sh /tmp/site-kit-example`
with an empty output directory, then `python3 -m http.server 8000 --bind
127.0.0.1 --directory /tmp/site-kit-example`. Visit http://localhost:8000.
The example composes the navigation, theme, back-to-top, arrival, looping
text cards, responsive still, zoom dialog and adaptive video. Its synthetic
test media is generated locally with FFmpeg, never copied from the paper.
See [image treatment](image-treatment.md), [loop content rails](loop-content-rail.md)
and [media delivery](media-delivery.md) for the individual contracts.

The shared SiteShellHead opens external HTTP(S) links in a new tab with noopener. Fragment links scroll this page; same-origin pages and resources use the current tab. Links inserted by widgets inherit the same policy. Download links, non-web schemes and explicit targets retain native behavior.

## Linked three-panel exhibits

Use `ThreePanelStage.astro` for three peer views on desktop and a full-width
result below two views on mobile. Pass one element per named slot: `left`,
`middle`, `result`. No Three.js or research assets are required. Compose with
the shared loop rail and arrival markers where useful. RayAtlas is the live
example. Its projection laws, sensor picking, relative surface flow and camera
poses belong to the exhibit, not the site template.
