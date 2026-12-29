import {project} from './project.js';

// Highlight the exact tokens used to generate the plain-text citation.
function entry(label, type, key, values, classic) {
  const fields = Object.entries(values).filter(([,v]) => v != null && v !== '');
  const width = Math.max(...fields.map(([name]) => name.length));
  const tokens = [['type','@'+type], ['', '{'], ['key',key]];
  for (const [name,value] of fields) {
    const macro = name === 'month' && /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)$/.test(value);
    tokens.push(['', classic ? ',\n  ' : ',\n      '], ['field',classic ? name.toLowerCase() : name],
      ['',classic ? ' '.repeat(width-name.length)+' = ' : '=']);
    if (macro) tokens.push(['key',value]);
    else tokens.push(['brace','{'],['',String(value)],['brace','}']);
  }
  tokens.push(['','\n}']);
  const bibDisplay = tokens.map(([,text]) => text).join('');
  const bib = classic ? bibDisplay.normalize('NFD').replace(/(\p{L})\u0301/gu, "{\\'$1}").normalize('NFC') : bibDisplay;
  return {label, tokens, bibDisplay, bib};
}

// Derive search, citation, and header data from the same manuscript.
export function createPublication(project) {
  const {description} = project;
  const pageURL = new URL(project.base.replace(/\/?$/, '/'), project.site).href;
  const authors = project.paper.authors.map(a => {
    const name = [a.given, a.family].filter(Boolean).join(' ');
    return {...a, name, display:a.display || name};
  });
  const paper = {...project.paper, authors};
  const {year, citationKey, subtitle, method, constraints} = paper;
  const title = subtitle ? project.name + ': ' + subtitle : project.name;
  const searchTitle = title;
  const classic = paper.citationStyle === 'classic';
  const bibTitle = classic ? '{' + project.name + '}' + (subtitle ? ': ' + subtitle : '') : title;
  const url = paper.url || pageURL;
  const preprint = paper.arxiv ? {
    eprint: paper.arxiv.id,
    archivePrefix: 'arXiv',
    primaryClass: paper.arxiv.primaryClass,
  } : {};
  const common = {
    title: bibTitle,
    author: authors.map(a => classic ? [a.family, a.given].filter(Boolean).join(', ') : a.name).join(' and '),
  };
  // Keep the preprint immutable when a publisher releases separate metadata.
  const citations = [];
  if (paper.proceedings) {
    const {citationKey: key, booktitle, year, month, pages, doi, url, ...extra} = paper.proceedings;
    if (!key || !booktitle || !year || key === citationKey) throw Error('Provide a distinct proceedings key, booktitle and year');
    citations.push(entry('Proceedings', 'inproceedings', key, {
      ...common, booktitle, year, month, pages, doi, url, ...extra,
    }, classic));
  }
  if (paper.arxiv || !paper.proceedings) citations.push(entry(paper.arxiv ? 'arXiv' : 'BibTeX', 'misc', citationKey, {
    ...common, year, month:paper.month, doi:paper.doi,
    ...(classic ? {url, ...preprint} : {...preprint, url}),
  }, classic));
  const {bib, bibDisplay} = citations[0];
  const graph = {
    '@context':'https://schema.org','@graph':[
      {'@type':'WebPage','@id':pageURL,url:pageURL,name:searchTitle,description,inLanguage:'en',mainEntity:{'@id':pageURL+'#manuscript'}},
      {'@type':'ScholarlyArticle','@id':pageURL+'#manuscript',name:title,headline:title,inLanguage:'en',
        description:[method, constraints].filter(Boolean).join(' ') || description, mainEntityOfPage:{'@id':pageURL},
        author:authors.map(a => ({
          '@type':'Person',name:a.name,givenName:a.given,familyName:a.family,url:a.url,
          ...(a.affiliation && {affiliation:{'@type':'Organization',...a.affiliation}}),
        }))},
    ],
  };
  const shareImage = project.shareImage && {
    ...project.shareImage,
    url: new URL(project.shareImage.src, pageURL).href,
  };
  return {
    pageURL, title, searchTitle, description, paper, method, constraints, citations, bib, bibDisplay, graph, shareImage,
    intro: {...project.intro, title, subtitle, authors},
  };
}

// Current project outputs retained for discovery endpoints.
export const publication = createPublication(project);
export const {pageURL, title, searchTitle, description, paper, method, constraints, bib, bibDisplay, graph} = publication;
