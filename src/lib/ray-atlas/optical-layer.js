// Promote the existing transparent canvases, not a copy of each frame.
// Top-layer painting escapes arrival transforms/opacity and neighboring
// stacking contexts without changing the DOM ancestry or pointer geometry.
export function installOpticalLayer(atlas) {
  if (!HTMLElement.prototype.showPopover) return;
  const canvases = [...atlas.querySelectorAll('canvas[data-ray-atlas-overdraw]')];
  if (!canvases.length) return;

  // The three optical bitmaps are mostly transparent. Promoting them alone
  // cannot defocus HTML between or above the viewports. Composite a final,
  // input-transparent lens over the real viewport, on the same phase clock.
  const page = document.documentElement;
  let visible = false, raf = 0;
  function release() {
    cancelAnimationFrame(raf);
    raf = 0;
    page.removeAttribute('data-atlas-defocus');
    page.style.removeProperty('--atlas-view-blur');
    for (const canvas of canvases) {
      if (!canvas.hasAttribute('popover')) continue;
      canvas.hidePopover();
      canvas.removeAttribute('popover');
      canvas.style.removeProperty('--atlas-host-x');
      canvas.style.removeProperty('--atlas-host-y');
    }
  }
  function active() {
    return visible && !document.hidden && atlas.dataset.phase === 'transition';
  }
  function frame() {
    raf = 0;
    if (!active()) { release(); return; }

    {
      // Sample all anchors before writing styles. Scroll, responsive relayout,
      // and an in-flight section arrival can move them even without a resize.
      const anchors = canvases.map(canvas => canvas.parentElement.getBoundingClientRect());
      canvases.forEach((canvas, i) => {
        const {left, top} = anchors[i];
        for (const [key, value] of [['--atlas-host-x', left], ['--atlas-host-y', top]]) {
          const offset = value + 'px';
          if (canvas.style.getPropertyValue(key) !== offset) canvas.style.setProperty(key, offset);
        }
        if (!canvas.matches(':popover-open')) {
          canvas.setAttribute('popover', 'manual');
          canvas.showPopover();
        }
      });
    }
    page.setAttribute('data-atlas-defocus', '');
    page.style.setProperty('--atlas-view-blur', atlas.style.getPropertyValue('--atlas-view-blur'));
    raf = requestAnimationFrame(frame);
  }
  function sync() {
    if (!active()) release();
    else if (!raf) frame();
  }
  new IntersectionObserver(entries => {
    visible = entries.at(-1).isIntersecting;
    sync();
  }).observe(atlas);
  // The render loop also writes this attribute on frames that do not change
  // phase. Only run the lifecycle on a real phase boundary.
  new MutationObserver(records => {
    if (records.some(record => record.oldValue !== atlas.dataset.phase)) sync();
  }).observe(atlas, {attributeOldValue: true, attributeFilter: ['data-phase']});
  document.addEventListener('visibilitychange', sync);
}
