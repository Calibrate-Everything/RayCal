// The caller decides when a deferred image is close enough to load. Don't
// leave the request to native lazy loading after assigning a source.
export function loadPoster(img: HTMLImageElement) {
  if (!img.dataset.srcset || img.hasAttribute('srcset')) return;
  img.srcset = img.dataset.srcset;
  img.src = img.dataset.src!;
}

export function observePosters(images: NodeListOf<HTMLImageElement>) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) {
      const img = entry.target as HTMLImageElement;
      loadPoster(img);
      observer.unobserve(img);
    }
  }, {rootMargin:'200px 0px'});
  images.forEach(img => observer.observe(img));
}
