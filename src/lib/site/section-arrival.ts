export function installSectionArrival(units: string, headingSelector: string, leadSelector: string) {
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
// Observe reading units rather than individual words or interactive controls.
if(!reduce.matches){
 const groups=new Map<Element,Element[]>();
 const lift=Math.round(Math.min(64,Math.max(34,innerWidth*.05),innerHeight*.095));
 document.documentElement.style.setProperty('--arrival-lift',lift+'px');
 const ro=new IntersectionObserver(entries=>{
   for(const {target,isIntersecting} of entries)if(isIntersecting){
     ro.unobserve(target);

     if(!reduce.matches) for(const el of groups.get(target) ?? [target]){
       el.removeAttribute('data-arrival-pending');
       el.animate([{opacity:.12,translate:'0 '+lift+'px'},{opacity:1,translate:'0 0'}],
         {id:'section-arrival',duration:740,easing:'cubic-bezier(.22,.58,.22,1)'});
     }
   }
 },{rootMargin:lift+'px 0px'});
 for(const el of document.querySelectorAll(units)){
   const lead=el.nextElementSibling;
   if(el.matches(headingSelector) && lead?.matches(leadSelector))groups.set(el,[el,lead]);
   const batch=groups.get(el) ?? [el];
   // Never rewind something the reader can already see at initialization.
   if(batch.some(node=>{const r=node.getBoundingClientRect();return r.bottom>0 && r.top<innerHeight}))continue;
   batch.forEach(node=>node.setAttribute('data-arrival-pending',''));
   ro.observe(el);
 }
 reduce.addEventListener('change',()=>{if(reduce.matches){ro.disconnect();document.querySelectorAll('[data-arrival-pending]').forEach(el=>el.removeAttribute('data-arrival-pending'));document.getAnimations().filter(a=>a.id==='section-arrival').forEach(a=>a.cancel())}});
}
}
