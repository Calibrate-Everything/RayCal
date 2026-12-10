// Used only by the isolated header test, never by the deployed Astro site.
export const project = {
  name: 'Tide Notes',
  site: 'https://example.org',
  base: '/research/tides',
  description: 'An example publication with a plain-text title.',
  paper: {
    subtitle: 'Recording Coastal Changes',
    year: 2025,
    citationKey: 'north2025tides',
    authors: [
      {given:'Éva', family:'North', display:'Éva North (editor)', url:'https://example.org/eva', mark:'1'},
      {given:'Sam', family:'West'},
    ],
  },
  intro: {
    affiliations: [{mark:'1', parts:[{name:'Coastal Lab'}]}],
    actions: [{label:'Paper', href:'https://example.org/article'}],
  },
};
