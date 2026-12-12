import React,{useState} from 'react';
import MethodDeck from './MethodDeck.jsx';
import MethodTracks from './MethodTracks.jsx';
import {methodFigure2} from '../lib/method-figure2.js';
const base=import.meta.env.BASE_URL.replace(/\/?$/,'/');
const cards=methodFigure2.map(c=>({...c,ratio:c.width/c.height}));
export default function MethodCameraClips({stage}){
  const tracked=stage==='frontend';
  const [backdrop,setBackdrop]=useState(true);
  return <div className="method-clips">
    <MethodDeck cards={cards} kind={stage} label={tracked?'RoMa v2 tracks':'Input videos'} renderCard={(c,{front,visible,setFilm})=>{
      // Keep full lossless textures for the scientific viewer; these cards only need a display still.
      const poster=base+(tracked?c.tracksPoster:c.poster.replace('.webp','-preview.webp'));
      const media=front?<video ref={setFilm} controls={!tracked||backdrop} muted playsInline preload="none" width={c.width} height={c.height}
        data-film={base+c.video} data-poster={poster} aria-label={c.label+(tracked?' input video with RoMa v2 tracks':' input video')}/>:
        <img src={poster} alt="" loading="lazy" width={c.width} height={c.height}/>;
      if(!tracked)return media;
      // The input movie is the clock; the canvas draws the tracks of its current frame.
      return <div className="md-tracks" data-backdrop={backdrop?'video':'none'}>
        {media}<MethodTracks src={base+c.tracks} clip={c.clip} load={visible} background={backdrop}/>
      </div>;
    }}/>
    {tracked&&<>
      <button type="button" className="md-switch" role="switch" aria-checked={backdrop} onClick={()=>setBackdrop(x=>!x)}>
        <span className="md-switch-track" aria-hidden="true"><i/></span>Video background<span className="md-switch-state" aria-hidden="true">{backdrop?'On':'Off'}</span>
      </button>
      <small className="md-note">Real tracks from <span className="raycal-word">RayCal</span>’s RoMa v2 frontend on these frames. A dot marks a track’s pixel in the current frame; its tail traces up to 14 earlier frames. Color shows where the track was first seen, from cyan at the left to violet at the right.</small>
    </>}
  </div>;
}
