export function setupHero(root) {
  if (!root) return;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(max-width:760px)');
  const net = navigator.connection;
  const pin = root.querySelector('.opening-scene');
  const video=pin.querySelector('video');
  const copy=pin.querySelector('figcaption');
  const claims=[...pin.querySelectorAll('.opening-claims span')];
  let active=false, tick=0, lastClaim=-1, lastProgress=-1, target=0, position=0, animator=0, previous=0;
  function animate(now){
    animator=0;
    if(!active||!video.hasAttribute('src')||video.readyState<2)return;
    // Ease coarse mouse-wheel notches without slowing continuous touch input.
    const dt=Math.min(60,now-(previous||now-16));previous=now;
    position+=(target-position)*(1-Math.exp(-dt/48));
    if(Math.abs(target-position)<.18)position=target;
    const t=Math.round(position)/30;
    if(!video.seeking && Math.abs(video.currentTime-t)>1/90)video.currentTime=t;
    if(position!==target)wake();else previous=0;
  }
  function wake(){if(!animator)animator=requestAnimationFrame(animate);}
  video.addEventListener('loadeddata',wake);
  video.addEventListener('seeked',()=>{if(active){video.toggleAttribute('data-drawn',target>0);wake();}});
  // One small clip per viewport. Buffer it once: repeated HTTPS range seeks
  // while dragging can otherwise stall on high-latency connections.
  let request=null, objectURL=null, retryAt=0;
  async function loadClip(){
    if(request || objectURL || performance.now()<retryAt)return;
    const controller=new AbortController(); request=controller;
    try {
      const size=coarse.matches||net?.effectiveType==='3g'?512:960;
      const response=await fetch(root.dataset.media+'scroll-sphere-'+size+'.mp4',{signal:controller.signal});
      if(!response.ok)throw Error(response.statusText);
      const blob=await response.blob();
      if(!active || controller.signal.aborted)return;
      objectURL=URL.createObjectURL(blob);
      video.preload='auto';video.src=objectURL;video.load();
    } catch {retryAt=performance.now()+1500;}
    finally {if(request===controller)request=null;}
  }
  function update() {
    tick=0;
    if (!active) return;
    const sceneH=pin.offsetHeight, span=root.offsetHeight-sceneH;
    const offset=parseFloat(getComputedStyle(pin).top)-root.getBoundingClientRect().top;
    // An anchor/deep-page visit shouldn't cause a sequence download.
    if (offset > root.offsetHeight) {return}
    const p=Math.min(1,Math.max(0,offset/(span||1)));
    const i=Math.min(3,Math.floor(p*4.15));
    if (i!==lastClaim) {
      claims.forEach((el,j)=>{el.classList.toggle('current',j===i);el.classList.toggle('past',j<i)});
      lastClaim=i;
    }
    if (p!==lastProgress) {
      copy.style.top=(coarse.matches?sceneH*.5:Math.max(0,sceneH-p*span)*.5)+'px';
      lastProgress=p;
    }
    target=p*148;
    if(!target)video.removeAttribute('data-drawn');
    if(target && !video.hasAttribute('src'))void loadClip();
    if(target && video.currentTime>0 && !video.seeking)video.setAttribute('data-drawn','');
    wake();
  }
  const schedule=()=>{if(active && !tick) tick=requestAnimationFrame(update)};
  function configure() {
    active=Boolean(video && !reduce.matches && !net?.saveData && !/^(slow-2g|2g)$/.test(net?.effectiveType||'') && CSS.supports('height','1svh'));
    root.toggleAttribute('data-scrub',active);
    lastProgress=-1;
    if (!active) {
      target=position=previous=0;cancelAnimationFrame(animator);animator=0;video.removeAttribute('data-drawn');
      request?.abort();
      if(video.hasAttribute('src')){video.removeAttribute('src');video.load();}
      if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}
      copy.style.removeProperty('top');
    } else update();
  }
  // On phones the title comes up to the caption before pushing the pinned
  // scene away. Measure the caption, so font size and translation can't collide.
  function measureCaption(){
    root.style.setProperty('--hero-caption-h',copy.offsetHeight+'px');
    lastProgress=-1;schedule();
  }
  new ResizeObserver(measureCaption).observe(copy);measureCaption();
  reduce.addEventListener('change',configure);net?.addEventListener('change',configure);
  addEventListener('resize',()=>{lastProgress=-1;schedule()});
  addEventListener('scroll',schedule,{passive:true});
  configure();
}
