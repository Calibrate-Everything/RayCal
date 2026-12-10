import {setBaselineText} from './baseline-papers.js';
import {setBrandText} from './brand.js';
// Load only the selected collection; keep exactly one case mounted.
const svgLoads = new WeakMap();
const ns = 'http://www.w3.org/2000/svg';
const keys = ['stack','sphere','base','ours','support'];
const make = (tag, text) => Object.assign(document.createElement(tag), text == null ? {} : {textContent:text});
const deg = a => a?.every(Number.isFinite) ? a.map(x => x.toFixed(2)+'°').join(' / ') : 'Not recorded';

function archiveCrop(row, index, base, domain) {
  const {g,i,widths} = row;
  const start = i - i%4, top = g.rows[start].y;
  const x = widths.slice(0,index).reduce((a,w,j)=>a+w+4+([3,5,7].includes(j)?12:0),0);
  const el = tag => {
    const node=document.createElementNS(ns,tag);
    if(tag==='image')svgLoads.set(node,new Promise(done=>{
      node.addEventListener('load',()=>done(true),{once:true});
      node.addEventListener('error',()=>done(false),{once:true});
    }));
    return node;
  };
  const attrs = (node,v) => { for (const [k,s] of Object.entries(v)) node.setAttribute(k,s); return node; };
  const svg = attrs(el('svg'),{'data-image-surface':'',viewBox:[x,row.y-top,widths[index],g.ph].join(' '),'aria-label':row.sequence+' · '+(['frame 1','frame 2','frame 3','frame 4','GT sphere','GT ray map','baseline error','RayCal error','support'][index]),role:'img'});
  // A nested viewport clips away neighbouring panels even when letterboxed.
  const inner=attrs(el('svg'),{x,y:row.y-top,width:widths[index],height:g.ph,viewBox:[x,row.y-top,widths[index],g.ph].join(' '),overflow:'hidden'});
  const pic = attrs(el('image'),{href:base+'explorer/strips/'+g.id+'-'+Math.floor(i/4)+'.jpg',width:g.width,height:(g.rows[start+4]?.y??g.height)-top,preserveAspectRatio:'none'});
  if(domain && domain!=='opaque'){
    const id='ex-domain-'+index,mask=attrs(el('mask'),{id,maskUnits:'userSpaceOnUse',x,y:row.y-top,width:widths[index],height:g.ph,style:'mask-type:alpha'});
    mask.append(attrs(el('image'),{href:base+'explorer/domains/'+domain,x,y:row.y-top,width:widths[index],height:g.ph,preserveAspectRatio:'none'}));inner.append(mask);pic.setAttribute('mask','url(#'+id+')');
  }
  inner.append(pic);svg.append(inner);return svg;
}

