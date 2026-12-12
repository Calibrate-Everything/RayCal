import * as T from 'three';
import {particleBrushGLSL,particleBrushUniforms} from './particle-brush.js';
export function bodyDissolve(body,brushUniforms=particleBrushUniforms()){
 const amount={value:0},clock={value:0},group=new T.Group(),emitters=[];
 group.add(body);group.updateMatrixWorld(true);
 let seed=292782;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const touched=new Map(),v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3(),d=new T.Vector3(),e=new T.Vector3();
 let total=0;
 body.traverse(o=>{if(!o.isMesh)return;const g=o.geometry,pos=g.attributes.position,ii=g.index,n=ii?.count??pos.count;
 const convert=m=>{if(touched.has(m))return touched.get(m);
 const orig=m,mat=m.clone(),before=orig.onBeforeCompile.bind(orig);
 mat.onBeforeCompile=(s,r)=>{before(s,r);s.uniforms.atlasDissolve=amount;
 s.vertexShader='varying vec3 atlasLocation;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\natlasLocation=(modelMatrix*vec4(transformed,1.)).xyz;');
 s.fragmentShader='uniform float atlasDissolve;varying vec3 atlasLocation;\n'+s.fragmentShader.replace('#include <alphatest_fragment>',`#include <alphatest_fragment>
 if(atlasDissolve>0.){vec3 q=floor(atlasLocation*115.);float n=fract(sin(dot(q,vec3(12.9898,78.233,43.54)))*43758.5453);if(n < atlasDissolve*.94)discard;}`)};
 mat.customProgramCacheKey=()=>'ray-atlas-dissolve-3';touched.set(m,mat);return mat};
 o.material=Array.isArray(o.material)?o.material.map(convert):convert(o.material);
 // Area weighting after transforms, with a cap for heavy scans.
 const stride=3*Math.max(1,Math.ceil(n/150000));for(let j=0;j<n-2;j+=stride){
 const a=ii?ii.getX(j):j,b=ii?ii.getX(j+1):j+1,c=ii?ii.getX(j+2):j+2;
 v0.fromBufferAttribute(pos,a).applyMatrix4(o.matrixWorld);v1.fromBufferAttribute(pos,b).applyMatrix4(o.matrixWorld);v2.fromBufferAttribute(pos,c).applyMatrix4(o.matrixWorld);d.subVectors(v1,v0);e.subVectors(v2,v0);
 let area=d.cross(e).length()*(stride/3);if(area>1e-10){total+=area;emitters.push([total,o,a,b,c])}}});
 let pts=[],nrm=[],seeds=[];for(let i=0;total&&i<6500;i++){let w=rand()*total,lo=0,hi=emitters.length-1;while(lo<hi){let k=(lo+hi)>>1;if(emitters[k][0]<w)lo=k+1;else hi=k}
 let [,o,a,b,c]=emitters[lo],p=o.geometry.attributes.position;
 v0.fromBufferAttribute(p,a).applyMatrix4(o.matrixWorld);v1.fromBufferAttribute(p,b).applyMatrix4(o.matrixWorld);v2.fromBufferAttribute(p,c).applyMatrix4(o.matrixWorld);
 d.subVectors(v1,v0);e.subVectors(v2,v0);let u=rand(),v=rand();if(u+v>1){u=1-u;v=1-v}v0.addScaledVector(d,u).addScaledVector(e,v);pts.push(v0.x,v0.y,v0.z);d.cross(e).normalize();nrm.push(d.x,d.y,d.z);seeds.push(rand(),rand(),rand())}
 let g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setAttribute('emit',new T.Float32BufferAttribute(nrm,3));g.setAttribute('seed',new T.Float32BufferAttribute(seeds,3));
 let m=new T.ShaderMaterial({uniforms:{...brushUniforms,a:amount,t:clock,ambientCoverage:{value:.40},ratio:{value:Math.min(devicePixelRatio,1.65)}},transparent:true,depthWrite:false,vertexShader:`attribute vec3 emit,seed;uniform float a,t,ratio,ambientCoverage;varying float opacity,tone;
 ${particleBrushGLSL}
 void main(){float life=fract(seed.x+t*(.045+.015*seed.z));
 vec3 n=normalize(emit), tangent=normalize(cross(n,abs(n.y)<.8?vec3(0,1,0):vec3(1,0,0)));
 vec3 offset=n*(.028+.27*pow(life,1.65))+tangent*(.045*sin(seed.z*60.+t*.34));
 vec3 scatter=emit*(.06+.49*seed.y)+vec3(seed.x-.5,seed.z*.65,seed.y-.5)*.33;
 vec3 p=position+offset*(1.-a)+scatter*a;
 vec3 vpos=(modelViewMatrix*vec4(position,1.)).xyz;
 float rim=1.-smoothstep(.12,.62,abs(dot(normalize(normalMatrix*n),normalize(-vpos))));
 // Reveal more of the existing rim-weighted emitters; keep the point
 // budget, alpha per grain and dissolve appearance unchanged.
 float ambient=step(1.-ambientCoverage,seed.z)*rim*sin(life*3.14159)*(.25+.62*seed.y)*(1.-life*.5);
 opacity=mix(ambient,.35+.65*seed.y,a);tone=seed.x;
 gl_Position=projectionMatrix*atlasDeflectParticle(modelViewMatrix*vec4(p,1.),seed.y);gl_PointSize=ratio*(.85+1.6*seed.y+.4*a);}`,
 fragmentShader:`varying float opacity,tone;void main(){float f=1.-smoothstep(.25,.5,length(gl_PointCoord-.5));if(f<.02)discard;gl_FragColor=vec4(mix(vec3(.18,.22,.27),vec3(.78,.75,.68),tone),opacity*f);}`});
 let grains=new T.Points(g,m);grains.frustumCulled=false;grains.raycast=()=>{};group.add(grains);
 return {group,update(a,t){amount.value=a;clock.value=t;grains.visible=true}}}
