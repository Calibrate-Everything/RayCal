// Optional presentation adapter for overlaid details in a measured viewport.
// For normal flow, a sidebar, or already animated surfaces, use the default
// presenter or supply your own. Accessibility state stays in the controller.
export function animatedStack(viewport, {previewHeight = 108, onMoving = () => {}} = {}) {
  return ({panels, motion}) => {
    const styles = new Map(panels.map(panel => [panel, panel.style.opacity]));
    const height = viewport.style.height;
    const fades = new Map();
    let incoming = null, preview = false, slide = null;

    function fit(animate = true) {
      const to = incoming ? Math.min(incoming.offsetHeight, preview ? previewHeight : Infinity) : 0;
      const from = viewport.getBoundingClientRect().height;
      slide?.cancel();
      slide = null;
      viewport.style.height = to + 'px';
      if (animate && !motion.matches && Math.abs(from - to) > .5) {
        const anim = viewport.animate([{height: from + 'px'}, {height: to + 'px'}], {
          duration: 460, easing: 'cubic-bezier(.25,.8,.25,1)',
        });
        slide = anim;
        onMoving(true);
        anim.onfinish = () => {
          if (slide !== anim) return;
          slide = null;
          onMoving(false);
        };
      } else onMoving(false);
    }

    function settle() {
      if (!motion.matches) return;
      for (const [panel, animation] of fades) {
        animation.cancel();
        panel.hidden = panel !== incoming;
      }
      fades.clear();
      fit(false);
    }

    const resize = new ResizeObserver(entries => {
      if (incoming && !preview && entries.some(({target}) => target === incoming) &&
          Math.abs(incoming.offsetHeight - parseFloat(viewport.style.height || '0')) > 1) fit();
    });
    for (const panel of panels) resize.observe(panel, {box: 'border-box'});
    motion.addEventListener('change', settle);

    return {
      show(next, options) {
        incoming = next;
        preview = options.preview;
        for (const panel of panels) {
          const showing = panel === incoming;
          if (panel.hidden && !showing) continue;
          const from = panel.hidden ? 0 : Number(getComputedStyle(panel).opacity);
          fades.get(panel)?.cancel();
          fades.delete(panel);
          panel.hidden = false;
          panel.style.opacity = showing ? '1' : '0';
          if (motion.matches) {
            panel.hidden = !showing;
            continue;
          }
          const animation = panel.animate([{opacity: from}, {opacity: showing ? 1 : 0}], {
            duration: showing ? 320 : 240, easing: 'ease-in-out',
          });
          fades.set(panel, animation);
          animation.onfinish = () => {
            if (fades.get(panel) !== animation) return;
            panel.hidden = !showing;
            fades.delete(panel);
          };
        }
        fit();
      },
      destroy() {
        resize.disconnect();
        motion.removeEventListener('change', settle);
        slide?.cancel();
        for (const animation of fades.values()) animation.cancel();
        for (const [panel, opacity] of styles) {
          panel.style.opacity = opacity;
          panel.hidden = true;
        }
        viewport.style.height = height;
        onMoving(false);
      },
    };
  };
}
