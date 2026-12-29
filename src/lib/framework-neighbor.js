// Trace a ray from the selected rectangle through the drawing. A direct hit
// wins in entry-distance order. For gaps, aim at the nearest forward corner
// or edge midpoint within a 45° cone, penalizing sideways travel.
export function neighbor(stages, active, dx, dy) {
  const source=stages.find(s=>s.id===active), len=Math.hypot(dx,dy);
  if(!source||!len)return null;
  const u=dx/len,v=dy/len;
  const {x,y,width,height}=source.box,ox=x+width/2,oy=y+height/2;
  let direct=null, hit=Infinity, near=null, score=Infinity;
  const slab=(lo,hi,d)=>Math.abs(d)<1e-9
    ? lo<=0&&hi>=0?[-Infinity,Infinity]:[Infinity,-Infinity]
    : [Math.min(lo/d,hi/d),Math.max(lo/d,hi/d)];
  for(const s of stages){
    if(s===source)continue;
    const a=s.box,left=a.x-ox,right=left+a.width,top=a.y-oy,bottom=top+a.height;
    const [ix,ex]=slab(left,right,u),[iy,ey]=slab(top,bottom,v),entry=Math.max(ix,iy,0);
    if(entry<=Math.min(ex,ey)&&entry<hit){hit=entry;direct=s.id}
    for(const px of [left,(left+right)/2,right])for(const py of [top,(top+bottom)/2,bottom]){
      const ahead=px*u+py*v,lateral=Math.abs(py*u-px*v);
      if(ahead<=0||lateral>ahead)continue;
      const cost=ahead+3*lateral;
      if(cost<score){score=cost;near=s.id}
    }
  }
  return direct??near;
}
