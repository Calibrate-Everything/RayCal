import {copyImageTreatment} from './image-treatment.js';

// Convert a responsive <img> into the generic image inspector's media contract.
// Reading the data attribute does not fetch full resolution until load() runs.
export function describeResponsiveStill(image) {
  const title = image.alt;
  const full = image.dataset.lightboxSrc;
  let preview;
  if (image.complete && image.naturalWidth) {
    // Copy the pixels already painted, without making another thumbnail request.
    const {naturalWidth: width, naturalHeight: height} = image;
    const node = document.createElement('canvas');
    node.width = width;
    node.height = height;
    const ctx = node.getContext('2d');
    if (ctx) {
      ctx.drawImage(image, 0, 0, width, height);
      preview = {node:copyImageTreatment(image, node), width, height};
    }
  }
  const source = full || image.currentSrc || image.getAttribute('src');
  const load = source && (!preview || new URL(source, document.baseURI).href !== image.currentSrc)
    ? async signal => {
        const node = new Image();
        node.alt = '';
        node.draggable = false;
        node.decoding = 'async';
        if (signal.aborted) throw signal.reason;
        const cancel = () => node.removeAttribute('src');
        signal.addEventListener('abort', cancel, {once: true});
        try {
          node.src = source;
          await node.decode();
          return {node:copyImageTreatment(image, node), width: node.naturalWidth, height: node.naturalHeight};
        } finally {
          signal.removeEventListener('abort', cancel);
        }
      }
    : undefined;
  return {title, preview, load};
}
