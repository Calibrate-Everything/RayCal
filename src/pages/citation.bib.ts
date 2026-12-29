import {bib} from '../lib/publication.js';
export function GET() {
  return new Response(bib+'\n',{headers:{'Content-Type':'application/x-bibtex; charset=utf-8'}});
}
