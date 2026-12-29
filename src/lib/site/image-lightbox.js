// A media frame is {node, width, height}. Supply an immediate preview, an
// async load(signal), or both. A failed upgrade keeps any existing preview.
export function setupImageLightbox(dialog, {onChange = () => {}} = {}) {
  if (typeof dialog?.showModal !== 'function') return;
  const title = dialog.querySelector('h2');
  const stage = dialog.querySelector('.image-lightbox-stage');
  const media = dialog.querySelector('.image-lightbox-media');
  const message = dialog.querySelector('.image-lightbox-message');
  const close = dialog.querySelector('.image-lightbox-close');
  const out = dialog.querySelector('[data-zoom=out]');
  const fit = dialog.querySelector('[data-zoom=fit]');
  const plus = dialog.querySelector('[data-zoom=in]');
  const percent = fit.querySelector('span');
  const announcement = dialog.querySelector('.image-lightbox-tools [role=status]');
  const controls = [close, out, fit, plus];
  const max = 6;
  const pointers = new Map();
  let session, statusTimer, backdropDown;
  let width, height, w, h, zoom, x, y, maxFitScale;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function render() {
    const dx = Math.max(0, (w * zoom - stage.clientWidth) / 2);
    const dy = Math.max(0, (h * zoom - stage.clientHeight) / 2);
    x = clamp(x, -dx, dx);
    y = clamp(y, -dy, dy);
    media.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px) scale(${zoom})`;
    stage.toggleAttribute('data-fit', zoom === 1);
    out.setAttribute('aria-disabled', String(!w || zoom === 1));
    fit.setAttribute('aria-disabled', String(!w || zoom === 1));
    plus.setAttribute('aria-disabled', String(!w || zoom === max));
    const next = Math.round(zoom * 100) + '%';
    if (percent.textContent !== next) {
      percent.textContent = next;
      clearTimeout(statusTimer);
      statusTimer = setTimeout(() => { announcement.textContent = next + ' of fit size'; }, 200);
    }
  }

  function resize() {
    const ratio = width && height ? Math.min(stage.clientWidth / width, stage.clientHeight / height, maxFitScale) : 0;
    w = width * ratio;
    h = height * ratio;
    media.style.width = w + 'px';
    media.style.height = h + 'px';
    render();
  }
  new ResizeObserver(() => { if (dialog.open) resize(); }).observe(stage);

  function showMessage(text) {
    message.textContent = text;
    message.hidden = !text;
  }
  function showFrame({node, width: frameWidth, height: frameHeight}, overlays) {
    node.setAttribute('aria-hidden', 'true');
    media.replaceChildren(node, ...overlays);
    width = frameWidth;
    height = frameHeight;
    showMessage('');
    resize();
  }

  function open({title: text, preview, load, overlays = [], fitLimit = Infinity}, {
    opener = document.activeElement, fallbackFocus,
  } = {}) {
    if (dialog.open || session) return false;
    const controller = new AbortController();
    const active = session = {controller, opener, fallbackFocus};
    title.textContent = text;
    width = height = x = y = 0;
    zoom = 1;
    maxFitScale = fitLimit;
    for (const overlay of overlays) {
      overlay.classList.add('image-lightbox-overlay');
      overlay.setAttribute('aria-hidden', 'true');
    }
    if (preview) showFrame(preview, overlays);
    else {
      media.replaceChildren(...overlays);
      showMessage('Loading image…');
    }

    // Stop any in-flight smooth section/focus scrolling before locking the page.
    window.scrollTo({top: window.scrollY, left: window.scrollX, behavior: 'instant'});
    dialog.showModal();
    resize();
    close.focus({preventScroll: true});
    onChange(true);
    if (load) void (async () => {
      try {
        const frame = await load(controller.signal);
        if (session === active && dialog.open) showFrame(frame, overlays);
      } catch {
        if (!preview && session === active && dialog.open) showMessage('Image unavailable.');
      }
    })();
    return true;
  }

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (!session) return;
    const {controller, opener, fallbackFocus} = session;
    session = null;
    controller.abort();
    clearTimeout(statusTimer);
    announcement.textContent = '';
    pointers.clear();
    stage.removeAttribute('data-dragging');
    media.replaceChildren();
    onChange(false);
    const target = opener?.isConnected ? opener : fallbackFocus?.();
    target?.focus({preventScroll: true});
  });
  dialog.addEventListener('pointerdown', event => { backdropDown = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (backdropDown && event.target === dialog) dialog.close();
    backdropDown = false;
  });

  function zoomAt(next, px = 0, py = 0, prevX = px, prevY = py) {
    if (!w) return;
    next = clamp(next, 1, max);
    x = px + (x - prevX) * next / zoom;
    y = py + (y - prevY) * next / zoom;
    zoom = next;
    if (zoom === 1) x = y = 0;
    render();
  }
  plus.addEventListener('click', () => zoomAt(zoom * 1.35));
  out.addEventListener('click', () => zoomAt(zoom / 1.35));
  fit.addEventListener('click', () => zoomAt(1));
  function point(event) {
    const rect = stage.getBoundingClientRect();
    return {x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2};
  }
  stage.addEventListener('wheel', event => {
    if (!w) return;
    event.preventDefault();
    const {x, y} = point(event);
    // Normalize line-mode mice and bound large jumps from individual ticks.
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
    zoomAt(zoom * Math.exp(clamp(-delta * .0025, -.7, .7)), x, y);
  }, {passive: false});
  stage.addEventListener('pointerdown', event => {
    if (!w || event.button !== 0 || pointers.size >= 2) return;
    if (event.pointerType === 'mouse') event.preventDefault();
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
    stage.setAttribute('data-dragging', '');
  });
  stage.addEventListener('pointermove', event => {
    const prev = pointers.get(event.pointerId);
    if (!prev) return;
    const next = point(event);
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)[1];
      const start = Math.hypot(other.x - prev.x, other.y - prev.y);
      const end = Math.hypot(other.x - next.x, other.y - next.y);
      if (start > 0) zoomAt(zoom * end / start, (next.x + other.x) / 2, (next.y + other.y) / 2,
        (prev.x + other.x) / 2, (prev.y + other.y) / 2);
    } else {
      x += next.x - prev.x;
      y += next.y - prev.y;
      render();
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) stage.addEventListener(type, event => {
    pointers.delete(event.pointerId);
    if (!pointers.size) stage.removeAttribute('data-dragging');
  });

  dialog.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Tab') {
      // Keep sequential navigation inside the modal, including Shift+Tab.
      const index = controls.indexOf(document.activeElement);
      if ((event.shiftKey && index <= 0) || (!event.shiftKey && (index < 0 || index === controls.length - 1))) {
        event.preventDefault();
        (event.shiftKey ? controls.at(-1) : controls[0]).focus();
      }
      return;
    }
    switch (event.key) {
      case '+': case '=': zoomAt(zoom * 1.35); break;
      case '-': zoomAt(zoom / 1.35); break;
      case '0': zoomAt(1); break;
      case 'ArrowLeft': x += 40; render(); break;
      case 'ArrowRight': x -= 40; render(); break;
      case 'ArrowUp': y += 40; render(); break;
      case 'ArrowDown': y -= 40; render(); break;
      default: return;
    }
    event.preventDefault();
  });
  return {open};
}
