# Interactive figures

Use `src/lib/interactive-figure/index.js` when an authored figure has regions
that disclose more detail. This is a dependency-free ES module, not a diagram
renderer or a layout component. The author supplies the overview, hit areas,
detail content, CSS, and any resource-loading policy.

## Portable example

From the repository root, run `python3 -m http.server 8000` and open
<http://localhost:8000/tools/fixtures/interactive-figure/>. To copy the example
elsewhere, take the HTML and `index.js`, adjust its relative module import, and
serve over HTTP. No build or assets are required. The example shows two
independent watershed maps, a curved SVG path, a polygon, native HTML buttons
(including a second trigger for the marsh), and author-designed details in an
aside. There is no traversal order beyond the normal document Tab order.

## Authoring contract

- Put `data-interactive-figure` on a common ancestor. Author any HTML or SVG
  around the controls. Each `data-figure-trigger="key"` needs one matching
  `data-figure-panel="key"` in that root. Several controls can open the same
  panel. Keys are local; author-supplied DOM IDs must still be unique. The
  controller supplies missing panel IDs and links every trigger with
  `aria-controls` and `aria-expanded`.
- Use native `<button type="button">` in HTML. For an SVG path, polygon or
  other custom control, supply `role="button"`, `tabindex="0"`, an accessible
  name, a visible focus treatment, and a large enough hit area. The SVG's own
  paint and pointer-event rules determine where a hit lands. Keep oversized hit
  areas invisible when clicked or tapped; use `:focus-visible` for a keyboard
  focus cue, not `[aria-expanded]` for a persistent outline. Don't put
  interactive children into a trigger.
- Mark panels `hidden` before mounting and ensure author CSS respects it.
  Panels may be articles, figures, sidebars, or contain arbitrary authored
  markup or widget components. Put them in a logical Tab position. Add an
  optional `data-figure-status` on a visually hidden `role="status"` for
  selection announcements. `data-figure-label` can give it a shorter name;
  otherwise it uses the trigger's accessible-label attribute or text. Provide
  a static caption/summary if meaningful content must work without JavaScript.
- Call `mountInteractiveFigure(root, options)` once after the markup exists;
  call its `destroy()` when removing it. This snapshots the instance's
  controls and panels; destroy and remount after replacing that structure.
  Nested figure roots are independent. The controller doesn't cross shadow
  boundaries, move panels outside the root, trap focus, or turn details into
  modal dialogs.

Click, Enter, and Space toggle disclosure, with no automatic focus jump into
the panel. Escape from within the instance closes and restores the actual
opener, without scrolling. It is not a global keyboard shortcut; widgets can
handle Escape first by preventing default. If a programmatic switch would
hide the currently focused content, focus moves to the new trigger first.
Inactive panels are hidden from assistive technology and are inert when
visible (for example during an exit animation). Visual previews are never
expanded or announced.

## Hooks and custom surfaces

- `onChange({selected, preview, hovered})` provides keys or `null` for styling,
  author interactions, and resource loading. `labelFor(key, trigger)`,
  `overviewLabel`, and `canDismiss(event)` customize announcements or defer
  Escape to a child interaction. The returned controller also exposes
  `select(key)`, `toggle(key)`, `dismiss()`, and `preview(key)`; a null preview
  clears it. Reduced motion skips previews. No timers or previews are
  scheduled by the core.
- The default surface toggles `hidden` immediately and adds no layout.
  Supply `createSurface({root, panels, motion})` returning
  `{show(incomingPanelOrNull, {preview}), destroy?()}` for custom
  presentation. The controller owns inert/ARIA state; the presenter owns
  `hidden`, visual cleanup, and honoring the reduced-motion media query.
  Both methods should return synchronously; visual transitions may finish
  later, but inactive panels must not be interactive during them.
- `animated-stack.js` is an optional presenter for authored, overlaid HTML
  panels inside a measured viewport. Set the viewport to `position:relative`
  and position panels absolutely at its top with a natural content height.
  The adapter measures the selected panel, watches size changes, and
  animates height/opacity unless reduced motion is requested. It does not
  supply panel layout, clipping, or any CSS.

RayCal uses the stack presenter. Its SVG mask/zoom, delayed preview,
directional mobile swipe, and low/high-resolution raster loading live in the
RayFramework adapter. Those policies do not ship with the figure controller;
neither 3D nor media code is required to use the controller.

## Regression checks

Run `node tools/check-interactive-figure.mjs` with the repository's installed
dependencies and Playwright Chromium. It builds the real site into a temporary
directory, serves it along with the standalone example, and checks keyboard,
scope, motion, and RayCal’s responsive lazy artwork.
