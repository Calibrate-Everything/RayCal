import React from 'react';
import MethodDeck from './MethodDeck.jsx';
import {methodFigure2} from '../lib/method-figure2.js';
const base=import.meta.env.BASE_URL.replace(/\/?$/,'/');
const cards=methodFigure2.map(c=>({...c,ratio:c.width/c.height}));
export default function MethodCameraClips({stage}){
  const tracked=stage==='frontend';
  return <div className="method-clips">
    <MethodDeck cards={cards} kind={stage} label={tracked?'Optical-flow tracks':'Input videos'} renderCard={(c,{front,setFilm})=>{
      // Keep full lossless textures for the scientific viewer; these cards only need a display still.
      const poster=base+(tracked?c.tracksPoster:c.poster).replace('.webp','-preview.webp');
      return front?<video ref={setFilm} controls muted playsInline preload="none" width={c.width} height={c.height}
        data-film={base+(tracked?c.tracks:c.video)} data-poster={poster} aria-label={c.label+(tracked?' with optical-flow tracks':' input video')}/>:
        <img src={poster} alt="" loading="lazy" width={c.width} height={c.height}/>;
    }}/>
    {tracked&&<small className="md-note">White rings mark the current observations. Blue trails fade into the past.</small>}
  </div>;
}
