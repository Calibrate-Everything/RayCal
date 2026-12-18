// Project inputs. Keep canonical publication coordinates separate from the build's base override.
const ri = {name:'Robotics Institute, Carnegie Mellon University', url:'https://www.ri.cmu.edu/'};
const cmu = {name:'Carnegie Mellon University', url:'https://www.cmu.edu/'};
const starlife = {name:'Starlife Technologies, Inc.', url:'https://starlife.ai/'};

const arxiv = {id:'2612.16551', primaryClass:'cs.CV'};
const paperURL = 'https://arxiv.org/abs/' + arxiv.id;

export const project = {
  name: 'RayCal',
  site: 'https://calibrate-everything.github.io',
  base: '/RayCal/',
  description: 'Calibrate any camera from video without a camera prior. Recover its intrinsics as a dense ray map. Explore pinhole, fisheye, panoramic, and more results.',
  shareImage: {
    src: 'cover/raycal-share.jpg',
    alt: 'Calibrated viewing rays on a sphere surrounded by the corresponding camera views.',
  },
  // Verified public manuscript details. Set publication identifiers only after release.
  paper: {
    subtitle: 'Calibrating Generic Ray Models for Any Camera from Video in the Wild',
    year: 2026,
    citationKey: 'yu2026raycalcalibratinggenericray',
    arxiv, url:paperURL,
    authors: [
      {given:'Mukai', family:'Yu', display:'Mukai (Tom Notch) Yu', url:'https://tomnotch.com/', affiliation:ri, mark:'1,*'},
      {given:'Xiang', family:'Fei', url:'https://edgarfx.github.io/', affiliation:ri, mark:'1,*,†'},
      {given:'Anton', family:'Wietzke', url:'https://www.linkedin.com/in/anton-wietzke-82ab98185', affiliation:starlife, mark:'2'},
      {given:'Wenshan', family:'Wang', url:'http://www.wangwenshan.com/', affiliation:ri, mark:'1'},
      {given:'László A.', family:'Jeni', url:'https://www.laszlojeni.com/', affiliation:ri, mark:'1'},
      {given:'Sebastian', family:'Scherer', url:'https://theairlab.org/team/sebastian/', affiliation:ri, mark:'1'},
    ],
    method: 'RayCal estimates camera intrinsics from video without a calibration target or a camera prior specifying the lens model. It represents the intrinsics of any camera as a dense ray map with one viewing direction per pixel. Instead of fitting a prescribed projection, it optimizes a continuous ray map that can represent arbitrary smooth, invertible distortion.',
    constraints: 'The output describes ray directions, not a separate origin for each pixel. For non-central optics, this is a central approximation. The ray map is held fixed throughout the clip. RayCal jointly estimates the ray map, camera poses, and 3D landmarks using camera motion and sufficiently informative tracks of a static scene.',
  },
  intro: {
    // Desktop lockup typography; mobile uses the manuscript subtitle as one string.
    subtitleLines: ['Calibrating Generic Ray', 'Models for Any Camera', 'from Video in the Wild'],
    authorRowSizes: [3, 3],
    contributionNote: '* Equal contribution · † Project lead and corresponding author',
    affiliations: [
      {mark:'1', parts:[{name:'Robotics Institute',url:ri.url}, cmu]},
      {mark:'2', parts:[starlife]},
    ],
    logos: [
      {
        ...cmu, src:'organizations/cmu-seal.webp', preserveImageTone:true, sizes:'(min-width: 1400px) 42px, 36px',
        variants:[{src:'organizations/cmu-seal-48.webp',width:48},{src:'organizations/cmu-seal-96.webp',width:96},{src:'organizations/cmu-seal.webp',width:192}],
      },
      {name:'Robotics Institute', url:ri.url, src:'organizations/ri.svg'},
      {name:'AirLab', url:'https://theairlab.org/', src:'organizations/airlab.svg'},
      {
        name:'Computational Behavior (CUBE) Lab', url:'https://www.ri.cmu.edu/robotics-groups/computational-behavior-cube-lab/',
        src:'organizations/cube.png', sizes:'30px',
        variants:[{src:'organizations/cube-48.webp',width:48},{src:'organizations/cube-96.webp',width:96},{src:'organizations/cube.png',width:125}],
      },
      {...starlife, src:'organizations/starlife.png'},
    ],
    actions: [
      {label:'Paper', href:paperURL},
      {label:'Code', status:'Coming soon'},
      {label:'BibTeX', href:'#citation'},
    ],
  },
};
