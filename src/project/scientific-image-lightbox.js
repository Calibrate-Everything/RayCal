import {setupImageLightbox} from '../lib/site/image-lightbox.js';
import {copyImageTreatment} from '../lib/site/image-treatment.js';

const candidates = 'img[alt], svg[data-lightbox-preview]';
const excluded = [
  'a', 'button', 'label', 'summary', '[role=button]', '[role=link]', '[role=slider]',
  '[contenteditable=true]', '[inert]', '.clip-play', '.brand-logo', '.org-marks', '.ex-wipe', '.ex-sphere',
  '.sphere-stage', '[data-renderer]', '[data-media-deck]', '[data-no-lightbox]',
].join(',');
const trigger = '[data-lightbox-trigger]';
const layerLink = '[data-lightbox-layer]';

export function setupScientificImageLightbox(dialog, content) {
  if (!content) return;
  const lightbox = setupImageLightbox(dialog, {
    onChange: () => document.dispatchEvent(new Event('raycal:lightboxchange')),
  });
  if (!lightbox) return;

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

  function open(el, opener = el) {
    if (dialog.open) return;
    const returnHost = opener.parentElement;
    return lightbox.open(describeMedia(el), {
      opener,
      fallbackFocus: () => returnHost?.querySelector(trigger) ??
        returnHost?.closest('#explorer')?.querySelector('[data-ex=jump]'),
    });
  }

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
}

function describeMedia(el) {
  const title = el.getAttribute('alt') || el.dataset.lightboxLabel;
  const overlays = [];
  const annotation = el.nextElementSibling;
  if (annotation?.matches('svg[data-lightbox-overlay]')) {
    const overlay = copyImageTreatment(annotation, annotation.cloneNode(true));
    const style = getComputedStyle(annotation);
    overlay.style.fontFamily = style.fontFamily;
    overlay.style.fontWeight = style.fontWeight;
    overlays.push(overlay);
  }

  if (!(el instanceof HTMLImageElement)) {
    const node = copyImageTreatment(el, el.cloneNode(true));
    for (const attr of ['role', 'tabindex', 'aria-label', 'aria-haspopup', 'data-lightbox-trigger']) node.removeAttribute(attr);
    // Archive crops reference inline masks; keep their copies independent.
    node.querySelectorAll('[id]').forEach(definition => {
      const old = definition.id;
      definition.id = 'lightbox-' + old;
      node.querySelectorAll('[mask]').forEach(image => {
        if (image.getAttribute('mask') === `url(#${old})`) image.setAttribute('mask', `url(#${definition.id})`);
      });
    });
    const {width, height} = el.viewBox.baseVal;
    return {title, preview: {node, width, height}, overlays};
  }

  // Our generated srcsets contain one width or density descriptor per URL.
  const largest = el.srcset.split(',').map(part =>
    part.trim().match(/^(\S+)\s+([\d.]+)[wx]$/)
  ).filter(Boolean).sort((a,b)=>Number(b[2])-Number(a[2]))[0]?.[1];
  const src = el.dataset.lightboxSrc || largest || el.currentSrc || el.src || el.dataset.quantSrc;
  const upgrading = src && el.currentSrc && new URL(src, document.baseURI).href !== el.currentSrc;
  let preview;
  if (upgrading && el.complete && el.naturalWidth) {
    // Paint already-decoded pixels now; no duplicate thumbnail request.
    const {naturalWidth: width, naturalHeight: height} = el;
    const node = document.createElement('canvas');
    node.width = width;
    node.height = height;
    node.getContext('2d').drawImage(el, 0, 0, width, height);
    copyImageTreatment(el, node);
    preview = {node, width, height};
  }

  return {
    title, preview, overlays,
    fitLimit: preview || /\.svg(?:[?#]|$)/i.test(src) ? Infinity : 1.5,
    async load(signal) {
      const node = new Image();
      node.alt = '';
      node.draggable = false;
      node.decoding = 'async';
      node.fetchPriority = 'high';
      copyImageTreatment(el, node);
      if (src) node.src = src;
      try {
        await node.decode();
      } catch (error) {
        if (signal.aborted || preview || !el.currentSrc || el.currentSrc === node.src) throw error;
        node.src = el.currentSrc;
        await node.decode();
      }
      return {node, width: node.naturalWidth, height: node.naturalHeight};
    },
  };
}
