// Camera, shell, materials and trackball behavior adapted from USF website@fcf9c7a
// public/spherical-viewer/viewer.js (BSD-3-Clause; public/licenses/USF.txt).
import * as T from 'three';
import {TrackballControls} from 'three/addons/controls/TrackballControls.js';
import '../styles/sphere-viewer.css';

const srgb=v=>T.ColorManagement.colorSpaceToWorking(new T.Color(v,v,v),T.SRGBColorSpace).r;
const lut=Float32Array.from({length:256},(_,i)=>srgb(i/255));
const axis=n=>[...Array.from({length:Math.ceil((n-1)/4)},(_,i)=>4*i),n-1];
function decode(buf,format,grid){
  const packet=format==='cloud';
  const pixels=grid?.pixels??[512,512], xs=grid?.x??axis(pixels[0]), ys=grid?.y??axis(pixels[1]);
  const count=packet?new DataView(buf).getUint32(4,true):xs.length*ys.length;
  const tag=packet?new TextDecoder().decode(buf.slice(0,4)):null;
  if(!count||(packet&&!['RAYS','RGB8'].includes(tag))||buf.byteLength!==count*6+(packet?8:0))throw Error('Incomplete sphere data');
  const raw=new Int16Array(buf,packet?8:0);
  const xyz=[],color=[],uv=[],ind=[],ids=new Int32Array(count).fill(-1);
  for(let i=0;i<count;i++){
    const j=3*i,f=raw[j],l=raw[j+1],u=raw[j+2],n=Math.hypot(f,l,u);if(!n)continue;
    ids[i]=xyz.length/3;
    xyz.push(-1.004*l/n,1.004*u/n,-1.004*f/n); // native forward/left/up → Three right/up/back
    if(format==='video')uv.push((xs[i%xs.length]+.5)/pixels[0],1-(ys[Math.floor(i/xs.length)]+.5)/pixels[1]);
    else for(const c of [f,l,u])color.push(lut[Math.round((1+c/n)*127.5)]);
  }
  if(!xyz.length)throw Error('No valid directions');
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  if(format==='video'){
    // Never bridge across invalid samples. A texture value always comes from its own sensor pixel.
    for(let y=0;y<ys.length-1;y++)for(let x=0;x<xs.length-1;x++){
      const i=y*xs.length+x,a=ids[i],b=ids[i+1],c=ids[i+xs.length],d=ids[i+xs.length+1];
      if(Math.min(a,b,c,d)>=0)ind.push(a,c,d,a,d,b);
    }
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ind);
  }else g.setAttribute('color',new T.Float32BufferAttribute(color,3));
  return {g,n:xyz.length/3,tag};
}

