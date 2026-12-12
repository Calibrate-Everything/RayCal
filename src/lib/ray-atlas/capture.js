import * as T from 'three';
import {particleBrushGLSL,particleBrushUniforms} from './particle-brush.js';
// OpenGL cubemap faces: the panorama is fixed in WORLD space. Only the calibrated
// lens pose enters the capture equation: I(u,v) = L_world(R * r_local(u,v)).
export async function worldMap(base){
 const tex=await new T.CubeTextureLoader().loadAsync(['px','nx','py','ny','pz','nz'].map(f=>base+'ray-atlas/venice/'+f+'.jpg'));
 tex.colorSpace=T.SRGBColorSpace;return tex;
}
function rand(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}}
function edt1(f,d,n,v,z){
 let k=0;v[0]=0;z[0]=-Infinity;z[1]=Infinity;
 for(let q=1;q<n;q++){let s;do{let p=v[k];s=((f[q]+q*q)-(f[p]+p*p))/(2*(q-p));if(s<=z[k])k--;else break}while(k>=0);v[++k]=q;z[k]=s;z[k+1]=Infinity}
 k=0;for(let q=0;q<n;q++){while(z[k+1]<q)k++;d[q]=(q-v[k])**2+f[v[k]]}
}
// Build a sensor-domain mask and ray lookup from the actual UV triangles. Do
// not treat the square image border as the boundary of an annular sensor.
function sensorStencil(g,aspect){
 const w=256,h=Math.round(w/aspect),gx=w+2,gy=h+2,rad=new Float32Array(gx*gy),rays=new Float32Array(gx*gy*3);
 const uv=g.attributes.uv,pos=g.attributes.position,idx=g.index?.array,n=idx?.length??uv.count;
 for(let t=0;t<n;t+=3){let a=idx?idx[t]:t,b=idx?idx[t+1]:t+1,c=idx?idx[t+2]:t+2;
 let x0=uv.getX(a)*w+.5,y0=uv.getY(a)*h+.5,x1=uv.getX(b)*w+.5,y1=uv.getY(b)*h+.5,x2=uv.getX(c)*w+.5,y2=uv.getY(c)*h+.5;
 let den=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);if(Math.abs(den)<1e-8)continue;
 for(let y=Math.max(1,Math.ceil(Math.min(y0,y1,y2)));y<=Math.min(h,Math.max(y0,y1,y2));y++)
 for(let x=Math.max(1,Math.ceil(Math.min(x0,x1,x2)));x<=Math.min(w,Math.max(x0,x1,x2));x++){let q=((x-x0)*(y2-y0)-(x2-x0)*(y-y0))/den,s=((x1-x0)*(y-y0)-(x-x0)*(y1-y0))/den;if(q<-.0001||s<-.0001||q+s>1.0001)continue;
 let j=x+y*gx;rad[j]=1e6;for(let m=0;m<3;m++)rays[3*j+m]=pos.array[3*a+m]*(1-q-s)+pos.array[3*b+m]*q+pos.array[3*c+m]*s;}}
 const N=Math.max(gx,gy),f=new Float32Array(N),d=new Float32Array(N),v=new Int32Array(N),z=new Float32Array(N+1);
 for(let y=0;y<gy;y++){f.set(rad.subarray(gx*y,gx*(y+1)));edt1(f,d,gx,v,z);rad.set(d.subarray(0,gx),gx*y)}
 for(let x=0;x<gx;x++){for(let y=0;y<gy;y++)f[y]=rad[y*gx+x];edt1(f,d,gy,v,z);for(let y=0;y<gy;y++)rad[y*gx+x]=Math.sqrt(d[y])}
 let bytes=new Uint8Array(w*h),p=[],dirs=[],attr=[],rnd=rand(1447);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let j=x+1+(y+1)*gx,r=rad[j];bytes[x+y*w]=Math.min(255,r*6);
 if(r<1||r>23||rnd()>.72*Math.exp(-r*.085))continue;let nx=rad[j-1]-rad[j+1],ny=rad[j-gx]-rad[j+gx],len=Math.hypot(nx,ny)||1;nx/=len;ny/=len;
 let tail=.013+.14*Math.pow(rnd(),2.4),sw=(rnd()-.5)*(.022+tail*.42);
 p.push((x+rnd())/w-.5,(y+rnd())/h-.5,0);dirs.push(...rays.subarray(3*j,3*j+3));attr.push((nx*tail-ny*sw)/aspect,ny*tail+nx*sw,rnd(),rnd());}
 const tex=new T.DataTexture(bytes,w,h,T.RedFormat);tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
 return {tex,p,dirs,attr};
}
export function sensor(field,cube,brushUniforms=particleBrushUniforms()){
 const g=field.mesh.geometry,aspect=field.w/field.h;
 const st=sensorStencil(g,aspect),u={sky:{value:cube},pose:{value:new T.Matrix3()},edge:{value:st.tex},time:{value:0},dis:{value:0},sel:{value:new T.Vector2(-9,-9)},pin:{value:0},aspect:{value:aspect},dpr:{value:Math.min(devicePixelRatio,1.6)}};
 const group=new T.Group(),geo=new T.BufferGeometry();geo.setIndex(g.index);
 let uv=g.attributes.uv,p=new Float32Array(uv.count*3);for(let i=0;i<uv.count;i++){p[i*3]=uv.getX(i)-.5;p[i*3+1]=uv.getY(i)-.5}
 geo.setAttribute('position',new T.BufferAttribute(p,3));geo.setAttribute('ray',g.attributes.position);geo.setAttribute('uv',uv);
 let surf=new T.Mesh(geo,new T.ShaderMaterial({uniforms:u,side:T.DoubleSide,transparent:true,depthWrite:false,
 vertexShader:`attribute vec3 ray;varying vec2 v;varying vec3 D;void main(){v=uv;D=ray;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
 fragmentShader:`uniform samplerCube sky;uniform sampler2D edge;uniform mat3 pose;uniform vec2 sel;uniform float pin,aspect,dis;varying vec2 v;varying vec3 D;
 float hash(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
 void main(){float dist=texture2D(edge,v).r*42.5;
 vec2 cell=floor(v*vec2(420.,420./aspect));
 float noise=hash(cell), fleck=hash(floor(cell/5.));
 float depth=dist+(fleck-.5)*2.6;
 float density=smoothstep(-1.5,18.+14.*dis,depth);
 // Opacity and coverage both decay. No solid bright rim at the support edge.
 float probability=mix(.07,1.,pow(density,.70))*(1.-.74*dis);
 float alpha=smoothstep(noise-.079,noise+.079,probability*1.16-.08)*(1.-(1.-density)*.82);
 if(alpha<.01)discard;
 vec3 c=textureCube(sky,normalize(pose*D)).rgb;float r=length((v-sel)*vec2(aspect,1.));
 c=mix(c,vec3(.025),pin*(1.-smoothstep(.002,.005,abs(r-.022))));c=mix(c,vec3(1.),pin*(1.-smoothstep(.001,.003,abs(r-.022))));
 gl_FragColor=vec4(c,alpha);
 #include <colorspace_fragment>
 }`}));
 group.add(surf);
 let grains=new T.BufferGeometry();grains.setAttribute('position',new T.Float32BufferAttribute(st.p,3));grains.setAttribute('ray',new T.Float32BufferAttribute(st.dirs,3));grains.setAttribute('scatter',new T.Float32BufferAttribute(st.attr,4));
 const edgePoints=new T.Points(grains,new T.ShaderMaterial({uniforms:{...u,...brushUniforms},depthWrite:false,transparent:true,
 vertexShader:`attribute vec4 scatter;attribute vec3 ray;uniform float time,dis,dpr;varying vec3 D;varying float a;
 ${particleBrushGLSL}
 void main(){float life=fract(scatter.z+.07*time);vec2 ofs=scatter.xy*(.2+life)*(1.+dis*2.8);vec3 p=position+vec3(ofs,0.002);D=ray;a=(.16+.68*scatter.w)*sin(3.14159*life)*(1.-life*.65);gl_Position=projectionMatrix*atlasDeflectParticle(modelViewMatrix*vec4(p,1.),scatter.z);gl_PointSize=dpr*(1.+2.8*scatter.w)*(1.-.35*life);}`,
 fragmentShader:`uniform mat3 pose;uniform samplerCube sky;varying vec3 D;varying float a;void main(){float f=1.-smoothstep(.32,.5,length(gl_PointCoord-.5));if(f<.02)discard;gl_FragColor=vec4(textureCube(sky,normalize(pose*D)).rgb,a*f);
 #include <colorspace_fragment>
 }` }));
 edgePoints.frustumCulled=false;edgePoints.raycast=()=>{};group.add(edgePoints);
 const span=2.18;group.scale.set(span,span/aspect,1);
 return {group,u,surf};
}
