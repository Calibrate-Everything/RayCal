// Shared tab behavior. State changes immediately, even during rapid navigation.
// Animate only a decorative backing, never move labels or clone live content.
export function installPanelTabs(root: Element, options: {
  prepare?: (panel: HTMLElement) => void;
  onChange?: (panel: HTMLElement) => void;
} = {}) {
  const list = root.querySelector<HTMLElement>('[role=tablist]')!;
  const tabs = Array.from(list.querySelectorAll<HTMLButtonElement>('[role=tab]'));
  const panels = tabs.map(tab => document.getElementById(tab.getAttribute('aria-controls')!)!);
  let current = tabs.findIndex(t => t.getAttribute('aria-selected') === 'true');
  let backing: HTMLElement | undefined;
  let fade: Animation | undefined;

  function select(next: number, animate = false) {
    options.prepare?.(panels[next]);
    if (next === current) return;
    const motion = animate && !matchMedia("(prefers-reduced-motion: reduce)").matches && !!list.animate;
    const old = motion && (backing || tabs[current]).getBoundingClientRect();
    backing?.remove();
    backing = undefined;
    fade?.cancel();
    current = next;
    tabs.forEach((tab, i) => {
      tab.setAttribute('aria-selected', String(i === next));
      tab.tabIndex = i === next ? 0 : -1;
      panels[i].hidden = i !== next;
    });
    if (!old) return;
    const easing = 'cubic-bezier(.22,.72,.24,1)';
    const pill = document.createElement('span');
    pill.setAttribute('aria-hidden', 'true');
    pill.className = 'tab-ink';
    tabs[next].append(pill);
    backing = pill;
    const dest = pill.getBoundingClientRect();
    const sameLine = dest.width > 0 && Math.abs(old.top - dest.top) < 2;
    const move = pill.animate(sameLine ? [
      {transform: 'translateX(' + (old.left - dest.left) + 'px) scaleX(' + old.width / dest.width + ')'},
      {transform: 'none'},
    ] : [{opacity: 0}, {opacity: 1}], {duration: 240, easing, id: 'tab-ink'});
    move.onfinish = () => {
      pill.remove();
      if (backing === pill) backing = undefined;
    };
    fade = panels[next].animate([{opacity: .16}, {opacity: 1}],
      {duration: 220, easing, id: 'tab-content'});
  }

  function activate(i: number) {
    select(i, true);
    options.onChange?.(panels[i]);
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => activate(i));
    tab.addEventListener('keydown', event => {
      const n = tabs.length;
      const keys: Record<string, number> = {
        ArrowRight: (i+1)%n, ArrowLeft: (i+n-1)%n, Home: 0, End: n-1,
      };
      if (!Object.hasOwn(keys, event.key)) return;
      event.preventDefault();
      activate(keys[event.key]);
      tabs[keys[event.key]].focus({preventScroll: true});
    });
  });
  return {panels, select};
}
