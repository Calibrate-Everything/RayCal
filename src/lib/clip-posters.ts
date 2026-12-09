// Observe individual posters, not the entire rail: off-track slides and seam
// guards must not compete with the centered movie for bandwidth.
export function observePosters(images:NodeListOf<HTMLImageElement>) {
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){
      const img=entry.target as HTMLImageElement;
      img.srcset=img.dataset.srcset!;img.src=img.dataset.src!;
      observer.unobserve(img);
    }
  },{rootMargin:'200px 0px'});
  images.forEach(img=>observer.observe(img));
}
