const candidates = 'img[alt], svg[data-lightbox-preview]';
const excluded = [
  'a', 'button', 'label', 'summary', '[role=button]', '[role=link]', '[role=slider]',
  '[contenteditable=true]', '[inert]', '.clip-play', '.brand-logo', '.org-marks', '.ex-wipe', '.ex-sphere',
  '.sphere-stage', '[data-renderer]', '[data-media-deck]', '[data-no-lightbox]',
].join(',');
const trigger = '[data-lightbox-trigger]';
const layerLink = '[data-lightbox-layer]';

export function setupImageLightbox(dialog, content) {
  if (typeof dialog?.showModal !== 'function' || !content) return;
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
  let source, returnHost, generation = 0, statusTimer, backdropDown;
  let width, height, w, h, zoom, x, y, maxFitScale;
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

  function enhance(el) {
    if (el.matches(layerLink)) {
      if (el.hasAttribute('href')) el.setAttribute('aria-haspopup', 'dialog');
      else el.removeAttribute('aria-haspopup');
      return;
    }
    if (!el.matches(candidates) || el.matches(trigger) || el.closest(excluded)) return;
    const name = (el.getAttribute('alt') ?? el.getAttribute('aria-label'))?.trim();
    if (!name || (el instanceof HTMLImageElement && !el.hasAttribute('src') &&
      !el.hasAttribute('srcset') && !el.hasAttribute('data-quant-src'))) return;
    el.setAttribute('data-lightbox-trigger', '');
    el.setAttribute('role', 'button');
    el.setAttribute('tabindex', '0');
    el.setAttribute('aria-haspopup', 'dialog');
    el.setAttribute('aria-label', 'Enlarge image: ' + name);
    if (el instanceof SVGSVGElement) el.dataset.lightboxLabel = name;
  }

  // Observe only content: lazy quantitative figures and dynamically replaced
  // Explorer cases share the same trigger behavior without page-level hooks.
  function scan(node) {
    if (!(node instanceof Element)) return;
    enhance(node);
    node.querySelectorAll(candidates + ', ' + layerLink).forEach(enhance);
  }
  scan(content);
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') enhance(record.target);
      else record.addedNodes.forEach(scan);
    }
  }).observe(content, {childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'srcset', 'href']});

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
  function open(el, opener = el) {
    if (dialog.open) return;
    const id = ++generation;
    const text = el.getAttribute('alt') || el.dataset.lightboxLabel;
    source = opener;
    returnHost = opener.parentElement;
    title.textContent = text;
    width = height = x = y = 0;
    zoom = 1;
    maxFitScale = Infinity;
    showMessage('Loading image…');

    const themed = getComputedStyle(el).filter;
    let display, snapshot;
    if (el instanceof HTMLImageElement) {
      display = new Image();
      display.alt = '';
      display.draggable = false;
      display.decoding = 'async';
      display.fetchPriority = 'high';
      // Our generated srcsets contain one width or density descriptor per URL.
      const largest = el.srcset.split(',').map(part =>
        part.trim().match(/^(\S+)\s+([\d.]+)[wx]$/)
      ).filter(Boolean).sort((a,b)=>Number(b[2])-Number(a[2]))[0]?.[1];
      const src = el.dataset.lightboxSrc || largest || el.currentSrc || el.src || el.dataset.quantSrc;
      const upgrading = src && el.currentSrc && new URL(src,document.baseURI).href !== el.currentSrc;
      if (upgrading && el.complete && el.naturalWidth) {
        // Paint already-decoded pixels now; no duplicate thumbnail request.
        snapshot = document.createElement('canvas');
        snapshot.width = width = el.naturalWidth;
        snapshot.height = height = el.naturalHeight;
        snapshot.getContext('2d').drawImage(el,0,0,width,height);
        snapshot.style.cssText = 'width:100%;height:100%;display:block';
        snapshot.style.filter = themed;
        snapshot.setAttribute('aria-hidden','true');
        showMessage('');
      }
      maxFitScale = snapshot || /\.svg(?:[?#]|$)/i.test(src) ? Infinity : 1.5;
      if(src) display.src = src;
    } else {
      display = el.cloneNode(true);
      for (const attr of ['role', 'tabindex', 'aria-label', 'aria-haspopup', 'data-lightbox-trigger']) display.removeAttribute(attr);
      // Archive crops reference inline masks; keep their copies independent.
      display.querySelectorAll('[id]').forEach(node => {
        const old = node.id;
        node.id = 'lightbox-' + old;
        display.querySelectorAll('[mask]').forEach(image => {
          if (image.getAttribute('mask') === `url(#${old})`) image.setAttribute('mask', `url(#${node.id})`);
        });
      });
      ({width, height} = el.viewBox.baseVal);
      showMessage('');
    }
    display.setAttribute('aria-hidden', 'true');
    display.style.filter = themed;
    media.replaceChildren(snapshot || display);
    const annotation = el.nextElementSibling;
    if (annotation?.matches('svg[data-lightbox-overlay]')) {
      const overlay = annotation.cloneNode(true);
      const style = getComputedStyle(annotation);
      overlay.style.fontFamily = style.fontFamily;
      overlay.style.fontWeight = style.fontWeight;
      media.append(overlay);
    }

    // Stop any in-flight smooth section/focus scrolling before locking the page.
    window.scrollTo({top: window.scrollY, left: window.scrollX, behavior: 'instant'});
    dialog.showModal();
    if (display instanceof HTMLImageElement) {
      async function load() {
        try {
          await display.decode();
        } catch {
          if (id !== generation || !dialog.open) return;
          if (snapshot) return; // Failed upgrade: keep the interactive preview.
          if (!el.currentSrc || el.currentSrc === display.src) throw Error('Image unavailable');
          display.src = el.currentSrc;
          await display.decode();
        }
        if (id !== generation || !dialog.open) return;
        if (snapshot) snapshot.replaceWith(display);
        width = display.naturalWidth;
        height = display.naturalHeight;
        showMessage('');
        resize();
      }
      load().catch(() => {
        if (id === generation && dialog.open) showMessage('Image unavailable.');
      });
    }
    resize();
    close.focus({preventScroll: true});
    document.dispatchEvent(new Event('raycal:lightboxchange'));
  }

  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    generation++;
    clearTimeout(statusTimer);
    announcement.textContent = '';
    pointers.clear();
    stage.removeAttribute('data-dragging');
    media.replaceChildren();
    document.dispatchEvent(new Event('raycal:lightboxchange'));
    const target = source?.isConnected ? source : returnHost?.querySelector(trigger);
    (target ?? returnHost?.closest('#explorer')?.querySelector('[data-ex=jump]'))?.focus({preventScroll: true});
    source = returnHost = null;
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

  function getTrigger(event) {
    const el = event.target.closest(trigger);
    // The trigger's own button role is intentional; check only ancestors.
    if (el && !el.parentElement.closest(excluded)) return el;
  }
  content.addEventListener('click', event => {
    if (event.defaultPrevented) return;
    const link = event.target.closest(layerLink + '[href]');
    if (link) {
      // Only dedicated image links opt in; the adjacent paper citation remains a link.
      const layer = [...(link.closest('#explorer')?.querySelectorAll('[data-layer]') ?? [])]
        .find(el => el.dataset.layer === link.dataset.lightboxLayer);
      const image = layer?.querySelector('img');
      if (image) {
        event.preventDefault();
        open(image, link);
      }
      return;
    }
    const el = getTrigger(event);
    if (!el) return;
    el.focus({preventScroll: true});
    open(el);
  });
  content.addEventListener('keydown', event => {
    const el = getTrigger(event);
    if (!el || event.defaultPrevented || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    if (!event.repeat) open(el);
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
}
