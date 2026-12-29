# Loop content rail

Use `src/components/LoopContentRail.astro` for the track and pagination, with
one `src/components/LoopContentCard.astro` per item in the default slot. The
rail needs the card labels in order so it can render named controls on the
server. The card takes that same label, its zero-based index and the total so
its slide name includes the position even before JavaScript runs.

```astro
---
import LoopContentRail from './LoopContentRail.astro';
import LoopContentCard from './LoopContentCard.astro';

const stops = ['Harbor', 'Wetland', 'Dunes'];
---
<LoopContentRail label="Trail stops" labels={stops}>
  {stops.map((label, index) => <LoopContentCard {label} {index} total={stops.length}>
    <h3>{label}</h3>
    <a href={`#stop-${index}`}>Read the notes</a>
    <Fragment slot="mirror">
      <h3>{label}</h3>
      <span>Read the notes</span>
    </Fragment>
  </LoopContentCard>)}
</LoopContentRail>
```

Put your actual content (text, figures, links, video, etc.) in the card body.
For a seamless visual wrap, provide a passive lookalike of similar dimensions
in the card's optional `mirror` slot. Do not put controls, active components,
IDs or playing media in that slot. The rail renders mirrors only as inert,
accessibility-hidden runway; it never duplicates the live cards. Without a
mirror it uses a plain label. With `cyclic={false}` or a single card there
are no mirrors. An empty rail renders nothing.

Set `--loop-rail-card-width`, `--loop-rail-gap` and
`--loop-rail-track-width` on the rail to change sizing (defaults:
40rem, 1rem and the container width). A focused track accepts Left/Right and
Home/End; its native touch/trackpad scroll and mouse drag all snap to cards.
Tab still reaches the original card controls. Add `data-loop-rail-no-drag`
to a subtree that should keep its own mouse gestures. Reduced-motion
preference disables smooth stepping and pagination animation.

The rail contains no playback or deferred-image implementation.
`ClipRail.astro` is the RayCal video adapter: it provides its own poster
mirrors, prepares them on the rail's `looprail:approach` event, displays
progress through `--loop-rail-progress`, and advances when a centered muted
preview ends. The generic rail itself never auto-advances.

**Example and checks:** Import `LoopContentRailExample.astro` and render
`<LoopContentRailExample/>` for ordinary nonvideo cards. Run
`node tools/check-loop-content-rail.mjs` for the independent fixture. Against
a served RayCal build, set `SITE_URL` and run
`node tools/check-clip-rails.mjs`, `node tools/check-clip-posters.mjs`,
and `node tools/check-centered-playback.mjs`.
