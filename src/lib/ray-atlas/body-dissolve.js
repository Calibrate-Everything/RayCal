import {makeEnvelope,surfaceColor} from './world-dust.js';
import * as T from 'three';
import {particleBrushGLSL,particleBrushUniforms} from './particle-brush.js';
export function bodyDissolve(body,brushUniforms=particleBrushUniforms()){
 const amount={value:0},clock={value:0},group=new T.Group(),emitters=[];
 group.add(body);group.updateMatrixWorld(true);
 let seed=292782;const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const v0=new T.Vector3(),v1=new T.Vector3(),v2=new T.Vector3(),d=new T.Vector3(),e=new T.Vector3();
 let total=0;
 body.traverse(o=>{if(!o.isMesh)return;const g=o.geometry,pos=g.attributes.position,ii=g.index,n=ii?.count??pos.count;
 // Area weighting after transforms, with a cap for heavy scans.
 const stride=3*Math.max(1,Math.ceil(n/150000));for(let j=0;j<n-2;j+=stride){
 const a=ii?ii.getX(j):j,b=ii?ii.getX(j+1):j+1,c=ii?ii.getX(j+2):j+2;
 v0.fromBufferAttribute(pos,a).applyMatrix4(o.matrixWorld);v1.fromBufferAttribute(pos,b).applyMatrix4(o.matrixWorld);v2.fromBufferAttribute(pos,c).applyMatrix4(o.matrixWorld);d.subVectors(v1,v0);e.subVectors(v2,v0);
 let area=d.cross(e).length()*(stride/3);if(area>1e-10){total+=area;emitters.push([total,o,a,b,c,j])}}});
 const envelope=makeEnvelope();let pts=[],seeds=[];for(let i=0;total&&i<6500;i++){let w=rand()*total,lo=0,hi=emitters.length-1;while(lo<hi){let k=(lo+hi)>>1;if(emitters[k][0]<w)lo=k+1;else hi=k}
 let [,o,a,b,c,face]=emitters[lo],p=o.geometry.attributes.position;
 v0.fromBufferAttribute(p,a).applyMatrix4(o.matrixWorld);v1.fromBufferAttribute(p,b).applyMatrix4(o.matrixWorld);v2.fromBufferAttribute(p,c).applyMatrix4(o.matrixWorld);
 d.subVectors(v1,v0);e.subVectors(v2,v0);let u=rand(),v=rand();if(u+v>1){u=1-u;v=1-v}v0.addScaledVector(d,u).addScaledVector(e,v);envelope.add(v0,surfaceColor(o,face,a,b,c,u,v));
 if(i<3600){const y=rand()*2-1,phi=rand()*Math.PI*2,h=Math.sqrt(1-y*y);pts.push(h*Math.cos(phi),y,h*Math.sin(phi));seeds.push(rand(),rand(),rand())}}
 // Keep the same seeded model envelope and first grains; trim density only.
 pts.length=seeds.length=Math.min(pts.length,3400*3);
 const {tex,scale}=envelope.bake(),inverse=new T.Matrix3(),trail=new T.Matrix3(),lag=new T.Quaternion(),matrix=new T.Matrix4();
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pts,3));g.setAttribute('seed',new T.Float32BufferAttribute(seeds,3));
 const m=new T.ShaderMaterial({uniforms:{...brushUniforms,a:amount,t:clock,shell:{value:tex},extent:{value:scale},inv:{value:inverse},lagInv:{value:trail},ratio:{value:Math.min(devicePixelRatio,1.65)}},transparent:true,depthWrite:false,vertexShader:`attribute vec3 seed;uniform sampler2D shell;uniform mat3 inv,lagInv;uniform float a,t,extent,ratio;
 varying float opacity;varying vec3 tint;
 ${particleBrushGLSL}
 vec4 surface(vec3 n){return texture2D(shell,vec2(atan(n.z,n.x)/6.2831853+.5,n.y*.5+.5));}
 void main(){
 vec3 axis=normalize(position+.014*sin(t*.28+seed*32.));
 vec4 local=surface(inv*axis);
 float now=local.r*extent,previous=surface(lagInv*axis).r*extent;
 // Fixed world-space rest radius; sweep outward immediately and ease
 // back through a trailing envelope after the leading surface moves away.
 float rest=extent*(.24+.84*seed.y),clearance=.045+.34*seed.x;
 float dist=max(rest,max(now,mix(now,previous,.64)))+clearance;
 vec3 p=axis*(now+.85*(dist-now+a*.28*seed.z));
 vec4 mv=modelViewMatrix*vec4(p,1.);
 float rim=1.-smoothstep(.18,.83,abs(dot(normalize(normalMatrix*axis),normalize(-mv.xyz))));
 float nearby=1.-smoothstep(.21,.69,dist-now);
 opacity=(.23+.55*seed.z)*nearby*(.09+.91*rim);
 tint=mix(local.gba,vec3(.67,.69,.72),.17+.10*seed.x);
 gl_Position=projectionMatrix*atlasDeflectParticle(mv,seed.z);gl_PointSize=atlasRasterScale*ratio*(1.75+1.65*seed.y);}`,
 fragmentShader:`varying float opacity;varying vec3 tint;void main(){float f=1.-smoothstep(.22,.5,length(gl_PointCoord-.5));if(f<.02)discard;gl_FragColor=vec4(tint,opacity*f);}`});
 const dust=new T.Points(g,m);dust.frustumCulled=false;dust.raycast=()=>{};let initialized=false;
 return {group,dust,update(a,t,pose,dt){
 amount.value=a;clock.value=t;dust.scale.copy(group.scale);
 if(!initialized){lag.copy(pose);initialized=true;}else lag.slerp(pose,-Math.expm1(-dt*4));
 inverse.setFromMatrix4(matrix.makeRotationFromQuaternion(pose)).transpose();
 trail.setFromMatrix4(matrix.makeRotationFromQuaternion(lag)).transpose();
 }};
}
