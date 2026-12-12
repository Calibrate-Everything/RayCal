export interface ArrivalSelectors {
  units?: string;
  heading?: string;
  lead?: string;
}

/** Animate reading units once; an adjacent lead can arrive with its heading. */
export function installSectionArrival({
  units = '[data-arrival]',
  heading = 'h1,h2,h3,h4,h5,h6',
  lead = '[data-arrival-lead]',
}: ArrivalSelectors = {}) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || !('IntersectionObserver' in window) || !Element.prototype.animate) return;

  const groups = new Map<Element, Element[]>();
  const animations = new Set<Animation>();
  const lift = Math.round(Math.min(64, Math.max(34, innerWidth * .05), innerHeight * .095));
  document.documentElement.style.setProperty('--arrival-lift', lift + 'px');
  const near = new Set<Element>();
  function reveal(target: Element) {
    if (!near.has(target) || !groups.has(target) || target.getAttribute('data-arrival-ready') === 'false') return;
    near.delete(target);
    observer.unobserve(target);
    for (const el of groups.get(target) ?? []) {
      el.removeAttribute('data-arrival-pending');
      if (reduce.matches) continue;
      const animation = el.animate(
        [{ opacity: .12, translate: '0 ' + lift + 'px' }, { opacity: 1, translate: '0 0' }],
        { id: 'section-arrival', duration: 740, easing: 'cubic-bezier(.22,.58,.22,1)' },
      );
      animations.add(animation);
      animation.finished.then(() => animations.delete(animation), () => animations.delete(animation));
    }
    groups.delete(target);
    if (!groups.size) changes.disconnect();
  }
  const changes = new MutationObserver(records => {
    for (const record of records) reveal(record.target as Element);
  });
  const observer = new IntersectionObserver(entries => {
    for (const {target,isIntersecting} of entries) {
      if (!isIntersecting) { near.delete(target); continue; }
      near.add(target);
      reveal(target);
    }
  }, { rootMargin: lift + 'px 0px' });

  const unitSelector = [units, '[data-arrival]'].filter(Boolean).join(',');
  const leadSelector = [lead, '[data-arrival-lead]'].filter(Boolean).join(',');
  for (const el of document.querySelectorAll(unitSelector)) {
    // An explicitly grouped reading unit owns the entrance of its descendants.
    if (el.parentElement?.closest('[data-arrival]')) continue;
    const next = el.nextElementSibling;
    const batch = el.matches(heading) && next?.matches(leadSelector) ? [el, next] : [el];
    // Never rewind something the reader can already see at initialization.
    if (batch.some(node => {
      const box = node.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight;
    })) continue;
    groups.set(el, batch);
    batch.forEach(node => node.setAttribute('data-arrival-pending', ''));
    if (el.getAttribute('data-arrival-ready') === 'false')
      changes.observe(el, {attributes:true,attributeFilter:['data-arrival-ready']});
    observer.observe(el);
  }
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    observer.disconnect(); changes.disconnect(); near.clear();
    for (const batch of groups.values()) batch.forEach(el => el.removeAttribute('data-arrival-pending'));
    groups.clear();
    for (const animation of animations) animation.cancel();
  });
}
