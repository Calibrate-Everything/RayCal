# Field Notes shell example

`src/pages/index.astro` uses the production shell components with a separate
brand, palette, storage key, section setup, and event name. It imports no RayCal
content or styles. Run `node tools/check-base-shell.mjs` from the repository root
(Playwright Chromium and WebKit required). The check builds into a temporary
directory and removes it on exit.

## Use in another Astro page

- Place `<SiteShellHead theme={theme}/>` in `<head>`. Pass the same
  `theme = {storageKey, defaultTheme?, changeEvent?}` to
  `<Theme config={theme} slot="controls"/>` in the section nav. The default
  mode is `device` and the default change event is `site-theme-change`.
  Define the page palette using `html[data-theme]` and
  `prefers-color-scheme` for device mode; the fixture shows the CSS tokens
  consumed by the shell.
- Pass ordered `[id, label]` pairs as `destinations` to `SectionNav` and
  place the text/image brand in its default slot. Give the home link an
  accessible label via `homeLabel`. `topId` defaults to `top`; put that ID
  on the body and use the same value on `BackToTop`.
- Put `<ReadingProgress/>` before the nav and `<BackToTop/>` near the end
  of the body. Optional `--shell-progress-fill` sets the progress bar color
  or gradient.
- Add one `<SectionArrival/>` and mark reading units with `data-arrival`.
  A paragraph immediately following a marked heading can use
  `data-arrival-lead` to animate with it. Visible units aren't replayed or
  dimmed; reduced motion skips the effect. For existing content whose markup
  cannot be changed, pass `selectors={{units, heading, lead}}`.
