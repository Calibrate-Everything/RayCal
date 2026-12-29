// Build-time join by the exact Figure 2 camera ID. Missing is not interchangeable.
import {existsSync,readFileSync} from 'node:fs';
import {methodFigure2} from './method-figure2.js';
const provenance='public/fig/method-figure2/field-provenance.json';
const fields=existsSync(provenance)?JSON.parse(readFileSync(provenance,'utf8')):{};
export const methodCameras=methodFigure2;
export const methodOutputs=methodFigure2.map(camera=>{
  const f=fields[camera.id];
  if(!f||!['estimated','reference'].includes(f.kind)||!f.field||!f.grid)return camera;
  return {...camera,field:f.field,grid:f.grid,fieldKind:f.kind};
});
