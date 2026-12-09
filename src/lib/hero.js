// A short scrub of the same f001…f149 sphere/camera sequence as the original.
// Only fetch the requested sampled frame; never queue all 149 on arrival.
export function setupHero(root) {
  if (!root) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(max-width:760px)');
  const net = navigator.connection;
  const pin = root.querySelector('.opening-scene');
  const canvas = pin.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const copy = pin.querySelector('figcaption');
  const claims = [...pin.querySelectorAll('.opening-claims span')];
  let active=false, tick=0, wanted='', drawn='', lastClaim=-1, lastProgress=-1, loading=false;
  const cache = new Map();
  function draw(key, img) {
    if (!active || key !== wanted || key === drawn) return;
    canvas.width=img.naturalWidth;
    canvas.height=img.naturalHeight;
    ctx.drawImage(img,0,0);
    drawn=key;
  }
  function frame() {
    if (!wanted || !active) return;
    const key=wanted;
    if (key===drawn) return;
    if (cache.has(key)) { draw(key,cache.get(key)); return; }
    if (loading) return;
    loading=true;
    const img=new Image();
    img.onload=()=>{
      loading=false;
      if (!active) return;
      cache.set(key,img);
      if(cache.size>5) cache.delete(cache.keys().next().value);
      draw(key,img);
      if(wanted!==key) frame();
    };
    img.onerror=()=>{loading=false;if(wanted!==key)frame()};
    img.src=root.dataset.media+key;
  }
  function update() {
    tick=0;
    if (!active) return;
    const sceneH=pin.offsetHeight, span=root.offsetHeight-sceneH;
    const offset=parseFloat(getComputedStyle(pin).top)-root.getBoundingClientRect().top;
    // An anchor/deep-page visit shouldn't cause a sequence download.
    if (offset > root.offsetHeight) {wanted='';return}
    const p=Math.min(1,Math.max(0,offset/(span||1)));
    const i=Math.min(3,Math.floor(p*4.15));
    if (i!==lastClaim) {
      claims.forEach((el,j)=>{el.classList.toggle('current',j===i);el.classList.toggle('past',j<i)});
      lastClaim=i;
    }
    if (p!==lastProgress) {
      copy.style.top=(Math.max(0,sceneH-p*span)*.5)+'px';
      lastProgress=p;
    }
    const steps=coarse.matches?12:24;
    const n=1+Math.round(Math.round(p*(steps-1))*148/(steps-1));
    wanted=n===1?'':'f'+String(n).padStart(3,'0')+'-'+(coarse.matches?640:1280)+'.webp';
    if (!wanted) {ctx.clearRect(0,0,canvas.width,canvas.height);drawn='';return}
    frame();
  }
  const schedule=()=>{if(active && !tick) tick=requestAnimationFrame(update)};
  function configure() {
    active=Boolean(ctx && !reduce.matches && !net?.saveData && !/^(slow-2g|2g|3g)$/.test(net?.effectiveType||'') && CSS.supports('height','1svh'));
    root.toggleAttribute('data-scrub',active);
    lastProgress=-1;
    if (!active) {
      wanted='';drawn='';cache.clear();
      ctx?.clearRect(0,0,canvas.width,canvas.height);
      copy.style.removeProperty('top');
    } else update();
  }
  reduce.addEventListener('change',configure);net?.addEventListener('change',configure);
  addEventListener('resize',()=>{lastProgress=-1;schedule()});
  addEventListener('scroll',schedule,{passive:true});
  configure();
}
