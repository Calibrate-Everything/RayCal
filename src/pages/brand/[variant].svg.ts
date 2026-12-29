// The opening always sits on a dark film, regardless of the host browser's
// support for inherited color-scheme in external SVG images.
import {readFileSync} from 'node:fs';
export function getStaticPaths() {
  return ['raycal-pen','raycal-pen-flow'].map(source=>({
    params:{variant:source+'-on-film'},props:{source}
  }));
}
export function GET({props}:{props:{source:string}}) {
  const svg=readFileSync('public/brand/'+props.source+'.svg','utf8');
  if (!svg.includes('--ink:#17191E')) throw new Error('Check brand ink tokens');
  return new Response(svg.replace('--ink:#17191E','--ink:#F4F4F1'),{
    headers:{'Content-Type':'image/svg+xml'}
  });
}
