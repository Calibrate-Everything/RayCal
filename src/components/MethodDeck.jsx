// The diagonally stacked cards and two-direction transition are adapted from
// USF InteractiveFramework/CardDeck @ fcf9c7a (public/licenses/USF.txt).
import React,{useCallback,useEffect,useRef,useState} from 'react';
import '../styles/method-deck.css';

const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export default function MethodDeck({cards,kind,label,renderCard,stillSeconds=6}){
  const root=useRef(null),job=useRef(0),raf=useRef(0),clock=useRef(0);
  const [index,setIndex]=useState(0),[anim,setAnim]=useState(''),[visible,setVisible]=useState(false);
  const [paused,setPaused]=useState(true),[film,setFilm]=useState(null),[failed,setFailed]=useState(false);
  const card=cards[index],n=cards.length;
  const publish=(i)=>{
    const id=cards[i].id;document.documentElement.dataset.methodCamera=id;
    document.dispatchEvent(new CustomEvent('raycal:method-camera',{detail:{id,index:i}}));
  };
  const progress=p=>root.current?.style.setProperty('--progress',String(Math.min(1,Math.max(0,p||0))));
  const cancel=()=>{clearTimeout(job.current);cancelAnimationFrame(raf.current);job.current=0;};
  const jump=useCallback((i)=>{
    clock.current=0;progress(0);setFailed(false);setIndex(i);
  },[]);
  useEffect(()=>{
    const sync=()=>{const i=cards.findIndex(c=>c.id===document.documentElement.dataset.methodCamera);if(i>=0)jump(i);};
    sync();document.addEventListener('raycal:method-camera',sync);
    const motion=matchMedia('(prefers-reduced-motion:reduce)'),pref=()=>setPaused(motion.matches);
    pref();motion.addEventListener('change',pref);
    let onscreen=false;
    const panel=root.current.closest('[data-detail]');
    const check=()=>setVisible(onscreen&&!document.hidden&&!panel?.hidden);
    const io=new IntersectionObserver(([e])=>{onscreen=e.isIntersecting;check();},{threshold:.1});io.observe(root.current);
    const mo=new MutationObserver(check);if(panel)mo.observe(panel,{attributes:true,attributeFilter:['hidden']});
    document.addEventListener('visibilitychange',check);
    return ()=>{cancel();io.disconnect();mo.disconnect();document.removeEventListener('visibilitychange',check);motion.removeEventListener('change',pref);document.removeEventListener('raycal:method-camera',sync);};
  },[cards,jump]);
  const navigate=(target,dir=1)=>{
    if(job.current||target===index||n<2)return;
    if(reduced()){publish(target);return;}
    if(dir<0){
      setAnim('fly');publish(target);job.current=-1;
      raf.current=requestAnimationFrame(()=>{raf.current=requestAnimationFrame(()=>{
        setAnim('');job.current=setTimeout(()=>{job.current=0;},400);
      });});
    }else{
      setAnim('out');job.current=setTimeout(()=>{publish(target);setAnim('');job.current=0;},250);
    }
  };
  const latest=useRef(null);latest.current={navigate,visible,paused,index};
  useEffect(()=>{
    if(!film)return;
    let gone=false;
    const update=()=>progress(film.currentTime/film.duration);
    const ended=()=>{
      const state=latest.current;
      if(!state.visible||state.paused)return;
      // Keep the inspected surface mounted in fullscreen. Play restarts it.
      if(document.fullscreenElement||document.querySelector('.sphere-expanded'))setPaused(true);
      else state.navigate((state.index+1)%n);
    };
    const played=()=>{if(visible&&!film.paused)setPaused(false);};
    const stopped=()=>{if(visible&&!document.hidden&&!film.error&&!film.ended&&film.readyState>=2&&film.paused)setPaused(true);};
    film.addEventListener('play',played);film.addEventListener('pause',stopped);
    const error=()=>setFailed(true);
    film.addEventListener('timeupdate',update);film.addEventListener('ended',ended);film.addEventListener('error',error);
    // preload="none" does not defer posters: keep hidden chapters off the network.
    if(visible&&film.dataset.poster&&!film.hasAttribute('poster'))film.poster=film.dataset.poster;
    if(visible&&!film.hasAttribute('src'))film.src=film.dataset.film;
    if(visible&&!paused){if(film.ended)film.currentTime=0;film.play().catch(e=>{if(!gone&&e.name==='NotAllowedError')setPaused(true);});}
    else film.pause();
    return ()=>{gone=true;film.removeEventListener('play',played);film.removeEventListener('pause',stopped);film.removeEventListener('timeupdate',update);film.removeEventListener('ended',ended);film.removeEventListener('error',error);film.pause();};
  },[film,visible,paused,n]);
  // For stills advance on elapsed visible, unpaused time; never run a guessed
  // timer beside a real video or advance while waiting for a video to load.
  useEffect(()=>{
    if(!visible||paused||(!card?.still&&!failed))return;
    let start=performance.now(),frame;
    function tick(now){
      clock.current+=now-start;start=now;const p=clock.current/(stillSeconds*1000);progress(p);
      if(p>=1){latest.current.navigate((index+1)%n);return;}frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(frame);
  },[index,visible,paused,card,failed,stillSeconds,n]);
  const toggle=useCallback(()=>setPaused(x=>!x),[]);
  if(!card)return null;
  return <section ref={root} className={'method-deck deck-'+kind} data-media-deck={kind} data-method-output={kind==='output'?card.id:undefined}
      aria-label={label} aria-roledescription="carousel" style={{'--ratio':card.ratio||1}}>
    <div className="md-stack">
      {cards.map((c,i)=>{
        const depth=(i-index+n)%n,front=!depth;
        if(depth>=3)return null;
        return <div className={'md-sheet'+(front&&anim?' md-'+anim:'')} key={c.id} data-sheet={c.id}
            data-front={front} style={{'--depth':depth,'--sheet-ratio':c.ratio||1}} aria-hidden={!front} inert={!front}>
          <div className="md-face">{renderCard(c,{front,visible,paused,toggle,setFilm})}</div>
        </div>;
      })}
    </div>
    <div className="md-footer">
      {kind==='output'&&<div className="md-view-controls" data-sphere-tools-host/>}
      <div className="md-label"><strong>{card.label}</strong><small>{card.scene}</small></div>
      <div className="md-nav" role="group" aria-label={'Browse '+label}>
        <button type="button" className="md-toggle" onClick={toggle} aria-label={paused?'Resume automatic playback':'Pause automatic playback'} title={paused?'Resume':'Pause'}>
          <svg viewBox="0 0 24 24" aria-hidden="true">{paused?<path d="m8 5 11 7-11 7z"/>:<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>}</svg>
        </button>
        <button type="button" aria-label={'Previous '+(kind==='output'?'output ':'')+'camera'} onClick={()=>navigate((index+n-1)%n,-1)}>‹</button>
        {cards.map((c,i)=><button type="button" key={c.id} className="md-dot" aria-current={i===index?'true':undefined}
            aria-label={'Show '+c.label} onClick={()=>navigate(i,i<index?-1:1)}><i/></button>)}
        <button type="button" aria-label={'Next '+(kind==='output'?'output ':'')+'camera'} onClick={()=>navigate((index+1)%n)}>›</button>
      </div>
      {failed&&<small role="status">Video unavailable.</small>}
    </div>
  </section>;
}
