// Project inputs. Keep canonical publication coordinates separate from the build's base override.
const ri = {name:'Robotics Institute, Carnegie Mellon University', url:'https://www.ri.cmu.edu/'};
const cmu = {name:'Carnegie Mellon University', url:'https://www.cmu.edu/'};
const starlife = {name:'Starlife Technologies, Inc.', url:'https://starlife.ai/'};

const arxiv = {id:'2612.16551', primaryClass:'cs.CV'};
const paperURL = 'https://arxiv.org/abs/' + arxiv.id;

// Remix Icon, 24px viewBox. See public/licenses/README.txt.
const actionIcons = {
  paper: 'M5 4h10v4h4v12H5zM3.999 2A.995.995 0 0 0 3 2.992v18.016a1 1 0 0 0 .993.992h16.014A1 1 0 0 0 21 20.992V7l-5-5zm6.5 5.5c0 1.577-.455 3.437-1.224 5.153c-.772 1.723-1.814 3.197-2.9 4.066l1.18 1.613c2.927-1.952 6.168-3.29 9.304-2.842l.457-1.939C14.644 12.661 12.5 9.99 12.5 7.5zm.6 5.972c.268-.597.505-1.216.705-1.843a9.7 9.7 0 0 0 1.706 1.966c-.982.176-1.944.465-2.875.833q.248-.471.465-.956',
  code: 'M5.884 18.653c-.3-.2-.558-.455-.86-.816a51 51 0 0 1-.466-.579c-.463-.575-.755-.841-1.056-.95a1 1 0 1 1 .675-1.882c.752.27 1.261.735 1.947 1.588c-.094-.117.34.427.433.539c.19.227.33.365.44.438c.204.137.588.196 1.15.14c.024-.382.094-.753.202-1.095c-2.968-.726-4.648-2.64-4.648-6.396c0-1.24.37-2.356 1.058-3.292c-.218-.894-.185-1.975.302-3.192a1 1 0 0 1 .63-.582c.081-.024.127-.035.208-.047c.803-.124 1.937.17 3.415 1.096a11.7 11.7 0 0 1 2.687-.308c.912 0 1.819.104 2.684.308c1.477-.933 2.614-1.227 3.422-1.096q.128.02.218.05a1 1 0 0 1 .616.58c.487 1.216.52 2.296.302 3.19c.691.936 1.058 2.045 1.058 3.293c0 3.757-1.674 5.665-4.642 6.392c.125.415.19.878.19 1.38c0 .665-.002 1.299-.007 2.01c0 .19-.002.394-.005.706a1 1 0 0 1-.018 1.958c-1.14.227-1.984-.532-1.984-1.525l.002-.447l.005-.705c.005-.707.008-1.337.008-1.997c0-.697-.184-1.152-.426-1.361c-.661-.57-.326-1.654.541-1.751c2.966-.333 4.336-1.482 4.336-4.66c0-.955-.312-1.744-.913-2.404A1 1 0 0 1 17.2 6.19c.166-.414.236-.957.095-1.614l-.01.003c-.491.139-1.11.44-1.858.949a1 1 0 0 1-.833.135a9.6 9.6 0 0 0-2.592-.349c-.89 0-1.772.118-2.592.35a1 1 0 0 1-.829-.134c-.753-.507-1.374-.807-1.87-.947c-.143.653-.072 1.194.093 1.607a1 1 0 0 1-.189 1.045c-.597.655-.913 1.458-.913 2.404c0 3.172 1.371 4.328 4.322 4.66c.865.097 1.202 1.177.545 1.748c-.193.168-.43.732-.43 1.364v3.15c0 .985-.834 1.725-1.96 1.528a1 1 0 0 1-.04-1.962v-.99c-.91.061-1.661-.088-2.254-.485',
  bibtex: 'M4 18v-3.7a1.5 1.5 0 0 0-1.5-1.5H2v-1.6h.5A1.5 1.5 0 0 0 4 9.7V6a3 3 0 0 1 3-3h1v2H7a1 1 0 0 0-1 1v4.1A2 2 0 0 1 4.626 12A2 2 0 0 1 6 13.9V18a1 1 0 0 0 1 1h1v2H7a3 3 0 0 1-3-3m16-3.7V18a3 3 0 0 1-3 3h-1v-2h1a1 1 0 0 0 1-1v-4.1a2 2 0 0 1 1.374-1.9A2 2 0 0 1 18 10.1V6a1 1 0 0 0-1-1h-1V3h1a3 3 0 0 1 3 3v3.7a1.5 1.5 0 0 0 1.5 1.5h.5v1.6h-.5a1.5 1.5 0 0 0-1.5 1.5',
};

export const project = {
  name: 'RayCal',
  site: 'https://calibrate-everything.github.io',
  base: '/RayCal/',
  description: 'Calibrate any camera from video without a camera prior. Recover its intrinsics as a dense ray map. Explore pinhole, fisheye, panoramic, and more results.',
  shareImage: {
    src: 'cover/raycal-share.jpg',
    width: 1200, height: 630,
    alt: 'RayCal: a sphere of viewing rays, the paper title, and four highlights: Any Camera, Unknown Distortion, No Checkerboard, Unconstrained Motion.',
  },
  // Verified public manuscript details. Set publication identifiers only after release.
  paper: {
    subtitle: 'Calibrating Generic Ray Models for Any Camera from Video in the Wild',
    year: 2026, month: 'dec', doi: '10.48550/arXiv.' + arxiv.id,
    // Website citation style is intentional, not a verbatim arXiv scrape.
    // Keep the stable key and protect the case of the method in plain.bst.
    citationKey: 'yu2026raycal',
    citationStyle: 'classic',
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
      {label:'Paper', href:paperURL, iconPath:actionIcons.paper},
      {label:'Code', href:'https://github.com/Calibrate-Everything/RayCal', iconPath:actionIcons.code},
      {label:'BibTeX', href:'#citation', iconPath:actionIcons.bibtex},
    ],
  },
};
