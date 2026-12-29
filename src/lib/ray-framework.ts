import {mountInteractiveFigure} from './interactive-figure/index.js';
import {animatedStack} from './interactive-figure/animated-stack.js';
import {neighbor} from './framework-neighbor.js';

// Interaction adapted from Tom-Notch/USF website@fcf9c7a,
// src/components/InteractiveFramework.tsx (BSD-3-Clause; public/licenses/USF.txt).
// This adapter owns RayCal's artwork, layout and interaction policy. The figure
// controller only sees disclosure triggers and panels.
export function mountRayFramework(root: HTMLElement) {
  const scope = new AbortController();
  const {signal} = scope;
  const overview = root.querySelector<HTMLElement>('[data-overview]')!;
  const caption = root.querySelector<HTMLElement>('.rf-caption')!;
  const diagram = overview.querySelector<SVGSVGElement>('.rf-map')!;
  const scene = diagram.querySelector<SVGGElement>('.rf-scene')!;
  const targets = Array.from(diagram.querySelectorAll<SVGRectElement>('[data-stage]'));
  const holes = Array.from(diagram.querySelectorAll<SVGEllipseElement>('[data-hole]'));
  const mobile = matchMedia('(max-width: 767px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const preview = diagram.querySelector<SVGImageElement>('.rf-art')!;
  const inset = diagram.querySelector<SVGImageElement>('.rf-mask-inset')!;
  const detail = diagram.querySelector<SVGGElement>('.rf-detail-art')!;
  const cut = diagram.querySelector<SVGPathElement>('[data-rf-cut]')!;
  const {width: W, height: H} = diagram.viewBox.baseVal;

  let previewWidth = 0;
  function loadOverview() {
    if (previewWidth) return;
    const phone = mobile.matches && overview.clientWidth * devicePixelRatio <= 1680;
    previewWidth = phone ? 1680 : 2520;
    diagram.classList.add('rf-near');
    preview.setAttribute('href', (phone ? preview.dataset.rfPhone : preview.dataset.rfSrc)!);
    inset.setAttribute('href', inset.dataset.rfSrc!);
  }
  const load = new IntersectionObserver(entries => {
    if (!entries.some(e => e.isIntersecting)) return;
    loadOverview();
    load.disconnect();
  }, {rootMargin: '180px'});
  load.observe(overview);

  function sharpen(target?: SVGRectElement, scale = 1) {
    const required = overview.clientWidth * scale * devicePixelRatio * (window.visualViewport?.scale ?? 1);
    const url = target && required > previewWidth ? target.dataset.tile : undefined;
    if (url === detail.firstElementChild?.getAttribute('href')) return;
    // Keep the overview until the selected tile has loaded; then cut out its
    // rectangle so the native translucent glass does not paint twice.
    preview.removeAttribute('clip-path');
    detail.replaceChildren();
    if (!target || !url) return;
    const [x, y, w, h] = target.dataset.tileBox!.split(' ').map(Number);
    const tile = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    for (const [key, value] of Object.entries({x, y, width: w, height: h, opacity: 0})) {
      tile.setAttribute(key, String(value));
    }
    tile.addEventListener('load', () => {
      if (tile.parentNode !== detail) return;
      cut.setAttribute('d', `M0 0H${W}V${H}H0Z M${x} ${y}h${w}v${h}h${-w}Z`);
      preview.setAttribute('clip-path', `url(#${cut.parentElement!.id})`);
      tile.removeAttribute('opacity');
    }, {once: true, signal});
    tile.addEventListener('error', () => tile.remove(), {once: true, signal});
    detail.append(tile);
    tile.setAttribute('href', url);
  }

  let active: string | null = null, teaser: string | null = null;
  let triggerHover: string | null = null, labelHover: string | null = null;
  function spotlight() {
    const hovered = labelHover ?? triggerHover;
    const open = active ?? teaser;
    const primary = open ?? hovered;
    root.style.setProperty('--level', open ? '.25' : hovered ? '.5' : '1');
    for (const hole of holes) {
      hole.style.fillOpacity = hole.dataset.hole === primary ? '1' : hole.dataset.hole === hovered ? '.72' : '0';
    }
  }

  function zoom() {
    const target = targets.find(el => el.dataset.stage === active);
    const width = overview.clientWidth;
    if (!mobile.matches || !target || !width) {
      scene.style.transform = 'none';
      overview.style.paddingBlock = '0%';
      sharpen();
      return;
    }
    loadOverview();
    const b = target.getBBox();
    // Center and scale the original drawing, adding block space for tall regions.
    const scale = Math.max(1, Math.min(.9 * W / b.width, 3, (innerHeight * .24) * W / width / (b.height + 36)));
    const dx = 50 - 100 * (b.x + b.width / 2) / W;
    const dy = 50 - 100 * (b.y + b.height / 2) / H;
    const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    const maxShift = 50 * (1 - 1 / scale);
    scene.style.transform = `scale(${scale}) translate(${clamp(dx, maxShift)}%, ${clamp(dy, maxShift)}%)`;
    overview.style.paddingBlock = Math.max(0, (scale * (b.height + 36) - H) / 2 / W * 100) + '%';
    sharpen(target, scale);
  }

  const key = 'raycal-framework-hint-v2';
  const seen = (k: string) => {try {return sessionStorage.getItem(k) === '1';} catch {return false;}};
  const mark = (k: string) => {try {sessionStorage.setItem(k, '1');} catch {}};
  if (seen(key)) root.dataset.explored = '';
  let peekTimer = 0;
  const figure = mountInteractiveFigure(root, {
    overviewLabel: 'Full framework',
    createSurface: animatedStack(root.querySelector<HTMLElement>('[data-rf-stack]')!, {
      onMoving: (moving: boolean) => root.toggleAttribute('data-moving', moving),
    }),
    canDismiss: (event: KeyboardEvent) => !(event.target as Element).closest('.sphere-expanded'),
    onChange({selected, preview, hovered}) {
      triggerHover = hovered;
      if (active !== selected || teaser !== preview) {
        if (selected) {
          clearTimeout(peekTimer);
          root.dataset.explored = '';
          mark(key);
        }
        active = selected;
        teaser = preview;
        root.toggleAttribute('data-peek', !!teaser);
        root.toggleAttribute('data-active', !!(active ?? teaser));
        caption.setAttribute('aria-hidden', String(!!active));
        zoom();
      }
      spotlight();
    },
  });

  // One-time, inert affordance as the caption comes into view.
  const peek = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    peek.disconnect();
    if (seen(key) || seen(key + '-peek') || reduced.matches) return;
    mark(key + '-peek');
    peekTimer = window.setTimeout(() => {
      if (active || seen(key) || document.hidden || e.target.getBoundingClientRect().bottom < 0) return;
      if (figure.preview('ray')) peekTimer = window.setTimeout(() => figure.preview(null), 920);
    }, 500);
  }, {rootMargin: '0px 0px -48px', threshold: .7});
  peek.observe(caption);

  mobile.addEventListener('change', zoom, {signal});
  const resize = () => {if (active) zoom();};
  window.addEventListener('resize', resize, {signal});
  window.visualViewport?.addEventListener('resize', resize, {signal});

  let suppressedUntil = 0;
  overview.addEventListener('click', event => {
    if (performance.now() < suppressedUntil && event.detail > 0) event.preventDefault();
  }, {capture: true, signal});
  // Also make the selectable text labels mouse aliases for their SVG trigger.
  for (const label of diagram.querySelectorAll<SVGTextElement>('[data-label-stage]')) {
    const id = label.dataset.labelStage!;
    label.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse') {labelHover = id; spotlight();}
    }, {signal});
    label.addEventListener('pointerleave', () => {labelHover = null; spotlight();}, {signal});
    label.addEventListener('click', event => {
      if (!event.defaultPrevented && !window.getSelection()?.toString()) figure.toggle(id);
    }, {signal});
  }

  // RayCal's optional spatial swipe. Neither activation nor keyboard uses a
  // sequence of stages, and the controller needs no bounding boxes.
  let start: Touch | null = null;
  overview.addEventListener('touchstart', e => {start = e.touches.length === 1 ? e.touches[0] : null;}, {passive: true, signal});
  overview.addEventListener('touchcancel', () => {start = null;}, {passive: true, signal});
  overview.addEventListener('touchend', e => {
    const origin = start;
    start = null;
    if (!active || !origin || !mobile.matches) return;
    const end = Array.from(e.changedTouches).find(t => t.identifier === origin.identifier);
    if (!end) return;
    const dx = end.clientX - origin.clientX, dy = end.clientY - origin.clientY;
    if (Math.hypot(dx, dy) < 36) return;
    suppressedUntil = performance.now() + 400;
    const next = neighbor(targets.map(el => ({id: el.dataset.stage!, box: el.getBBox()})), active, -dx, -dy);
    if (next) figure.select(next);
  }, {passive: true, signal});

  return () => {
    scope.abort();
    load.disconnect();
    peek.disconnect();
    clearTimeout(peekTimer);
    figure.destroy();
    sharpen();
  };
}
