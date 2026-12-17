import {project} from './project.js';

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
  const bibTitle = '{' + project.name + '}' + (subtitle ? ': ' + subtitle : '');
  const fields = Object.entries({
    title: bibTitle,
    author: authors.map(a => [a.family, a.given].filter(Boolean).join(', ')).join(' and '),
    year,
    ...(paper.arxiv && {
      eprint: paper.arxiv.id,
      archivePrefix: 'arXiv',
      primaryClass: paper.arxiv.primaryClass,
    }),
    url: paper.url || pageURL,
  });
  const width = Math.max(...fields.map(([key]) => key.length));
  const rows = fields.map(([key, value]) => '  ' + key.padEnd(width) + ' = {' + value + '}');
  const bibDisplay = '@misc{' + citationKey + ',\n' + rows.join(',\n') + '\n}';
  // Keep reader-facing names in Unicode; export classic BibTeX acute accent groups.
  const bib = bibDisplay.normalize('NFD').replace(/(\p{L})\u0301/gu, "{\\'$1}").normalize('NFC');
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
    pageURL, title, searchTitle, description, paper, method, constraints, bib, bibDisplay, graph, shareImage,
    intro: {...project.intro, title, subtitle, authors},
  };
}

// Current project outputs retained for discovery endpoints.
export const publication = createPublication(project);
export const {pageURL, title, searchTitle, description, paper, method, constraints, bib, bibDisplay, graph} = publication;
