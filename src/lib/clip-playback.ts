// Only the settled, sufficiently visible center slide may preview. The overview
// remains explicit play; rail previews stay muted and advance once on natural completion.
export function installClips() {
 const els=[...document.querySelectorAll<HTMLElement>('.clip')];
 const railClips=els.filter(el=>el.closest('.rail'));
 const video=(el:HTMLElement)=>el.querySelector('video')!;
 const button=(el:HTMLElement)=>el.querySelector('button')!;
 const media=matchMedia('(prefers-reduced-motion: reduce)');
 const net=(navigator as Navigator & {connection?:{saveData?:boolean,effectiveType?:string}}).connection;
 const conserve=()=>media.matches||net?.saveData;
 const lowBandwidth=()=>/^(slow-2g|2g|3g)$/.test(net?.effectiveType||'');
 let selected:HTMLElement|null=null;
 function reset(el:HTMLElement) {
   const v=video(el);v.pause();if(v.hasAttribute('src')){v.removeAttribute('src');v.load()}
   v.hidden=true;button(el).hidden=false;
 }
 async function start(el:HTMLElement,auto:boolean) {
   const v=video(el),b=button(el);
   if (!v.hasAttribute('src')) {
     const variants=JSON.parse(el.dataset.sources!) as {w:number,url:string}[];
     const width=conserve()||lowBandwidth()||innerWidth<=760?0:el.clientWidth*Math.min(devicePixelRatio,2);
     v.src=(variants.find(x=>x.w>=width)||variants.at(-1)!).url;
   }
   v.dataset.preview=String(auto);
   if(auto){v.defaultMuted=true;v.muted=true;v.playsInline=true;v.loop=false}
   else {v.muted=false;v.loop=false}
   b.hidden=true;v.hidden=false;if(!auto)v.focus({preventScroll:true});
   try{await v.play()}catch{if(v.paused && v.hasAttribute('src')){v.hidden=true;b.hidden=false}}
 }
 function clear(){if(selected){reset(selected);selected=null}}
 function schedule(){
   if(!timer)timer=window.setTimeout(()=>{timer=0;sync()},120);
 }
 function sync(){
   let winner:HTMLElement|null=null,score=Infinity;
   if(!document.hidden) for(const el of railClips){
      const r=el.getBoundingClientRect(), rail=el.closest('.rail')!.getBoundingClientRect();
      if(Math.abs(r.left+r.right-rail.left-rail.right)>4 || !r.height)continue;
      if(Math.min(innerHeight,r.bottom)-Math.max(0,r.top)<Math.min(innerHeight,r.height)*.45)continue;
      const d=Math.abs((r.top+r.bottom-innerHeight)/2);
      if(d<score){winner=el;score=d}
   }
   if(winner===selected)return;clear();
   if(!winner || conserve() || [...document.querySelectorAll('video')].some(v=>!v.paused&&!v.ended&&!v.closest('.rail')))return;
   selected=winner;void start(winner,true);
 }
 let timer=0;
 for(const el of els){
   const b=button(el),v=video(el);
   b.onclick=()=>{if(selected!==el)clear();if(railClips.includes(el))selected=el;void start(el,false)};
   v.addEventListener('ended',()=>{
     if(!v.ended || selected!==el || v.dataset.preview!=='true' || !v.muted ||
        document.hidden || conserve() || document.fullscreenElement || document.pictureInPictureElement)return;
     const rail=el.closest<HTMLElement>('.rail');
     if(!rail || rail.matches(':active') || rail.classList.contains('dragging'))return;
     const r=el.getBoundingClientRect(),t=rail.getBoundingClientRect();
     if(Math.abs(r.left+r.right-t.left-t.right)>4 ||
        Math.min(innerHeight,r.bottom)-Math.max(0,r.top)<Math.min(innerHeight,r.height)*.45)return;
     const next=rail.closest('.filmstrip')?.querySelector<HTMLButtonElement>('[data-next]');
     if(next && !next.disabled)next.click();
   });
   v.addEventListener('play',()=>document.querySelectorAll('video').forEach(other=>{if(other!==v)other.pause()}));
   new IntersectionObserver(([e])=>{if(!e.isIntersecting){if(selected===el)clear();else v.pause()}schedule()},{threshold:[0,.65,1]}).observe(el);
 }
 document.addEventListener('scroll',schedule,{capture:true,passive:true});
 addEventListener('resize',schedule);document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else schedule()});
 for(const event of ['pause','ended'])document.addEventListener(event,schedule,true);
 media.addEventListener('change',()=>{clear();schedule()});schedule();
}
