export interface ArrivalSelectors {
  units?: string;
  heading?: string;
  lead?: string;
}

/** Animate each reading unit once, from the edge where it enters the viewport. */
export function installSectionArrival({
  units = '[data-arrival]',
  heading = 'h1,h2,h3,h4,h5,h6',
  lead = '[data-arrival-lead]',
}: ArrivalSelectors = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || !('IntersectionObserver' in window) || !Element.prototype.animate) return;

  const groups = new Map<Element, Element[]>();
  const animations = new Set<Animation>();
  const entering = new Map<Element, number>();
  let previousY = scrollY;
  let direction = 0;
  // An instant jump can bring a whole unit into view between two frames.
  // In that case use actual viewport travel, independent of the input device.
  function trackTravel() {
    const y = scrollY;
    if (y !== previousY) direction = Math.sign(y - previousY);
    previousY = y;
  }
  function disconnect() {
    observer.disconnect();
    changes.disconnect();
    document.removeEventListener('scroll', trackTravel);
    entering.clear();
  }
  function reveal(target: Element) {
    const batch = groups.get(target);
    if (!batch || batch[0].getAttribute('data-arrival-ready') === 'false') return;
    const first = batch.find(el => entering.has(el));
    if (!first) return;
    const offset = entering.get(first)!;
    for (const el of batch) {
      observer.unobserve(el);
      groups.delete(el);
      entering.delete(el);
      el.removeAttribute('data-arrival-pending');
      if (reduce.matches) continue;
      const animation = el.animate(
        [{ opacity: 0, translate: '0 ' + offset + 'px' }, { opacity: 1, translate: '0 0' }],
        { id: 'section-arrival', duration: 740, easing: 'cubic-bezier(.22,.58,.22,1)' },
      );
      animations.add(animation);
      animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
    }
    if (!groups.size) disconnect();
  }
  const changes = new MutationObserver(records => {
    for (const record of records) reveal(record.target as Element);
  });
  const observer = new IntersectionObserver(entries => {
    trackTravel();
    for (const {target,isIntersecting,boundingClientRect: box,rootBounds} of entries) {
      if (!groups.has(target)) continue;
      if (!isIntersecting) { entering.delete(target); continue; }
      const top = rootBounds?.top ?? 0, bottom = rootBounds?.bottom ?? innerHeight;
      const above = box.top <= top, below = box.bottom >= bottom;
      const side = above !== below ? (above ? -1 : 1)
        : direction || (box.top - top < bottom - box.bottom ? -1 : 1);
      const lift = Math.round(Math.min(64, Math.max(34, innerWidth * .05), innerHeight * .095));
      // Keep the entry side even if asynchronous content finishes much later.
      entering.set(target, side * lift);
      reveal(target);
    }
  });

  const unitSelector = [units, '[data-arrival]'].filter(Boolean).join(',');
  const leadSelector = [lead, '[data-arrival-lead]'].filter(Boolean).join(',');
  for (const el of document.querySelectorAll(unitSelector)) {
    if (groups.has(el) || el.parentElement?.closest('[data-arrival]')) continue;
    const next = el.nextElementSibling;
    const batch = el.matches(heading) && next?.matches(leadSelector) ? [el, next] : [el];
    // Never rewind something the reader can already see at initialization.
    if (batch.some(node => {
      const box = node.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight;
    })) continue;
    // A lead can enter before its heading when reading back up the page.
    for (const node of batch) {
      groups.set(node, batch);
      node.setAttribute('data-arrival-pending', '');
      observer.observe(node);
    }
    if (el.getAttribute('data-arrival-ready') === 'false')
      changes.observe(el, {attributes:true,attributeFilter:['data-arrival-ready']});
  }
  if (groups.size) document.addEventListener('scroll', trackTravel, {passive:true});
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    disconnect();
    for (const el of groups.keys()) el.removeAttribute('data-arrival-pending');
    groups.clear();
    for (const animation of animations) animation.cancel();
  });
}
