// Carry the inline image's treatment to a detached frame in a dialog.
// Copy the mode, not its computed CSS filter, so live theme changes still work.
export function copyImageTreatment(source, frame) {
  const preserved = source.closest('[data-image-tone="preserve"]');
  if (preserved) frame.setAttribute('data-image-tone', 'preserve');
  const depth = source.closest('main, [data-image-depth="soft"], [data-image-depth="none"]');
  if (depth) frame.setAttribute('data-image-depth', depth.getAttribute('data-image-depth') || 'soft');

  // HTML images participate by default; only tagged SVG surfaces and temporary
  // raster snapshots are opted in. An ordinary SVG annotation is not a surface.
  if (source instanceof HTMLImageElement || source.hasAttribute('data-image-surface')) {
    if (!(frame instanceof HTMLImageElement)) frame.setAttribute('data-image-surface', '');
  }
  return frame;
}
