// Optical highlights only. Sample the exhibit, never the DOM or the page
// behind it: a glyph seen through a disc is tinted, not resampled or blurred.
export function apertureSpill(root, worlds) {
  const plane=document.createElement('canvas');
  plane.className='atlas-aperture-spill';
  plane.setAttribute('aria-hidden','true');
  const topLayer=typeof plane.showPopover==='function';
  if(topLayer)plane.popover='manual';
  document.body.append(plane);
  const ctx=plane.getContext('2d');
  const sampler=document.createElement('canvas');
  sampler.width=32;sampler.height=32;
  const sample=sampler.getContext('2d',{willReadFrequently:true});
  let sources=null,open=false,above='';
  const hide=()=>{
    if(!open)return;
    if(topLayer&&plane.matches(':popover-open'))plane.hidePopover();
    plane.style.display='none';open=false;sources=null;above='';
  };
  function refreshOrder(){
    if(!open||!topLayer)return;
    const order=worlds.map(w=>Number(w.r.domElement.matches(':popover-open'))).join('')+!!document.querySelector('dialog:modal');
    if(order!==above||!plane.matches(':popover-open')){
      if(plane.matches(':popover-open'))plane.hidePopover();
      plane.showPopover();above=order;
    }
  }
  function pickColors(w){
    sample.clearRect(0,0,32,32);sample.drawImage(w.r.domElement,0,0,32,32);
    const data=sample.getImageData(0,0,32,32).data, colors=[];
    for(let y=8;y<24;y++)for(let x=8;x<24;x++){
      const i=4*(32*y+x);
      if(data[i+3]>60)colors.push([data[i],data[i+1],data[i+2]]);
    }
    return colors;
  }
  function draw(blur){
    if(blur<.02||document.hidden){hide();return;}
    if(!open){
      sources=worlds.map(pickColors);open=true;plane.style.display='block';refreshOrder();
    }
    refreshOrder();
    // Broad, low-frequency discs need no full-DPR backing store.
    const W=innerWidth,H=innerHeight,s=.5;
    if(plane.width!==Math.ceil(W*s)||plane.height!==Math.ceil(H*s)){
      plane.width=Math.ceil(W*s);plane.height=Math.ceil(H*s);
    }
    ctx.setTransform(s,0,0,s,0,0);ctx.clearRect(0,0,W,H);
    const intro=root.querySelector('[data-atlas-intro]').getBoundingClientRect();
    worlds.forEach((w,j)=>{
      const palette=sources[j];if(!palette.length)return;
      const box=w.el.getBoundingClientRect(),cy=box.top+box.height*.48;
      const radius=Math.min(72,box.width*.23);
      for(let i=0;i<11;i++){
        const salt=(i*.618034+j*.381966)%1;
        const x=box.left+box.width*(.08+.84*salt);
        const reach=(.45+.64*((i*7+j*3)%11)/10)*(cy-intro.top);
        const y=cy-reach*blur;
        const r=radius*(.33+.67*((i*3+1)%11)/10)*blur+1;
        const color=palette[(i*53+j*17)%palette.length].join(',');
        const g=ctx.createRadialGradient(x,y,0,x,y,r);
        const alpha=.28*blur*blur;
        for(const [stop,weight] of [[0,.7],[.65,.84],[.84,1],[1,0]])
          g.addColorStop(stop,'rgba('+color+','+alpha*weight+')');
        ctx.fillStyle=g;ctx.fillRect(x-r,y-r,r*2,r*2);
      }
    });
  }
  return {draw,hide};
}
