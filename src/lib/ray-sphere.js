// Compatibility adapter for the original standalone figure; no separate renderer.
import {mountSphereViewer} from './sphere-viewer.js';
export function mount(root){
  const q=s=>root.querySelector(s),base=root.dataset.assets,film=q('video'),stage=q('[data-stage]');
  const play=q('[data-play]'),reset=q('[data-reset]'),time=q('[data-time]'),choose=q('[data-case]'),preview=q('[data-preview]');
  const ac=new AbortController();let viewer;
  function select(){
    const id=choose.value;
    viewer?.dispose();film.preload='auto';film.src=base+id+'.mp4';film.poster=base+id+'.jpg';
    preview.hidden=false;preview.src=base+id+'-surface.jpg';q('[data-sequence]').textContent=id==='archviz'?'ArchVizTinyHouseNight / P001':'Room 1 / P000';
    viewer=mountSphereViewer(stage,{format:'video',film,poster:film.poster,onReady(){preview.hidden=true;play.disabled=reset.disabled=time.disabled=false;},onError(msg){q('[data-status]').textContent=msg;}});
    viewer.load(base+id+'.i16');
  }
  choose.onchange=select;reset.onclick=()=>viewer.reset();play.onclick=()=>stage.querySelector('[aria-label="Play video"],[aria-label="Pause video"]')?.click();
  time.oninput=()=>film.currentTime=+time.value;
  for(const ev of ['play','pause','timeupdate'])film.addEventListener(ev,()=>{play.textContent=film.paused?'Play video':'Pause video';time.value=film.currentTime;q('[data-clock]').textContent=film.currentTime.toFixed(1)+' / 12 s';},{signal:ac.signal});
  window.addEventListener('pagehide',()=>viewer?.dispose(),{signal:ac.signal});window.addEventListener('pageshow',e=>{if(e.persisted)select();},{signal:ac.signal});select();
  return ()=>{ac.abort();viewer.dispose();};
}
