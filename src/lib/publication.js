// Verified public manuscript details. Set publication identifiers only after release.
export const pageURL = 'https://calibrate-everything.github.io/RayCal/';
const ri = {name:'Robotics Institute, Carnegie Mellon University', url:'https://www.ri.cmu.edu/'};
const starlife = {name:'Starlife Technologies, Inc.', url:'https://starlife.ai/'};
export const paper = {
  subtitle:'Calibrating Generic Ray Models for Any Camera from Video in the Wild',
  year:2026,
  authors:[
    ['Mukai','Yu','https://tomnotch.com/',ri,'1,*','Mukai (Tom Notch) Yu'],
    ['Xiang','Fei','https://edgarfx.github.io/',ri,'1,*,†'],
    ['Anton','Wietzke','https://www.linkedin.com/in/anton-wietzke-82ab98185',starlife,'2'],
    ['Wenshan','Wang','http://www.wangwenshan.com/',ri,'1'],
    ['László A.','Jeni','https://www.laszlojeni.com/',ri,'1'],
    ['Sebastian','Scherer','https://theairlab.org/team/sebastian/',ri,'1'],
  ].map(([given,family,url,affiliation,mark,display])=>({given,family,name:given+' '+family,display:display||given+' '+family,url,affiliation,mark})),
};
export const title = 'RayCal: '+paper.subtitle;
export const searchTitle = title;
export const description = 'Calibrate any camera from video without a camera prior. Recover its intrinsics as a dense ray map. Explore pinhole, fisheye, panoramic, and more results.';
export const method = 'RayCal estimates camera intrinsics from video without a calibration target or a camera prior specifying the lens model. It represents the intrinsics of any camera as a dense ray map with one viewing direction per pixel. Instead of fitting a prescribed projection, it optimizes a continuous ray map that can represent arbitrary smooth, invertible distortion.';
export const constraints = 'The output describes ray directions, not a separate origin for each pixel. For non-central optics, this is a central approximation. The ray map is held fixed throughout the clip. RayCal jointly estimates the ray map, camera poses, and 3D landmarks using camera motion and sufficiently informative tracks of a static scene.';
export const bibDisplay = `@misc{yu2026raycal,
  title  = {{RayCal}: ${paper.subtitle}},
  author = {${paper.authors.map(a=>a.family+', '+a.given).join(' and ')}},
  year   = {${paper.year}},
  url    = {${pageURL}}
}`;
// Keep reader-facing names in Unicode; export classic BibTeX accent groups.
export const bib = bibDisplay.replace(/[áó]/g, c => "{\\'" + c.normalize('NFD')[0] + "}");
export const graph = {
  '@context':'https://schema.org','@graph':[
    {'@type':'WebPage','@id':pageURL,url:pageURL,name:searchTitle,description,inLanguage:'en',mainEntity:{'@id':pageURL+'#manuscript'}},
    {'@type':'ScholarlyArticle','@id':pageURL+'#manuscript',name:title,headline:title,inLanguage:'en',
      description:method+' '+constraints,mainEntityOfPage:{'@id':pageURL},
      author:paper.authors.map(a=>({'@type':'Person',name:a.name,givenName:a.given,familyName:a.family,url:a.url,affiliation:{'@type':'Organization',...a.affiliation}}))},
  ],
};
