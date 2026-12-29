// Disclosure behavior for authored HTML/SVG. The core does not inspect
// geometry, order regions, fetch content, or assume where details are placed.
const rootSelector = '[data-interactive-figure]';
let nextId = 0;

function panelId(panel) {
  if (panel.id) return panel.id;
  let id;
  do id = 'interactive-figure-detail-' + ++nextId;
  while (panel.ownerDocument.getElementById(id) || panel.getRootNode().getElementById?.(id));
  return panel.id = id;
}

function immediateSurface({panels}) {
  return {
    show(incoming) {
      for (const panel of panels) panel.hidden = panel !== incoming;
    },
  };
}

export function mountInteractiveFigure(root, {
  createSurface = immediateSurface,
  onChange = () => {},
  canDismiss = () => true,
  labelFor = (_id, trigger) => trigger.dataset.figureLabel || trigger.getAttribute('aria-label') || trigger.textContent.trim(),
  overviewLabel = 'Overview',
} = {}) {
  if (!root.matches(rootSelector)) throw new Error('Interactive figure root needs ' + rootSelector);
  const local = selector => Array.from(root.querySelectorAll(selector)).filter(el => el.closest(rootSelector) === root);
  const panels = new Map();
  for (const panel of local('[data-figure-panel]')) {
    const id = panel.dataset.figurePanel;
    if (!id || panels.has(id)) throw new Error('Interactive figure panels need distinct, nonempty keys');
    panels.set(id, panel);
  }
  const triggers = new Map();
  const controls = local('[data-figure-trigger]');
  for (const trigger of controls) {
    const id = trigger.dataset.figureTrigger;
    if (!panels.has(id)) throw new Error('No interactive figure panel for trigger: ' + id);
    if (!triggers.has(id)) triggers.set(id, []);
    triggers.get(id).push(trigger);
  }
  for (const id of panels.keys()) {
    if (!triggers.has(id)) throw new Error('No interactive figure trigger for panel: ' + id);
  }
  for (const trigger of controls) trigger.setAttribute('aria-controls', panelId(panels.get(trigger.dataset.figureTrigger)));

  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const motion = win.matchMedia('(prefers-reduced-motion: reduce)');
  const scope = new AbortController();
  const on = (el, name, fn, opts) => el.addEventListener(name, fn, {...opts, signal: scope.signal});
  const live = local('[data-figure-status]')[0];
  const surface = createSurface({root, panels: [...panels.values()], motion});
  let selected = null, demo = null, pointed = null, focused = null, opener = null;
  let destroyed = false, updating = false;

  function notify() {
    if (updating || destroyed) return;
    onChange({
      selected,
      preview: demo,
      hovered: (pointed || focused)?.dataset.figureTrigger ?? null,
    });
  }

  function render() {
    const incoming = panels.get(selected ?? demo) ?? null;
    for (const trigger of controls) {
      trigger.setAttribute('aria-expanded', String(trigger.dataset.figureTrigger === selected));
    }
    for (const panel of panels.values()) {
      const inactive = panel !== incoming || demo !== null;
      // Hidden markup is already out of the tab order. Only set inert when
      // needed to guard visible exits or previews; leave hidden markup
      // available for integrations that prepare widgets before disclosure.
      panel.inert = inactive && (panel === incoming || !panel.hidden);
      panel.setAttribute('aria-hidden', String(inactive));
    }
    surface.show(incoming, {preview: demo !== null});
    notify();
  }

  function change(id, trigger, restore = false) {
    if (destroyed || (id !== null && !panels.has(id))) return false;
    if (id === selected && demo === null) return false;
    const outgoing = panels.get(selected);
    const focus = root.getRootNode().activeElement ?? doc.activeElement;
    const rescue = outgoing?.contains(focus);
    const returnTo = opener;
    const next = triggers.get(id)?.[0];
    updating = true;
    selected = id;
    demo = null;
    opener = id === null ? null : (trigger ?? next);
    // Never leave live focus in content about to become inert (including
    // programmatic/swipe transitions). Closing returns to the actual opener.
    if (restore || rescue) {
      (opener ?? returnTo)?.focus({preventScroll: true});
      if (!opener) focused = pointed = null;
    }
    updating = false;
    render();
    if (live) live.textContent = id === null ? overviewLabel : labelFor(id, opener);
    return true;
  }

  function toggle(id, trigger) {
    return change(selected === id ? null : id, trigger);
  }

  for (const trigger of controls) {
    const id = trigger.dataset.figureTrigger;
    on(trigger, 'click', event => {
      if (event.defaultPrevented || event.target.closest(rootSelector) !== root) return;
      toggle(id, trigger);
    });
    // HTML buttons already synthesize a click from Enter/Space. SVG and
    // authored role=button controls do not.
    if (!trigger.matches('button, input[type="button"]')) {
      on(trigger, 'keydown', event => {
        if (event.defaultPrevented || event.target.closest(rootSelector) !== root ||
            !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        if (!event.repeat) toggle(id, trigger);
      });
    }
    on(trigger, 'pointerenter', event => {
      if (event.pointerType === 'mouse') { pointed = trigger; notify(); }
    });
    on(trigger, 'pointerleave', () => {
      if (pointed === trigger) { pointed = null; notify(); }
    });
    on(trigger, 'focus', () => { focused = trigger; notify(); });
    on(trigger, 'blur', () => {
      if (focused === trigger) { focused = null; notify(); }
    });
  }

  function preview(id) {
    if (destroyed || selected !== null || (id !== null && (!panels.has(id) || motion.matches)) || demo === id) return false;
    demo = id;
    render();
    return true;
  }

  function dismiss() {
    return selected === null ? preview(null) : change(null, null, true);
  }

  on(root, 'keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented || (!selected && !demo) ||
        event.target.closest(rootSelector) !== root || doc.fullscreenElement || !canDismiss(event)) return;
    event.preventDefault();
    dismiss();
  });
  on(motion, 'change', () => { if (motion.matches) preview(null); });
  render();

  return {
    select: id => change(id),
    toggle: id => toggle(id),
    dismiss,
    preview,
    destroy() {
      if (destroyed) return;
      dismiss();
      destroyed = true;
      scope.abort();
      surface.destroy?.();
      if (live) live.textContent = '';
    },
  };
}