export async function setupExplorer(root) {
  if(root.dataset.initialized)return;
  root.dataset.initialized='1';
  const base=root.dataset.base, field=k=>root.querySelector('[data-ex="'+k+'"]');
  const json=async path=>{const res=await fetch(base+path);if(!res.ok)throw Error(path);return res.json();};
  const scope=field('scope'), group=field('group'), query=field('query'), sort=field('sort'), jump=field('jump');
  let featured, spheres, videos, extras={}, domains={}, archive, archivePromise, active=[], pos=0, cleanup=()=>{};
  const empty=field('empty');
  try {
    [featured,spheres,videos]=await Promise.all(['explorer/featured.json','explorer/spheres/index.json','explorer/videos/index.json'].map(json));
  } catch {empty.hidden=false;empty.textContent='The result index could not be loaded. Reload the page to retry.';return;}
  const wipe=field('wipe'), split=field('split');
  split.disabled=false;
  const updateSplit=()=>{
    wipe.style.setProperty('--split',split.value+'%');
    split.setAttribute('aria-valuetext',split.value+'% baseline; '+(100-split.value)+'% RayCal');
  };
  split.addEventListener('input',updateSplit);
  updateSplit();
  // Provenance (not a UI panel): featured.json holds each case's mean/P90
  // and its lowest-mean scored baseline. sphere manifests record the GT source
  // (the exact scorer GT rays and support, sampled on the pixel grid);
  // videos/index.json records original source, crop, timing and file hash.
  // Archive crops use only the same run's verified per-panel domains.
  const matched=new Map();
  for(const f of featured)if(!matched.has(f.case))matched.set(f.case,f);

  function readArchive(){
    return archivePromise??=Promise.all([json('media/results/meta.json'),json('explorer/measurements.json'),root.dataset.domains==='yes'?json('explorer/domains/index.json'):{},root.dataset.archiveMedia==='yes'?json('explorer/archive-media.json'):{},json('explorer/videos/archive.json').catch(()=>null)]).then(([gs,masks,manifest,media,films])=>{
      extras=media;
      // Full-benchmark input clips live with the real-time clips on a separate media host; the
      // local frame stack stays the poster and the fallback if that host is unreachable.
      if(films)for(const [c,[fps,n,quick]] of Object.entries(films.cases))videos[c]??={case:c,kind:'full-frame',remote:true,
        src:films.base+c+'.mp4',realtime:{src:films.base+c+'-rt.mp4',fps,frames:n,seconds:Math.round(10*n/fps)/10},frames:quick,fps:films.fps};
      domains=manifest.groups??{};
      return archive=gs.flatMap(g=>g.rows.map((r,i)=>{
        const m=masks[r.case]??[],f=matched.get(r.case);
        // Only attach publication maps if both error records are the same run.
        const same=f && JSON.stringify([f.best,f.ours])===JSON.stringify([r.best,r.ours]);
        return {...r,g,i,sequence:r.label,title:g.title,group:g.title,size:m.slice(0,2),pixels:m.length===4?m.slice(2):null,path:same?f.path:null,key:f?.key};
      }));
    }).catch(e=>{archivePromise=null;throw e;});
  }
  let generation=0, ready=false;
  function release(){
    generation++;cleanup();cleanup=()=>{};
    for(const v of root.querySelectorAll('video')){v.pause();v.removeAttribute('src');v.load();}
  }
  // Advance on clip end; use a reading interval for stills. Never swap the scene
  // while someone is inspecting its fullscreen view, legend, or filters.
  const reduced=matchMedia('(prefers-reduced-motion:reduce)');
  let auto=!reduced.matches, inView=false, tick=0, sleeping=false, film=null, stopped=false;
  let viewingImage=!!document.querySelector('#image-lightbox[open]');
  const autoButton=field('auto'), clock=field('clock');
  let elapsed=0, since=null, frame=0, clockValue=-1;
  function progress(f){
    const value=Math.max(0,Math.min(1000,Math.round(f*1000)));
    if(value!==clockValue){clock.style.setProperty('--elapsed',String(value/1000));clockValue=value;}
  }
  function freezeClock(){
    if(since!==null)elapsed+=performance.now()-since;
    since=null;cancelAnimationFrame(frame);
  }
  let playBlocked=false, heldPointer=null;
  // Input clips play the quick look by default; "Real time" swaps in every frame at the sequence's own rate.
  // A real-time clip that fails to load (e.g. the media host is unreachable) turns the option off for the visit.
  const speed=field('speed');
  // Media-host order for remote clips: huggingface.co is unreachable from mainland China, where the
  // hf-mirror.com mirror of the same public repository serves instead (elsewhere it redirects back).
  const mirrorFirst=/^Asia\/(Shanghai|Chongqing|Chungking|Harbin|Urumqi|Kashgar)$/.test(Intl.DateTimeFormat().resolvedOptions().timeZone||'');
  const sources=p=>{
    if(!/^https?:/.test(p))return [base+p];
    const mirror=p.replace(/^https:\/\/huggingface\.co\//,'https://hf-mirror.com/');
    return mirror===p?[p]:mirrorFirst?[mirror,p]:[p,mirror];
  };
  let realtime=false, realtimeBroken=false;
  function showSpeed(clip){
    const rt=clip?.realtime, on=!!rt&&!realtimeBroken;
    speed.hidden=!on;if(!on)return;
    speed.setAttribute('aria-pressed',String(realtime));
    const quick=clip.frames/clip.fps, factor=Math.max(1,Math.round(rt.seconds/quick));
    speed.textContent=realtime?'Real time · '+(+rt.fps.toFixed(1))+' Hz':'Quick look · '+factor+'×';
    speed.title=realtime?'Playing every frame at the recorded rate ('+rt.seconds+' s). Switch to the quick look.':'Playing '+factor+'× faster than recorded. Switch to real time ('+rt.seconds+' s, every frame).';
  }
  function paintClock(){
    if(film&&!playBlocked){progress(film.duration>0 && Number.isFinite(film.duration)?film.currentTime/film.duration:0);}
    else progress((elapsed+(since===null?0:performance.now()-since))/8000);
    frame=requestAnimationFrame(paintClock);
  }
  function schedule(){
    clearTimeout(tick);freezeClock();clock.hidden=active.length<2;const enabled=auto&&active.length>1;
    const label=auto?'Pause automatic browsing':'Start automatic browsing';
    autoButton.setAttribute('aria-label',label);autoButton.title=label;autoButton.textContent=auto?'Ⅱ':'▶';
    if(film)film.loop=!enabled;
    if(!ready||!enabled||sleeping||viewingImage||!inView||document.hidden)return;
    if(!film||playBlocked)since=performance.now();
    paintClock();
    if(film && !playBlocked && !film.ended)return;
    const advance=()=>{
      // Focus survives a completed select, slider drag or orbit, sometimes
      // indefinitely. Only an ongoing interaction should defer a due advance.
      if(heldPointer!==null||document.fullscreenElement||document.querySelector('.sphere-expanded')||
         root.querySelector('details[open]')||root.querySelector('.ex-filters input[type=search]:focus')||
         (CSS.supports('selector(select:open)')&&root.querySelector('select:open'))){
        tick=setTimeout(advance,250);
      } else step(1);
    };
    tick=setTimeout(advance,film&&!playBlocked?250:Math.max(0,8000-elapsed));
  }
  root.addEventListener('pointerdown',e=>{heldPointer=e.pointerId;},{capture:true});
  const released=e=>{if(heldPointer===e.pointerId)heldPointer=null;};
  for(const name of ['pointerup','pointercancel'])window.addEventListener(name,released,true);
  window.addEventListener('blur',()=>{heldPointer=null;});
  function syncFilm(){
    const video=film;
    if(!video)return;
    if(ready&&!document.hidden&&inView&&!sleeping&&!viewingImage&&(!reduced.matches||auto)&&!stopped){
      if(!video.ended)video.play().catch(err=>{
        // A decoded frame is already visible. Browsers which forbid autoplay
        // may still browse it as a still; the native play control stays usable.
        if(video===film && err.name==='NotAllowedError' && !playBlocked){playBlocked=true;schedule();}
      });
    } else video.pause();
  }
  const io=new IntersectionObserver(([entry])=>{inView=entry.isIntersecting;schedule();syncFilm();});
  io.observe(field('panels'));
  document.addEventListener('visibilitychange',()=>{schedule();syncFilm();});
  document.addEventListener('raycal:lightboxchange',()=>{
    viewingImage=!!document.querySelector('#image-lightbox[open]');
    schedule();syncFilm();
  });
  reduced.addEventListener('change',()=>{auto=!reduced.matches;schedule();syncFilm();});
  autoButton.onclick=()=>{auto=!auto;schedule();if(auto){stopped=false;syncFilm();}};
  function step(d){if(active.length){pos=(pos+d+active.length)%active.length;draw();}}
  function draw(){
    const r=active[pos];jump.selectedIndex=pos;
    field('prev').disabled=field('next').disabled=active.length<2;
    field('count').textContent=(r?pos+1:0)+' / '+active.length;
    empty.hidden=!!r;empty.textContent='No matching sequences. Try another set or search term.';
    field('panels').hidden=!r;
    field('name').textContent=r?.title??'';field('seq').textContent=r?.sequence??'';
    playBlocked=false;ready=false;freezeClock();elapsed=0;progress(0);film=null;release();stopped=false;schedule();speed.hidden=true;
    if(!r){root.querySelectorAll('.ex-visual,.ex-layer').forEach(v=>v.replaceChildren());return;}
    const epoch=generation, pending=[];
    function visualReady(node){
      if(node instanceof HTMLImageElement)return node.decode();
      return Promise.all([...node.querySelectorAll('image')].map(image=>svgLoads.get(image))).then(results=>{
        if(results.includes(false))throw Error('Archive crop unavailable');
      });
    }
    function waitVisual(node,host){
      return visualReady(node).catch(()=>{
        if(epoch===generation)host.replaceChildren(make('span','Image unavailable'));
      });
    }
    const clip=videos[r.case], sphere=spheres[r.key]??extras[r.case]?.sphere, masks=domains[r.g?.id]?.[r.case]??{};
    const valid=r.pixels?.[1], captions=[
      [r.size.join(' × ')+' px',clip?(clip.kind==='full-frame'?'Full-frame input clip':'Cropped input excerpt'):(r.path||extras[r.case]?.stack?'Source frame stack':'Archived source frames')],
      [valid?valid.toLocaleString('en-US')+' valid pixels':'GT viewing directions',sphere?sphere.precision:'Archived projection'],
      [deg(r.best?.slice(1)),'Mean / P90'],
      [deg(r.ours),'Mean / P90'],
      [valid?(100*r.pixels[0]/valid).toFixed(2)+'%':'Not recorded',valid?'Valid pixels with support ≥ 1':'No verified same-run support count']
    ];
    for(const [i,k] of keys.entries()){
      const p=root.querySelector('[data-panel="'+k+'"]'), isError=k==='base'||k==='ours';
      const v=isError?wipe.querySelector('[data-layer="'+k+'"]'):p.querySelector('.ex-visual');
      const label=isError?(k==='ours'?'RayCal':r.best?.[0]??'Baseline')+' angular error':p.querySelector('h4').textContent;
      let visual;
      if(r.path){
        visual=make('img');visual.src=base+r.path+k+'.webp';visual.alt=label+' for '+r.sequence;visual.decoding='async';
      } else if(!r.widths){visual=make('span','Not available');}
      else if(k==='stack'&&(extras[r.case]?.stack||matched.get(r.case)?.path)){visual=make('img');visual.src=base+(extras[r.case]?.stack??matched.get(r.case).path+'stack.webp');visual.alt='Source frame stack for '+r.sequence;}
      else if(k==='stack'){visual=make('span','Source frames unavailable');}
      else visual=archiveCrop(r,{sphere:4,base:6,ours:7,support:8}[k],base,masks[k]);
      let node=visual;
      if(isError){
        // The archive can come from a different run of this case. Use its own
        // method-specific crop/mask only; never borrow a featured result.
        const link=p.querySelector('.ex-map-link');
        if(r.path){link.href=visual.src;link.setAttribute('aria-label','Open full-size '+label);}
        else{link.removeAttribute('href');link.removeAttribute('aria-label');}
      } else if(k==='stack'&&clip?.case===r.case){
        const video=make('video');film=video;
        let useRt=realtime&&!!clip.realtime&&!realtimeBroken;
        let useWebm=!useRt&&!!clip.webm && !!video.canPlayType('video/webm; codecs="vp9"');
        if(visual instanceof HTMLImageElement)video.poster=visual.src;
        // Remote clips try each media host in turn (see sources); a host that has not delivered a
        // frame after 8 s counts as failed. resumeAt keeps the position across a speed switch.
        let hosts=[], slow=0, resumeAt=null;
        const attempt=()=>{
          clearTimeout(slow);const src=hosts.shift();video.src=src;
          if(resumeAt!==null)video.addEventListener('loadedmetadata',()=>{if(film===video&&video.duration>0)video.currentTime=resumeAt*video.duration;},{once:true});
          if(/^https?:/.test(src)&&!src.startsWith(location.origin))slow=setTimeout(()=>{if(film===video&&video.readyState<2)video.dispatchEvent(new Event('error'));},8000);
        };
        const load=path=>{hosts=sources(path);attempt();};
        load(useRt?clip.realtime.src:useWebm?clip.webm:clip.src);showSpeed(clip);
        video.addEventListener('loadeddata',()=>clearTimeout(slow));
        speed.onclick=()=>{
          if(film!==video||!clip.realtime||realtimeBroken)return;
          resumeAt=video.duration>0?video.currentTime/video.duration:0;
          realtime=!realtime;useRt=realtime;useWebm=false;showSpeed(clip);
          load(useRt?clip.realtime.src:clip.src);if(ready)syncFilm();
        };
        video.controls=false;video.playsInline=true;video.muted=video.defaultMuted=true;video.loop=true;video.preload='auto';video.setAttribute('aria-label','Input clip for '+r.sequence);
        video.addEventListener('ended',()=>{if(film===video)schedule();});
        video.addEventListener('pause',()=>{if(film===video&&!video.ended&&inView&&!document.hidden&&!sleeping&&!viewingImage)stopped=true;});
        video.addEventListener('play',()=>{if(film===video){stopped=false;if(playBlocked){playBlocked=false;elapsed=0;schedule();}}});
        let finish;
        pending.push(new Promise(ok=>{finish=ok;}));
        video.addEventListener('loadeddata',finish,{once:true});
        video.addEventListener('error',()=>{
          if(film!==video)return;
          if(hosts.length){attempt();if(ready)syncFilm();return;}
          if(useRt){useRt=false;realtime=false;realtimeBroken=true;showSpeed(clip);load(clip.src);if(ready)syncFilm();return;}
          if(useWebm){useWebm=false;load(clip.src);if(ready)syncFilm();return;}
          clearTimeout(slow);speed.hidden=true;
          const wasReady=ready;
          ready=false;film=null;schedule();v.replaceChildren(visual);
          waitVisual(visual,v).then(()=>{finish();if(wasReady&&epoch===generation){ready=true;schedule();}});
        });
        node=video;
      }
      else if(k==='sphere'&&sphere?.case===r.case){
        const epoch=generation,stage=make('div');node=stage;stage.className='ex-sphere';stage.append(visual);
        let finish;pending.push(new Promise(ok=>{finish=ok;}));
        const fallback=()=>{if(generation===epoch){v.replaceChildren(visual);cleanup();cleanup=()=>{};waitVisual(visual,v).then(finish);}};
        import('./sphere-viewer.js').then(({mountSphereViewer})=>{
          if(generation!==epoch||!stage.isConnected)return;
          const viewer=mountSphereViewer(stage,{onReady(){visual.remove();finish();},onError:fallback});
          cleanup=()=>viewer.dispose();viewer.load(base+'explorer/spheres/'+sphere.file);
        }).catch(fallback);
      }
      else if(!isError&&visual instanceof SVGSVGElement)visual.dataset.lightboxPreview='';
      if(node!==film&&!node.classList.contains('ex-sphere'))pending.push(waitVisual(visual,v));
      v.replaceChildren(node);p.querySelector(isError?'strong':'figcaption strong').textContent=captions[i][0];
      const note = p.querySelector(isError?'small':'figcaption small');
      if(k==='base') setBaselineText(p.querySelector('[data-best-paper]'),r.best?.[0]??'Unscored');
      setBrandText(note,captions[i][1]);
    }
    Promise.all(pending).then(()=>requestAnimationFrame(()=>{
      if(epoch!==generation)return;
      ready=true;if(film)film.controls=true;schedule();syncFilm();
    }));
  }
  function filter(){
    const term=query.value.trim().toLowerCase();
    active=(scope.value==='full'?archive:featured)?.filter(r=>(!group.value||r.group===group.value)&&[r.title,r.sequence,r.case,r.group].join(' ').toLowerCase().includes(term))??[];
    const val=r=>({low:r.ours?.[0],high:r.ours?.[0],baseline:r.best?.[1],gain:r.best?.[1]/r.ours?.[0]})[sort.value];
    if(sort.value==='name')active.sort((a,b)=>a.sequence.localeCompare(b.sequence));
    else if(sort.value!=='original')active.sort((a,b)=>{const x=val(a),y=val(b);return !Number.isFinite(x)?Number.isFinite(y)?1:0:!Number.isFinite(y)?-1:(sort.value==='low'?x-y:y-x);});
    jump.replaceChildren(...active.map((r,i)=>new Option(r.title+' — '+r.sequence,String(i))));pos=0;draw();
  }
  async function selectScope(){
    if(scope.value==='full'&&!archive){
      empty.hidden=false;empty.textContent='Loading the benchmark…';
      try{await readArchive();}catch{if(scope.value==='full'){scope.value='featured';await selectScope();empty.hidden=false;empty.textContent='Unable to load the full benchmark. Featured examples are still available.';}return;}
      if(scope.value!=='full')return;
    }
    const groups=new Map();for(const r of (scope.value==='full'?archive:featured))groups.set(r.group,1+(groups.get(r.group)??0));
    group.replaceChildren(new Option('All sets',''),...Array.from(groups,([g,n])=>new Option(g+' ('+n+')',g)));filter();
  }
  scope.onchange=selectScope;group.onchange=sort.onchange=filter;query.oninput=filter;
  jump.onchange=()=>{pos=jump.selectedIndex;draw();};field('prev').onclick=()=>step(-1);field('next').onclick=()=>step(1);
  window.addEventListener('pagehide',()=>{sleeping=true;film=null;freezeClock();clearTimeout(tick);io.disconnect();release();});
  window.addEventListener('pageshow',e=>{if(e.persisted){sleeping=false;io.observe(field('panels'));draw();}});
  await selectScope();
}
