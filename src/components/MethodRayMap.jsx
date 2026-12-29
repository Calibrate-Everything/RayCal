import React,{useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import bank from '../../public/sphere/method/provenance.json';
import '../styles/method-ray-map.css';

const base=import.meta.env.BASE_URL.replace(/\/?$/,'/');
const first=bank.seeds.find(s=>s.file==='equidistant-75.i16');
const families=[['equidistant','Equidistant'],['rectilinear','Rectilinear'],['cylindrical','ERP']];

export default function MethodRayMap({mode='initial',clip,field,grid,fieldKind='estimated',deckFilm,deckToggle}){
  const initial=mode==='initial';
  const [seed,setSeed]=useState(first),[active,setActive]=useState(false),[error,setError]=useState(''),[story,setStory]=useState(null);
  const stage=useRef(null),film=useRef(null),viewer=useRef(null);
  const videoRef=useCallback(el=>{film.current=el;deckFilm?.(el);},[deckFilm]);
  const url=initial?base+'sphere/method/'+seed.file:field;
  const shape=initial?seed.grid:grid;
  const latest=useRef({});latest.current={url,shape};
  useEffect(()=>{
    const host=stage.current.closest('[data-detail="initial"]');
    if(initial&&host)setStory(host.querySelector('[data-method-seed-controls]')??host.querySelector('.rf-story'));
    const io=new IntersectionObserver(([e])=>{if(e.isIntersecting){setActive(true);io.disconnect();}});
    io.observe(stage.current);return ()=>io.disconnect();
  },[initial]);
  useEffect(()=>{
    if(!active||(!initial&&(!url||!clip?.src)))return;
    let disposed=false;
    import('../lib/sphere-viewer.js').then(({mountSphereViewer})=>{
      if(disposed)return;
      const v=mountSphereViewer(stage.current,{format:initial?'directions':'video',film:film.current,poster:clip?.poster,externalToggle:deckToggle,
        toolsHost:deckFilm?stage.current.closest('[data-media-deck]')?.querySelector('[data-sphere-tools-host]'):null,
        onReady:()=>setError(''),onError:setError});
      viewer.current=v;v.load(latest.current.url,latest.current.shape);
    }).catch(()=>{if(!disposed)setError('Interactive 3D is unavailable in this browser.');});
    return ()=>{disposed=true;viewer.current?.dispose();viewer.current=null;};
  },[active,initial,clip?.src,clip?.poster,deckToggle]);
  useEffect(()=>{viewer.current?.load(url,shape);},[url,shape]);
  const bankUI=<div className="mrm-bank" aria-label="Initialization candidates">
    {families.map(([family,label])=><div className="mrm-row rc-switches" key={family} role="group" aria-label={label}>
      <span>{label}</span><div className="mrm-angles">{bank.seeds.filter(s=>s.projection===family).map(s=><button className="rc-switch" type="button" key={s.file} aria-pressed={s.file===seed.file}
        aria-label={label+', '+s.halfAngleDeg+' degree '+(family==='cylindrical'?'vertical':'horizontal')+' half-angle'} onClick={()=>setSeed(s)}>{s.halfAngleDeg+'°'}</button>)}</div>
    </div>)}
  </div>;
  return <figure className="mrm" data-method-ray={mode}>
    {initial&&(story?createPortal(bankUI,story):bankUI)}
    <div ref={stage} className="mrm-stage" role="region" aria-label={initial?'Initial ray directions':(fieldKind==='reference'?'Video on reference camera directions':'Video on recovered ray directions')}>
      {error&&<div className="mrm-error" role="status">{error} {clip&&<a href={clip.src}>Open source video</a>}</div>}
    </div>
    {!initial&&clip&&<video ref={videoRef} src={!deckFilm&&active?clip.src:undefined} data-film={clip.src} poster={active&&!deckFilm?clip.poster:undefined} preload={deckFilm?'none':active?'auto':'none'} playsInline muted loop={!deckFilm} hidden/>}
    {!deckFilm&&<figcaption className="mrm-foot">{initial?(seed.projection==='cylindrical'?'360° longitude · '+seed.halfAngleDeg+'° vertical half-angle':seed.halfAngleDeg+'° horizontal half-angle'):(fieldKind==='reference'?'Reference camera ray map':'Recovered ray map')}
      <small>{initial?'RGB encodes forward, left and up. Drag to orbit.':(fieldKind==='reference'?'Source-video pixels on reference rays, not a recovered estimate.':'Source-video pixels on estimated viewing rays. Drag to orbit.')}</small></figcaption>}
  </figure>;
}
