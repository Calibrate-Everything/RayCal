import React,{useMemo} from 'react';
import MethodDeck from './MethodDeck.jsx';
import MethodRayMap from './MethodRayMap.jsx';
const base=import.meta.env.BASE_URL.replace(/\/?$/,'/');
export default function MethodOutput({cameras=[]}){
  const cards=useMemo(()=>cameras.map(c=>({...c,ratio:1,scene:!c.field||!c.video?'No matched ray field is available for this input.':c.fieldKind==='reference'?'Video on reference rays · not an estimate':c.fieldKind==='estimated'?'Video on estimated rays':c.scene,still:!c.field||!c.video})),[cameras]);
  return <div className="method-output">
    <MethodDeck cards={cards} kind="output" label="Output ray maps" renderCard={(c,{front,setFilm,toggle})=>!front?null:c.still?
      <img src={base+c.poster} alt={c.label+' source frame'}/>:
      <MethodRayMap mode="final" clip={{src:base+c.video,poster:base+c.poster}} field={base+c.field} grid={c.grid}
        deckFilm={setFilm} deckToggle={toggle} fieldKind={c.fieldKind}/>}/>
  </div>;
}