export function mountSphereViewer(stage,{format='cloud',film,poster,externalToggle,toolsHost,onError=()=>{},onReady=()=>{}}={}){
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  const ac=new AbortController(),on=(target,type,fn)=>target.addEventListener(type,fn,{signal:ac.signal});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(50,1,.01,100);
  const initial=new T.Vector3(.6,1.6,-2.4).normalize().multiplyScalar(1.05/Math.sin(25*Math.PI/180));
  camera.position.copy(initial);camera.lookAt(0,0,0);
  const canvas=renderer.domElement;canvas.tabIndex=0;canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','Spherical ray map. Drag or use arrow keys to orbit freely, + or − to zoom, Home to reset.');
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setClearColor(0,0);
  stage.dataset.video=String(!!film); stage.classList.add('sphere-stage');stage.append(canvas);
  const controls=new TrackballControls(camera,canvas);
  controls.keys=[];controls.rotateSpeed=1.2;controls.zoomSpeed=1.2;controls.noPan=true;controls.dynamicDampingFactor=.45;
  controls.minDistance=.05;controls.maxDistance=20;
  const shell=new T.Mesh(new T.SphereGeometry(1,128,64),new T.MeshBasicMaterial({transparent:true,opacity:.9,depthWrite:false}));
  // Front-facing data writes depth before the translucent shell. Far-side rays
  // remain faintly visible through it, exactly as in USF's spherical viewer.
  scene.add(shell);
  let object,dead=false,ticket=0,fetcher,raf=0,last=0,visible=false,dragUntil=0;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)'),darkMode=matchMedia('(prefers-color-scheme:dark)');
  let spin=!film&&!reduced.matches,wantsPlay=!reduced.matches;
  const up=new T.Vector3(0,1,0),quat=new T.Quaternion(),local=new T.Vector3();
  const vid=film?new T.VideoTexture(film):null;if(vid)vid.colorSpace=T.SRGBColorSpace;
  const still=poster?new T.TextureLoader().load(poster,()=>invalidate()):null;if(still)still.colorSpace=T.SRGBColorSpace;
  const mat=format==='video'?new T.MeshBasicMaterial({map:still??vid,side:T.DoubleSide}):
      new T.PointsMaterial({size:2,sizeAttenuation:false,vertexColors:true});
  // Apply the CSS filter to data fragments only, after Three encodes linear
  // lighting/texture values for the sRGB display. Leave shell and alpha alone.
  const invertData={value:false};
  mat.onBeforeCompile=shader=>{
    shader.uniforms.invertData=invertData;
    shader.fragmentShader='uniform bool invertData;\n'+shader.fragmentShader.replace(
      '#include <colorspace_fragment>', `#include <colorspace_fragment>
      if (invertData) {
        // invert(1) + hue-rotate(180deg): c + 1 - 2 * CSS luminance(c).
        vec3 c = gl_FragColor.rgb;
        gl_FragColor.rgb = clamp(c + (1.0 - 2.0 * dot(c, vec3(0.213, 0.715, 0.072))), 0.0, 1.0);
      }`);
  };
  function theme(){
    const key=document.documentElement.dataset.theme, dark=key==='dark'||(key!=='light'&&darkMode.matches);
    // USF rendered linear RGB directly to screen; interpret its UI swatches as sRGB instead,
    // so that the video texture can use Three's native sRGB output pipeline.
    invertData.value=dark;
    shell.material.color.setRGB(...(dark?[.2,.2,.22]:[.9,.9,.9]),T.SRGBColorSpace);
    stage.style.backgroundColor='var(--bg)';invalidate();
  }
  function animate(t){
    raf=0;if(dead||!visible||document.hidden)return;
    const dt=last?Math.min(.05,(t-last)/1000):0;last=t;
    if(spin){quat.setFromAxisAngle(up,2*Math.PI/60*.4*dt);camera.position.applyQuaternion(quat);camera.up.applyQuaternion(quat);}
    controls.update();
    if(vid&&film.readyState>=2&&mat.map!==vid){mat.map=vid;mat.needsUpdate=true;vid.needsUpdate=true;}
    if(mat.isPointsMaterial)mat.size=Math.max(1.1,Math.min(14,stage.clientHeight/(format==='cloud'?117:104)*initial.length()/camera.position.length()));
    renderer.render(scene,camera);
    if(spin||film&&!film.paused||t<dragUntil)invalidate();
  }
  function invalidate(){if(!dead&&visible&&!document.hidden&&!raf)raf=requestAnimationFrame(animate);}
  function resize(){
    const w=stage.clientWidth,h=stage.clientHeight;if(w<=0||h<=0)return;
    renderer.setSize(w,h,false);camera.aspect=w/h;
    camera.fov=2*T.MathUtils.radToDeg(Math.atan(Math.tan(Math.PI*25/180)/Math.min(1,w/h)));
    camera.updateProjectionMatrix();controls.handleResize();invalidate();
  }
  const toolbar=document.createElement('div');toolbar.className='sphere-tools';(toolsHost??stage).append(toolbar);
  const button=(label,icon,fn)=>{const b=document.createElement('button');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.textContent=icon;on(b,'click',fn);toolbar.append(b);return b;};
  function reflect(b,label,icon){b.setAttribute('aria-label',label);b.title=label;b.textContent=icon;}
  const rotate=button('Pause rotation','Ⅱ',()=>setSpin(!spin));
  function setSpin(value){spin=value;reflect(rotate,spin?'Pause rotation':'Rotate sphere','⟳');rotate.dataset.still=String(!spin); rotate.setAttribute('aria-pressed',String(spin));last=0;invalidate();}
  button('Reset view','⌂',reset);
  const play=film?button('Pause video','Ⅱ',()=>{if(externalToggle)externalToggle();else{wantsPlay=film.paused;sync();}}):null;
  const full=button('Enter fullscreen','⛶',async()=>{
    try{if(document.fullscreenElement===stage)await document.exitFullscreen();else if(stage.requestFullscreen)await stage.requestFullscreen();else fallback(!stage.classList.contains('sphere-expanded'));}
    catch{fallback(!stage.classList.contains('sphere-expanded'));}
  });
  let marker=null;
  function fallback(expand){
    // Fixed-position descendants of a transformed card are not viewport-fixed
    // on iOS. Restore the exact position when the fallback overlay is closed.
    if(expand&&!marker){marker=document.createComment('sphere return position');stage.before(marker);document.body.append(stage);}
    if(!expand&&marker){marker.replaceWith(stage);marker=null;}
    stage.classList.toggle('sphere-expanded',expand);resize();fsState();
  }
  function fsState(){const expanded=document.fullscreenElement===stage||stage.classList.contains('sphere-expanded');if(toolsHost)(expanded?stage:toolsHost).append(toolbar);reflect(full,expanded?'Exit fullscreen':'Enter fullscreen',expanded?'⊡':'⛶');resize();}
  function reset(){controls.reset();camera.position.copy(initial);camera.up.copy(up);camera.lookAt(0,0,0);controls.update();setSpin(!film&&!reduced.matches);invalidate();}
  function key(e){
    if(e.target!==canvas&&e.target!==stage)return;
    const k=e.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','=','-','Home'].includes(k))return;
    e.preventDefault();if(k==='Home')return reset();
    setSpin(false);
    if(k.startsWith('Arrow')){
      local.set(...(['ArrowLeft','ArrowRight'].includes(k)?[0,1,0]:[1,0,0])).applyQuaternion(camera.quaternion);
      quat.setFromAxisAngle(local,['ArrowLeft','ArrowUp'].includes(k)?-.15:.15);
      camera.position.applyQuaternion(quat);camera.up.applyQuaternion(quat);
    }else camera.position.setLength(T.MathUtils.clamp(camera.position.length()*(k==='-'?1.12:1/1.12),controls.minDistance,controls.maxDistance));
    controls.update();invalidate();
  }
  function sync(){
    cancelAnimationFrame(raf);raf=0;last=0;
    if(film&&!externalToggle){if(visible&&!document.hidden&&wantsPlay)film.play().catch(()=>{});else film.pause();}
    invalidate();
  }
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync();});io.observe(stage);
  const ro=new ResizeObserver(resize);ro.observe(stage);
  on(document,'visibilitychange',sync);on(document,'fullscreenchange',fsState);
  on(document,'keydown',e=>{if(e.key==='Escape'&&stage.classList.contains('sphere-expanded'))fallback(false);});
  on(document,'usf-theme-change',theme);on(darkMode,'change',theme);
  on(reduced,'change',()=>{setSpin(!film&&!reduced.matches);wantsPlay=!reduced.matches;sync();});
  on(stage,'keydown',key);on(canvas,'dblclick',reset);
  const interact=()=>{setSpin(false);dragUntil=performance.now()+600;invalidate();};
  on(canvas,'pointerdown',interact);on(canvas,'wheel',interact);
  on(canvas,'pointermove',e=>{if(e.buttons){dragUntil=performance.now()+600;invalidate();}});
  if(film){
    for(const ev of ['play','pause','loadeddata','seeked'])on(film,ev,()=>{reflect(play,film.paused?'Play video':'Pause video',film.paused?'▶':'Ⅱ');invalidate();});
    reflect(play,film.paused?'Play video':'Pause video',film.paused?'▶':'Ⅱ');
  }
  setSpin(spin);theme();resize();
  async function load(url,grid){
    const id=++ticket;fetcher?.abort();fetcher=new AbortController();
    if(object){scene.remove(object);object.geometry.dispose();object=null;}delete stage.dataset.rayField;
    try{const r=await fetch(url,{signal:fetcher.signal});if(!r.ok)throw Error();const buf=await r.arrayBuffer();if(dead||ticket!==id)return;
      const {g,n,tag}=decode(buf,format,grid);object=format==='video'?new T.Mesh(g,mat):new T.Points(g,mat);
      scene.add(object);stage.dataset.rayField=url.split('/').pop();stage.dataset.points=n;
      stage.dataset.renderer='three';stage.dataset.source=tag==='RGB8'?'rgb':'raw';onReady();invalidate();
    }catch(e){if(!dead&&ticket===id&&e.name!=='AbortError')onError('The ray field could not be loaded.');}
  }
  return {load,reset,dispose(){
    if(dead)return;if(marker)fallback(false);dead=true;ac.abort();fetcher?.abort();cancelAnimationFrame(raf);io.disconnect();ro.disconnect();
    controls.dispose();film?.pause();object?.geometry.dispose();shell.geometry.dispose();shell.material.dispose();mat.dispose();still?.dispose();vid?.dispose();
    renderer.dispose();renderer.forceContextLoss();canvas.remove();toolbar.remove();stage.classList.remove('sphere-stage','sphere-expanded');stage.style.removeProperty('background-color');
  }};
}
