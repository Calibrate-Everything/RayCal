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
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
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
    }
  }, { rootMargin: lift + 'px 0px' });

  for (const el of document.querySelectorAll(units)) {
    const next = el.nextElementSibling;
    const batch = el.matches(heading) && next?.matches(lead) ? [el, next] : [el];
    // Never rewind something the reader can already see at initialization.
    if (batch.some(node => {
      const box = node.getBoundingClientRect();
      return box.bottom > 0 && box.top < innerHeight;
    })) continue;
    groups.set(el, batch);
    batch.forEach(node => node.setAttribute('data-arrival-pending', ''));
    observer.observe(el);
  }
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    observer.disconnect();
    for (const batch of groups.values()) batch.forEach(el => el.removeAttribute('data-arrival-pending'));
    groups.clear();
    for (const animation of animations) animation.cancel();
  });
}
