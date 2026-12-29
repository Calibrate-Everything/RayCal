import * as T from 'three';
import { installLoopContentRail } from '../site/loop-content-rail';
import { field } from './surface.js';
import { loadCameraModels } from './optics.js';
import { sceneBackdrop } from './environment-backdrop.js';
import { sensor,worldMap } from './capture.js';
import { sphereReferenceVelocity } from './surface-velocity.js';
import { createParticleBrush } from './particle-brush.js';
import { bodyDissolve } from './body-dissolve.js';
import { createTransition, transitionDuration, transitionBlur } from './transition.js';
import { installAtlasInteraction } from './interaction.js';
import { createAtlasObserver } from './observer.js';
const families=[
 ['Pinhole','50 mm on 36 × 24 mm film: an ideal pinhole keeps straight scene lines straight.'],
 ['Fisheye','This ideal 180° equidistant lens fits a hemisphere into a complete circle. Its rim looks sideways.'],
 ['Panoramic','An upright equirectangular panorama spans 360° by 180°. Its equator runs through the middle row.'],
 ['Catadioptric','The mirror puts downward directions towards the outside of the image, not the central hole.']];
const idle='Point to the Ray Map or Captured Image to inspect the same pixel in both views.';
const dwell=8, duration=transitionDuration, TAU=2*Math.PI;
const dragRestMs=2000, rampSeconds=.55;
export async function mount(root){
 const $=s=>root.querySelector(s),base=root.dataset.base,zone=$('.atlas-world'),ctl=installLoopContentRail($('[data-loop-content-rail]')),play=$('[data-play]'),read=$('[data-readout]');
 const reduced=matchMedia('(prefers-reduced-motion:reduce)'), motion=()=>!reduced.matches;
 // The observer frames the globe and camera body; the separate optical pose
 // rotates both models and determines the sky sampled by the fixed capture.
 const observer=createAtlasObserver();
 const worlds=[...zone.querySelectorAll('[data-viewport]')].map((el,i)=>{
 const r=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'high-performance'});r.setClearColor(0,0);r.setPixelRatio(Math.min(devicePixelRatio,1.65));el.append(r.domElement);
 const scene=new T.Scene(),spin=new T.Group(),cam=new T.PerspectiveCamera(35,1,.1,50);scene.add(spin);let focus=createTransition(r);
 function size(){let w=el.clientWidth,h=el.clientHeight;if(!w||!h)return;focus.resize(w,h);cam.aspect=w/h;let dist=Math.max(i===2?4.1:4.12,(i===2?4.42:3.9)/cam.aspect);cam.updateProjectionMatrix();if(i===2){observer.linkSensor(cam);cam.position.set(0,0,dist);cam.updateMatrixWorld()}else observer.resize(cam,dist)}
 size();new ResizeObserver(size).observe(el);return {el,r,scene,spin,cam,focus}});
 const brushes=worlds.map(w=>createParticleBrush(w.el,w.cam,zone));
 worlds.forEach((w,i)=>w.cam.userData.atlasRasterScale=brushes[i].uniforms.atlasRasterScale);
 const [left,center,right]=worlds;
 center.scene.add(new T.AmbientLight(0xffffff,1.15));
 read.textContent='Loading ray directions and camera geometry…';
 const [fields,models,cube]=await Promise.all([Promise.all(families.map((_,i)=>field(base,i,brushes[0].uniforms))),loadCameraModels(),worldMap(base)]);
 center.scene.add(sceneBackdrop(cube));
 // Filter the *same raw world-space lookup* used by the sensor/backdrop.
 // CubeTexture backgrounds normally mirror X for authored skyboxes. Baking
 // the raw lookup avoids reflecting the sunset on the wrong side of a lens.
 const skyMat=new T.ShaderMaterial({side:T.BackSide,uniforms:{sky:{value:cube}},
 vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
 fragmentShader:'uniform samplerCube sky;varying vec3 dir;void main(){gl_FragColor=textureCube(sky,normalize(dir));}'});
 const skyGeo=new T.BoxGeometry(20,20,20),radiance=new T.Scene();radiance.add(new T.Mesh(skyGeo,skyMat));
 const pm=new T.PMREMGenerator(center.r),worldLight=pm.fromScene(radiance,0,.1,50);
 center.scene.environment=worldLight.texture;center.scene.environmentIntensity=1;
 pm.dispose();skyGeo.dispose();skyMat.dispose();
 const caps=fields.map(f=>sensor(f,cube,brushes[2].uniforms)),bodies=models.map(m=>bodyDissolve(m,brushes[1].uniforms));left.spin.add(...fields.map(f=>f.group));bodies[1].group.scale.setScalar(2/3);bodies[1].dust.geometry.setDrawRange(0,1500);bodies[3].group.scale.setScalar(.84);center.spin.add(...bodies.map(b=>b.group));right.spin.add(...caps.map(c=>c.group));center.scene.add(...bodies.map(b=>b.dust));
 // Give the capture a full-width row on phones. Fit the sensor, not the
 // particle overscan canvas; preserve its optical aspect and allow a soft rim.
 function fitCaptureRow(){
   const mobile=matchMedia('(max-width:680px)').matches;
   const planeH=2*right.cam.position.z*Math.tan(right.cam.fov*Math.PI/360);
   for(let i=0;i<caps.length;i++){const aspect=fields[i].w/fields[i].h;
     const span=mobile?Math.min(.88*planeH*right.cam.aspect,.86*planeH*aspect):2.18;
     caps[i].group.scale.set(span,span/aspect,1)}
 }
 fitCaptureRow();new ResizeObserver(fitCaptureRow).observe(right.el);
 let auto=motion(),k=ctl.active,from=k,to=k,phase=1,age=0,nowSec=0,captureTime=0,flowTime=0,visible=false,raf=0,last=0,gesturing=false,gestureEdited=false,resumeAt=0,observerHoldUntil=0,softStart=false,orbitTime=0,frameCost=.016,interactive;
 const rot=new T.Quaternion().setFromEuler(new T.Euler(.025,-.37,0,'YXZ')),basePose=rot.clone(),sweep=new T.Quaternion(),eu=new T.Euler(),m4=new T.Matrix4();
 const previousPose=rot.clone(),reference=sphereReferenceVelocity(left.cam);brushes[0].setRelativeMotion(reference.at);
 const marker=$('[data-ray-marker]');let pick=null,firstFrame=true;
 function clearPick(){pick=null;marker.hidden=true;delete root.dataset.probed;delete root.dataset.pickSource;read.textContent=idle}
 function applyPose(q){rot.copy(q);left.spin.quaternion.copy(q);center.spin.quaternion.copy(q);let m=m4.makeRotationFromQuaternion(q);for(let c of caps)c.u.pose.value.setFromMatrix4(m)}
 function showPick(p){pick=p;root.dataset.probed=String(k);root.dataset.pickSource=p.source;const {pixel,direction:d,marker:mk}=p;
 fields[k].uniforms.hit.value.copy(d);caps[k].u.sel.value.copy(p.uv);marker.hidden=!mk.ndc||mk.kind==='hidden';
 if(!marker.hidden){marker.dataset.kind=mk.kind;marker.style.left=(50+50*mk.ndc.x)+'%';marker.style.top=(50-50*mk.ndc.y)+'%'}
 read.textContent='Pixel ('+pixel.x+', '+pixel.y+')  →  Viewing Direction (F, L, U) = ('+[d.z,d.x,d.y].map(n=>n.toFixed(2)).join(', ')+')'+(mk.kind==='rim'?' · Far Side of Sphere':'')}
 function controls(){play.setAttribute('aria-checked',String(auto));play.querySelector('.md-switch-state').textContent=auto?'On':'Off';root.dataset.auto=String(auto)}
 play.onclick=()=>{auto=!auto;basePose.copy(rot);orbitTime=0;age=0;resumeAt=observerHoldUntil=0;softStart=true;controls()};
 const laneGroups=[fields.map(f=>f.group),bodies.map(b=>b.group),caps.map(c=>c.group)];
 function lane(i,active){laneGroups[i].forEach((g,j)=>g.visible=j===active);if(i===1)bodies.forEach((b,j)=>b.dust.visible=j===active)}
 // All files are already resident. Prime only the next family, one lane
 // per idle slice. Never block a click, draw over a live frame or change pose.
 const prepared = new Set(), compiled = new WeakSet();
 let pending = false;
 function scheduleWarmup() {
   if (pending || !motion() || gesturing || phase < 1 || ctl.active !== k) return;
   const next = (k + 1) % ctl.dots.length;
   if (prepared.has(next)) return;
   const active = () => visible && !document.hidden && phase === 1 && !gesturing &&
     ctl.active === k && next === (k + 1) % ctl.dots.length && motion();
   const idle = () => new Promise(resolve => {
     if (window.requestIdleCallback) window.requestIdleCallback(resolve, {timeout: 160});
     else setTimeout(resolve, 24);
   });
   pending = true;
   (async () => {
     for (const [i, world] of worlds.entries()) {
       await idle();
       if (!active()) return;
       const {r, scene, cam, focus} = world;
       const group = laneGroups[i][next];
       if (!compiled.has(group)) {
         await Promise.all([focus.compileResolve(), r.compileAsync(group, cam, scene)]);
         compiled.add(group);
       }
       await idle();
       if (!active()) return;
       cam.userData.atlasBudget = frameCost > .030 ? 4 : 12;
       focus.warm(scene, cam, () => lane(i, next), () => lane(i, k));
     }
     prepared.add(next);
     root.dataset.prepared = String(next);
   })().catch(error => {
     // Warming is optional: avoid retry loops on a constrained device.
     prepared.add(next);
     console.warn('Skipping Ray Atlas warm-up', error);
   }).finally(() => { pending = false; });
 }
 function title(i){k=i;root.dataset.current=String(i);$('[data-family]').textContent=families[i][0];$('[data-copy]').textContent=families[i][1]}
 const changers=[...root.querySelectorAll('[data-changing]')];
 function start(next){for(const world of worlds)world.cam.userData.atlasBudget=frameCost>.030?4:12;brushes.forEach(b=>b.clear());from=k;to=next;phase=motion()?0:1;age=0;interactive?.clear();clearPick();if(!motion())title(next)}
 function frame(now){raf=0;if(!visible||document.hidden)return;const elapsed=Math.max(0,(now-last)*.001),dt=Math.min(.4,elapsed);last=now;nowSec+=dt;const frozenCapture=interactive.inspecting||now<observerHoldUntil;if(!frozenCapture)captureTime+=dt;flowTime=now*.001;if(dt>0&&phase>=1)frameCost+=.12*(Math.min(.15,dt)-frameCost);
 // Orbit and paging use independent clocks. Neither the blur midpoint nor a
 // manual tab switch resets the shared world rotation or freezes the sweep.
 const walking=auto&&!gesturing&&now>=resumeAt;
 const step=walking?Math.min(dt,(now-resumeAt)*.001):0;
 if(walking&&motion()){orbitTime+=step;
 const ramp=softStart?T.MathUtils.smoothstep(orbitTime,0,rampSeconds):1;
 applyPose(rot.multiplyQuaternions(basePose,sweep.setFromEuler(eu.set(.048*ramp*(1-Math.cos(orbitTime/dwell*TAU)),-.53*ramp*Math.sin(orbitTime/dwell*TAU),0,'YXZ'))));}
 // The optical crossfade has its own visible-time clock. A gesture can
 // hold optical pose or auto advance, never a partly defocused frame.
 const starting=phase>=1&&ctl.active!==k;
 if(starting)start(ctl.active);
 if(phase<1){phase=Math.min(1,phase+(starting?0:elapsed)/duration);if(phase>=.5&&k!==to)title(to);if(phase===1){age=0;from=to}}
 else if(walking&&!starting){age=Math.min(dwell,age+step);if(age>=dwell){age=0;ctl.step(1)}}
 root.dataset.phase=phase<1?'transition':'steady';root.dataset.progress=String(Math.round(age/dwell*100));
 ctl.dots.forEach((d,j)=>d.style.setProperty('--loop-rail-progress',String(j===k?.06+.94*age/dwell:0)));
 const blur=phase<1?transitionBlur(phase):0;
 for(const el of changers){el.style.filter=blur>.025?'blur('+Math.round(blur*14)+'px)':'';el.style.opacity=String(Math.max(0,1-1.03*blur))}
 if(phase>=1)interactive.refresh();
 reference.step(previousPose,rot,dt);previousPose.copy(rot);
 for(let i=0;i<brushes.length;i++)if(i!==2||!frozenCapture)brushes[i].update(dt,motion()&&phase>=1,now);
 const dis=blur**1.6;for(let j of new Set(phase<1?[from,to]:[k])){let f=fields[j],cp=caps[j];f.flow.update(flowTime);f.uniforms.power.value=j===k&&pick&&pick.marker.kind==='surface'?1:0;f.uniforms.clock.value=motion()?nowSec:0;f.uniforms.dissolve.value=dis;f.uniforms.dpr.value=left.r.getPixelRatio();cp.u.pin.value=j===k&&pick?1:0;cp.u.time.value=motion()?captureTime:0;cp.u.dis.value=dis;bodies[j].update(dis,motion()?nowSec:0,rot,dt)}
 for(let i=0;i<worlds.length;i++){let w=worlds[i];w.focus.render(w.scene,w.cam,phase,i===2?captureTime:nowSec,j=>lane(i,j),phase<1?from:k,phase<1?to:k)}
 scheduleWarmup();
 if(firstFrame){firstFrame=false;$('.atlas-stage').setAttribute('data-arrival-ready','true')}
 raf=requestAnimationFrame(frame)}
 function restAfterEdit(inspected){
   if(!auto)return;
   resumeAt=performance.now()+dragRestMs;
   if(inspected&&phase<1)observerHoldUntil=resumeAt;
 }
 interactive=installAtlasInteraction({zone,left,right,observer,onInspectionWheel:()=>restAfterEdit(true),getField:()=>fields[k],getCapture:()=>caps[k],getPose:()=>rot,canPick:()=>phase>=1,
 // setPose is reached only for a real user rotation (past drag slop, or keyboard),
 // not for hover, picking, a simple click, or the automatic orbit itself.
 setPose:q=>{orbitTime=0;basePose.copy(q);applyPose(q);age=0;softStart=true;
 if(gesturing)gestureEdited=true;else restAfterEdit(false)},onPick:showPick,onClear:clearPick,
 onSphereMotion:d=>{if(motion()){fields[k].flow.move(d,flowTime)}},
 onSphereLeave:()=>fields[k].flow.leave?.(performance.now()*.001),onGesture:(active,inspected=false)=>{if(active)gestureEdited=false;
 // Keep orbit phase and family age intact for inspection; only optical edits reset them.
 else if(gestureEdited||inspected)restAfterEdit(inspected);
 gesturing=active}});
 function wake(){if(visible&&!document.hidden&&!raf){last=performance.now();raf=requestAnimationFrame(frame)}else if(!visible||document.hidden){cancelAnimationFrame(raf);raf=0}}
 controls();title(k);clearPick();applyPose(rot);worlds.forEach((_,n)=>lane(n,k));
 new IntersectionObserver(es=>{visible=es.at(-1).isIntersecting;wake()}).observe(root);document.addEventListener('visibilitychange',wake);root.dataset.ready='true';
}
