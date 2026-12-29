// Directional envelope: each model-local bin stores the outermost sampled
// surface radius and its albedo. Positions of the dust are in world space;
// only the lookup direction is transformed into the moving model's frame.
import * as T from 'three';
const W=64,H=32,N=W*H;
const uv=new T.Vector2(), color=new T.Color(), texels=new WeakMap();
export function surfaceColor(mesh,face,a,b,c,u,v){
 const g=mesh.geometry,mat=Array.isArray(mesh.material)?mesh.material[g.groups.find(x=>face>=x.start&&face<x.start+x.count)?.materialIndex??0]:mesh.material;
 color.copy(mat.color??new T.Color(.5,.5,.5));
 const vertices=g.attributes.color;
 if(mat.vertexColors&&vertices)for(const [key,fn] of [['r','getX'],['g','getY'],['b','getZ']])color[key]*=(1-u-v)*vertices[fn](a)+u*vertices[fn](b)+v*vertices[fn](c);
 const map=mat.map,coords=g.attributes.uv;
 if(map?.image&&coords){
   if(!texels.has(map)){const cv=document.createElement('canvas');cv.width=cv.height=64;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(map.image,0,0,64,64);texels.set(map,ctx.getImageData(0,0,64,64).data);}
   uv.set((1-u-v)*coords.getX(a)+u*coords.getX(b)+v*coords.getX(c),(1-u-v)*coords.getY(a)+u*coords.getY(b)+v*coords.getY(c));map.transformUv(uv);
   const i=4*(Math.min(63,Math.max(0,Math.floor(uv.y*64)))*64+Math.min(63,Math.max(0,Math.floor(uv.x*64))));
   const raw=texels.get(map);color.multiply(new T.Color().setRGB(raw[i]/255,raw[i+1]/255,raw[i+2]/255,map.colorSpace));
 }
 return color.clone().convertLinearToSRGB();
}
function index(x,y,z){const i=Math.floor((Math.atan2(z,x)/(2*Math.PI)+.5)*W)%W,j=Math.min(H-1,Math.max(0,Math.floor((y*.5+.5)*H)));return j*W+i;}
export function makeEnvelope(){
 const r=new Float32Array(N),rgb=new Float32Array(N*3);
 return {add(p,c){const l=p.length();if(!l)return;const k=index(p.x/l,p.y/l,p.z/l);if(l>r[k]){r[k]=l;c.toArray(rgb,k*3)}},
 bake(){// Fill sparse bins before smoothing the envelope and albedo.
 for(let pass=0;pass<W;pass++){const old=r.slice();let missing=0;
 for(let k=0;k<N;k++){if(old[k])continue;missing++;const i=k%W,j=k-i;
 for(const n of [j+(i+1)%W,j+(i+W-1)%W,k-W,k+W])if(old[n]>0){r[k]=old[n];rgb.copyWithin(k*3,n*3,n*3+3);break;}}
 if(!missing)break;}
 const data=new Uint8Array(N*4);const scale=Math.max(...r)||1;
 for(let k=0;k<N;k++){data[k*4]=Math.round(255*r[k]/scale);for(let ch=0;ch<3;ch++)data[k*4+ch+1]=Math.round(255*Math.min(1,rgb[k*3+ch]));}
 const tex=new T.DataTexture(data,W,H);tex.wrapS=T.RepeatWrapping;tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;return {tex,scale};}};
}
