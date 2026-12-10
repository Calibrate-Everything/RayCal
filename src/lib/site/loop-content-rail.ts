// Generic scroll-snap carousel. The real articles are never cloned or replaced.
const controllers = new WeakMap<HTMLElement, LoopContentRail>();
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface LoopContentRail {
  track: HTMLElement;
  cards: readonly HTMLElement[];
  dots: readonly HTMLButtonElement[];
  readonly active: number;
  readonly interacting: boolean;
  step(direction: -1 | 1): void;
}

export function installLoopContentRail(root: HTMLElement): LoopContentRail | undefined {
  const installed = controllers.get(root);
  if (installed) return installed;
  const track = root.querySelector<HTMLElement>(':scope > [data-loop-rail-track]');
  const cards = Array.from(track?.querySelectorAll<HTMLElement>(':scope > [data-loop-rail-card]') ?? []);
  const dots = Array.from(root.querySelectorAll<HTMLButtonElement>(':scope > .paging > .dots > .dot'));
  const prev = root.querySelector<HTMLButtonElement>(':scope > .paging > [data-prev]');
  const next = root.querySelector<HTMLButtonElement>(':scope > .paging > [data-next]');
  if (!track || !prev || !next || !cards.length || cards.length !== dots.length) return;

  let active = 0;
  let requested: number | null = null;
  const n = cards.length, cyclic = root.dataset.cyclic === 'true' && n > 1;
  const logical = (i: number) => (i % n + n) % n;
  let guardCount = 0;
  let slots = cards;
  let copies = cards.map(card => [card]);
  let nearViewport = false;
  let pointer: number | null = null;
  let mouse: {x: number; left: number} | null = null;
  let dragged = false;

  function mirror(i: number) {
    const node = document.createElement('div');
    node.className = 'rail-guard';
    node.inert = true;
    node.setAttribute('aria-hidden', 'true');
    const template = cards[logical(i)].querySelector<HTMLTemplateElement>(':scope > template[data-loop-rail-mirror]');
    if (template) {
      const content = template.content.cloneNode(true) as DocumentFragment;
      // Decorative copies must not shadow IDs or request autofocus.
      content.querySelectorAll('[id], [autofocus]').forEach(el => {
        el.removeAttribute('id'); el.removeAttribute('autofocus');
      });
      node.append(content);
    }
    return node;
  }

  const pitch = () => n > 1 ? Math.abs(cards[1].getBoundingClientRect().left - cards[0].getBoundingClientRect().left) : 0;
  function buildMirrors() {
    if (!cyclic) return;
    const width = cards[0].getBoundingClientRect().width;
    const distance = pitch();
    // Reserve enough runway to leave the same neighbors visible after a rebase,
    // even if the consumer's cards are narrower than the default.
    const count = distance ? Math.max(3, 2 + Math.ceil((track.clientWidth - width) / (2 * distance))) : 3;
    if (count === guardCount) return;
    slots.filter(node => node.classList.contains('rail-guard')).forEach(node => node.remove());
    guardCount = count;
    const prefix = Array.from({length: count}, (_, i) => mirror(i - count));
    const suffix = Array.from({length: count}, (_, i) => mirror(n + i));
    track.prepend(...prefix);
    track.append(...suffix);
    slots = [...prefix, ...cards, ...suffix];
    copies = cards.map(() => []);
    slots.forEach((slot, j) => copies[logical(j - guardCount)].push(slot));
  }

  // An optional consumer can prepare content just before it enters the track.
  // The rail does not inspect card bodies or manage any resources itself.
  function approach(i: number) {
    if (!nearViewport) return;
    const prepare = (j: number) => {
      if (cyclic || (j >= 0 && j < n)) {
        for (const slot of copies[logical(j)]) slot.dispatchEvent(new Event('looprail:approach', {bubbles: true}));
      }
    };
    prepare(i);
    const distance = pitch();
    if (!distance) return;
    const radius = Math.min(n - 1, Math.ceil((track.clientWidth + cards[0].getBoundingClientRect().width) / (2 * distance)));
    for (let d = 1; d <= radius; d++) { prepare(i - d); prepare(i + d) }
  }

  function offset(i: number) {
    const s = slots[i + guardCount].getBoundingClientRect(), t = track.getBoundingClientRect();
    return (s.left + s.right - t.left - t.right) / 2;
  }

  function nearest() {
    let best = 0, distance = Infinity;
    slots.forEach((_, j) => {
      const i = j - guardCount, d = Math.abs(offset(i));
      if (d < distance) { best = i; distance = d }
    });
    return best;
  }

  function mark(i: number) {
    active = logical(i);
    dots.forEach((b, j) => {
      if (j === active) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    prev.disabled = !cyclic && active === 0;
    next.disabled = !cyclic && active === n - 1;
  }

  function move(i: number, smooth = false) {
    approach(i);
    track.scrollTo({left: track.scrollLeft + offset(i), behavior: smooth ? 'smooth' : 'instant'});
  }

  function settle() {
    if (track.classList.contains('dragging')) return;
    const i = nearest();
    requested = null;
    mark(i);
    if (i !== active) move(active); // Rebase onto the equivalent real article.
  }

  function go(i: number, animate = true) {
    if (!cyclic) i = Math.max(0, Math.min(i, n - 1));
    requested = i;
    mark(i);
    move(i, animate && !reducedMotion());
    if (Math.abs(offset(i)) <= 1) settle(); // Also handle commands that didn't produce a scroll event.
  }

  function step(direction: -1 | 1) {
    syncLayout();
    let from = requested ?? nearest();
    // Rapid commands at the seam continue from the canonical copy.
    if (from !== logical(from)) { from = logical(from); move(from) }
    go(from + direction);
  }

  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  dots.forEach((dot, i) => dot.addEventListener('click', () => { syncLayout(); go(i) }));
  track.addEventListener('keydown', e => {
    if (e.target !== track) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const rtl = getComputedStyle(track).direction === 'rtl';
      step((e.key === 'ArrowLeft') !== rtl ? -1 : 1);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      syncLayout();
      go(e.key === 'Home' ? 0 : n - 1);
    }
  });
  // Tab into real card content, never into a mirror. Native focus scrolling
  // can otherwise leave a card only partially visible at a snap boundary.
  track.addEventListener('focusin', e => {
    const i = cards.findIndex(card => card.contains(e.target as Node));
    if (i >= 0 && (i !== active || Math.abs(offset(i)) > 1)) go(i, false);
  });

  let timer: ReturnType<typeof setTimeout>;
  track.addEventListener('scroll', () => {
    if (requested === null) {
      const i = nearest();
      approach(i);
      mark(i);
    }
    clearTimeout(timer);
    timer = setTimeout(settle, 160);
  }, {passive: true});
  track.addEventListener('scrollend', settle);
  track.addEventListener('wheel', () => { requested = null }, {passive: true});

  const blockDrag = 'input, textarea, select, [contenteditable]:not([contenteditable=false]), [data-loop-rail-no-drag]';
  track.addEventListener('dragstart', e => {
    if ((e.target as HTMLElement).closest('[data-loop-rail-track]') === track &&
        !(e.target as HTMLElement).closest(blockDrag)) e.preventDefault();
  });
  track.addEventListener('pointerdown', e => {
    const target = e.target as Element;
    if (target.closest('[data-loop-rail-track]') !== track || !e.isPrimary) return;
    requested = null;
    dragged = false;
    pointer = e.pointerId;
    if (e.pointerType === 'mouse' && e.button === 0 && !target.closest(blockDrag) &&
        track.dispatchEvent(new CustomEvent('looprail:beforedrag', {bubbles: true, cancelable: true, detail: e}))) {
      mouse = {x: e.clientX, left: track.scrollLeft};
    }
  });
  track.addEventListener('pointermove', e => {
    if (!mouse || pointer !== e.pointerId) return;
    const dx = e.clientX - mouse.x;
    if (!dragged && Math.abs(dx) < 6) return;
    dragged = true;
    track.classList.add('dragging');
    track.setPointerCapture(e.pointerId);
    track.scrollLeft = mouse.left - dx;
  });
  function finish(e: PointerEvent) {
    if (pointer !== e.pointerId) return;
    pointer = null;
    mouse = null;
    if (track.classList.contains('dragging')) {
      const i = nearest();
      track.classList.remove('dragging');
      go(i);
    }
  }
  track.addEventListener('pointerup', finish);
  track.addEventListener('pointercancel', finish);
  track.addEventListener('lostpointercapture', finish);
  track.addEventListener('pointerleave', e => { if (!dragged) finish(e) });
  track.addEventListener('click', e => {
    if (dragged && e.detail) { e.preventDefault(); e.stopPropagation(); dragged = false }
  }, true);

  buildMirrors();
  go(active, false);
  new IntersectionObserver(([entry]) => {
    nearViewport = entry.isIntersecting;
    if (nearViewport) approach(requested ?? nearest());
  }, {rootMargin: '400px 0px'}).observe(track);
  let width = track.clientWidth, cardWidth = cards[0].getBoundingClientRect().width;
  // A key/click may arrive after layout has changed but before the observer
  // delivers. Recompute the runway before targeting a potentially stale seam.
  function syncLayout() {
    const w = track.clientWidth, c = cards[0].getBoundingClientRect().width;
    if (width !== w || cardWidth !== c) {
      width = w;
      cardWidth = c;
      buildMirrors();
      go(active, false);
    }
  }
  new ResizeObserver(syncLayout).observe(track);
  const controller = {
    track, cards, dots, step,
    get active() { return active },
    get interacting() { return pointer !== null || track.matches(':active') || track.classList.contains('dragging') },
  };
  controllers.set(root, controller);
  return controller;
}
