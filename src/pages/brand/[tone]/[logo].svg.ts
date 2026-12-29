// An external SVG can follow the OS rather than the document in mobile WebKit.
// Bake the two palettes from the same artwork; no separate, editable copies.
import {readFileSync} from 'node:fs';

export function getStaticPaths() {
  return ['light','dark'].flatMap(tone => ['raycal-pen','raycal-pen-flow'].map(logo => ({
    params: {tone, logo}, props: {tone, logo}
  })));
}

export function GET({props}: {props: {tone: string; logo: string}}) {
  const original = readFileSync('public/brand/' + props.logo + '.svg', 'utf8');
  const palettes = /:root\{([^{}]+)\}@media\(prefers-color-scheme:dark\)\{:root\{([^{}]+)\}\}/;
  if (!palettes.test(original)) throw new Error('Check brand palettes');
  const svg = original.replace(palettes, props.tone === 'dark' ? ':root{$2}' : ':root{$1}');
  return new Response(svg, {headers:{'Content-Type':'image/svg+xml'}});
}
