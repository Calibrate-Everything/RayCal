# Project header and publication data

Edit `src/lib/project.js` to set the project name, canonical site/base, share
image, and manuscript details. Keep formal author names in `paper.authors`;
`display`, `url`, `mark`, and `affiliation` are optional. The formal names
feed citation metadata, JSON-LD, and BibTeX; display overrides affect only the
header. `createPublication(project)` derives these outputs and the header's
`intro` props. Leave unavailable publication identifiers and links out rather
than publishing placeholder URLs.

Render the header with `<PaperIntro base={base} intro={publication.intro}/>`.
A header without a `title-logo` slot shows the full project title as text.
Supply a `title-logo` slot for a branded heading; optional `subtitleLines`
override the desktop wrapping only when that slot is present. Authors flow
into one wrapping row by default; `authorRowSizes` creates explicit rows
with any leftover authors in a final row. Contribution notes, affiliations,
organization logos, and actions render only when provided. Set an action's
`href` for a real link or its `status` for non-interactive status text. Logo
`src` and responsive variant paths are relative to the deployed base.

`RAYCAL_BASE_PATH` overrides the Astro build prefix without changing canonical
URLs, citation URLs, or the share image URL. Preview builds under a different
prefix include a noindex directive.

Run `npx playwright install chromium` once, then
`node tools/check-paper-intro.mjs`. The test builds a two-author project with
the same component and publication helper and no logo or video. It runs in an
isolated, ignored directory; the fixture under `tools/fixtures/paper-intro`
is never an Astro deployment route. For production metadata coverage, run
`python3 tools/check-discovery.py dist` after a normal build.

### Citation versions

The preprint keeps its existing paper fields. Only after publication, supply
`paper.proceedings` with a distinct `citationKey`, `booktitle`, numeric `year`,
and the verified `month`, `pages`, `doi` and `url` where available. The proceedings
entry inherits the paper title and author list, not the arXiv identifier or DOI.
It becomes the default tab and the canonical `citation.bib`; the arXiv tab
retains its separate copy action. With one version there is no tab switcher.
Update the corresponding discovery checks when the published citation changes.
