// RoMa v2 chained tracks drawn over (or instead of) a Figure 2 input clip.
// Style follows the supplementary video: CoTracker-style tails over the last
// 14 frames that grow in opacity and width toward the present, a coloured dot
// with a white core at the current pixel, colour from the first observation.
import React,{useEffect,useRef} from 'react';

const TAIL=14,MISSING=-32768,SCALE=16;
const STOPS=[[80,225,255],[70,150,255],[150,110,255]];
const cache=new Map();
function load(url){
  if(!cache.has(url))cache.set(url,fetch(url).then(r=>{if(!r.ok)throw new Error(r.status);return r.arrayBuffer();})
    .then(b=>new Int16Array(b)).catch(e=>{cache.delete(url);throw e;}));
  return cache.get(url);
}
function palette(u){
  const x=Math.min(1,Math.max(0,u))*(STOPS.length-1),j=Math.min(STOPS.length-2,Math.floor(x)),f=x-j;
  return STOPS[j].map((v,i)=>Math.round(v*(1-f)+STOPS[j+1][i]*f));
}
// [tracks, frames, 2] int16 at 1/16 px -> Float32 coordinates (NaN when unobserved) and colours.
function decode(raw,{width,height,frames}){
  const n=raw.length/(frames*2),xy=new Float32Array(raw.length),colors=[];
  for(let i=0;i<raw.length;i++)xy[i]=raw[i]===MISSING?NaN:raw[i]/SCALE;
  for(let r=0;r<n;r++){
    let k=0;while(k<frames&&Number.isNaN(xy[(r*frames+k)*2]))k++;
    const x=xy[(r*frames+k)*2],y=xy[(r*frames+k)*2+1];
    colors.push(palette((x/width+.35*y/height)/1.35));
  }
  return {n,xy,colors};
}
const darkTheme=()=>{const t=document.documentElement.dataset.theme;
  return t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);};

export default function MethodTracks({src,clip,load:wanted,background}){
  const canvas=useRef(null),data=useRef(null),draw=useRef(()=>{});
  const bg=useRef(background);bg.current=background;
  useEffect(()=>{
    const el=canvas.current,ctx=el.getContext('2d');
    const video=()=>el.parentElement?.querySelector('video');
    const frameAt=t=>Math.min(clip.frames-1,Math.max(0,Math.floor(t*clip.fps+1e-3)));
    let shown=-1,size='',theme='';
    draw.current=(force,mediaTime)=>{
      const v=video(),d=data.current;
      // Until the movie has a frame the poster (source frame 1) is on screen.
      const k=v&&v.readyState>=2?frameAt(mediaTime??v.currentTime):clip.posterFrame;
      const w=Math.round(el.clientWidth*devicePixelRatio),h=Math.round(el.clientHeight*devicePixelRatio);
      const look=(bg.current?'video':darkTheme()?'dark':'light');
      if(!d||!w||!h||(!force&&k===shown&&size===w+'x'+h&&theme===look))return;
      shown=k;size=w+'x'+h;theme=look;
      if(el.width!==w||el.height!==h){el.width=w;el.height=h;}
      ctx.clearRect(0,0,w,h);
      const sx=w/clip.width,sy=h/clip.height,unit=devicePixelRatio*Math.min(1.25,Math.max(.7,el.clientWidth/380));
      // On a light page the cyan end of the ramp needs more ink to stay visible.
      const ink=look==='light'?.72:1,{n,xy,colors}=d,F=clip.frames,half=clip.width/2,lo=Math.max(0,k-TAIL);
      ctx.lineCap='round';
      for(let r=0;r<n;r++){
        const at=(r*F+k)*2;if(Number.isNaN(xy[at]))continue;
        const [cr,cg,cb]=colors[r].map(v=>Math.round(v*ink));
        for(let m=lo;m<k;m++){
          const a=(r*F+m)*2,b=a+2;
          if(Number.isNaN(xy[a])||Number.isNaN(xy[b])||Math.abs(xy[b]-xy[a])>half)continue; // gap or 360° seam
          const f=(m+1-lo)/Math.max(1,k-lo);
          ctx.strokeStyle=`rgba(${cr},${cg},${cb},${(225/255)*f**1.3})`;ctx.lineWidth=Math.max(1,2.4*f)*unit;
          ctx.beginPath();ctx.moveTo((xy[a]+.5)*sx,(xy[a+1]+.5)*sy);ctx.lineTo((xy[b]+.5)*sx,(xy[b+1]+.5)*sy);ctx.stroke();
        }
        const x=(xy[at]+.5)*sx,y=(xy[at+1]+.5)*sy;
        ctx.fillStyle=`rgb(${cr},${cg},${cb})`;ctx.beginPath();ctx.arc(x,y,2.9*unit,0,7);ctx.fill();
        ctx.fillStyle='rgba(255,255,255,.92)';ctx.beginPath();ctx.arc(x,y,1.2*unit,0,7);ctx.fill();
      }
    };
    const redraw=()=>draw.current(true);
    const ro=new ResizeObserver(()=>draw.current(false));ro.observe(el);
    document.addEventListener('usf-theme-change',redraw);
    const scheme=matchMedia('(prefers-color-scheme: dark)');scheme.addEventListener('change',redraw);
    // Follow the presented frame: requestVideoFrameCallback where available,
    // otherwise animation frames while playing plus seek/time events.
    let v=null,vfc=0,raf=0,gone=false;
    const tick=(_,meta)=>{if(gone||!v)return;draw.current(false,meta?.mediaTime);vfc=v.requestVideoFrameCallback(tick);};
    const loop=()=>{draw.current(false);if(v&&!v.paused)raf=requestAnimationFrame(loop);};
    const events=['loadeddata','seeked','timeupdate','emptied','play','pause'];
    const sync=e=>{
      const frames='requestVideoFrameCallback' in v;
      // While playing, presented-frame callbacks are exact; timeupdate can run ahead.
      if(!(frames&&e?.type==='timeupdate'&&!v.paused))draw.current(false);
      if(e?.type==='play'&&!frames){cancelAnimationFrame(raf);raf=requestAnimationFrame(loop);}
    };
    const attach=()=>{
      const next=video();if(next===v)return;
      detach();v=next;if(!v)return;
      events.forEach(t=>v.addEventListener(t,sync));
      if('requestVideoFrameCallback' in v)vfc=v.requestVideoFrameCallback(tick);
      sync();
    };
    const detach=()=>{if(!v)return;events.forEach(t=>v.removeEventListener(t,sync));
      if(vfc&&'cancelVideoFrameCallback' in v)v.cancelVideoFrameCallback(vfc);cancelAnimationFrame(raf);vfc=raf=0;v=null;};
    const mo=new MutationObserver(attach);mo.observe(el.parentElement,{childList:true});attach();
    return ()=>{gone=true;detach();mo.disconnect();ro.disconnect();
      document.removeEventListener('usf-theme-change',redraw);scheme.removeEventListener('change',redraw);};
  },[clip]);
  useEffect(()=>{
    if(!wanted||data.current)return;
    let live=true;
    load(src).then(raw=>{if(!live)return;data.current=decode(raw,clip);draw.current(true);}).catch(()=>{});
    return ()=>{live=false;};
  },[src,wanted,clip]);
  useEffect(()=>{draw.current(true);},[background]);
  return <canvas ref={canvas} className="md-track-canvas" aria-hidden="true"/>;
}
