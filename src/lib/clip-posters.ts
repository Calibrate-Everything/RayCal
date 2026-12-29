// The caller decides when a deferred image is close enough to load. Don't
// leave the request to native lazy loading after assigning a source.
export function loadPoster(img: HTMLImageElement) {
  const {src, srcset} = img.dataset;
  if (!src || img.hasAttribute('src')) return;
  if (srcset) img.srcset = srcset;
  img.src = src;
}

export function observePosters(images: Iterable<HTMLImageElement>) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      const img = entry.target as HTMLImageElement;
      loadPoster(img);
      observer.unobserve(img);
    }
  }, {rootMargin:'200px 0px'});
  for (const img of images) observer.observe(img);
}
