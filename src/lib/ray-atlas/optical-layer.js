// Promote the existing transparent canvases, not a copy of each frame.
// Top-layer painting escapes arrival transforms/opacity and neighboring
// stacking contexts without changing the DOM ancestry or pointer geometry.
export function installOpticalLayer(atlas) {
  if (!HTMLElement.prototype.showPopover) return;
  // Popovers paint in opening order, ignoring z-index. Keep the body last,
  // matching its foreground position during ordinary (non-popover) frames.
  const canvases = ['map', 'capture', 'body'].map(lane =>
    atlas.querySelector('[data-viewport="' + lane + '"] canvas[data-ray-atlas-overdraw]')).filter(Boolean);
  if (!canvases.length) return;

  let visible = false, raf = 0;
  function release() {
    cancelAnimationFrame(raf);
    raf = 0;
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
    // A native modal retains both interaction and visual precedence, even
    // when its opening precedes the start of the camera transition.
    if (document.querySelector('dialog:modal')) release();
    else {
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
