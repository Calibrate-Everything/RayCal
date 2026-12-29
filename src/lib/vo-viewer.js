// Three.js owns the camera, projection, and metric space. Project into SVG so
// the path and CDF can share exact stroke widths, dashes and animated ink,
// without reserving another WebGL context on phones.
import {OrthographicCamera, Vector3, Quaternion, MOUSE, Matrix4, Box3} from 'three';
import {TrackballControls} from 'three/addons/controls/TrackballControls.js';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const pt = new Vector3();
const prefix = points => {
  const out = [];
  for (const p of points ?? []) {
    if (!p) break;
    out.push(new Vector3(p[0], p[1], p[2] ?? 0));
  }
  return out;
};

export function makeViewer(panel, {svgEl, inkGradient, kindClass, onInspect}) {
  const host = panel.querySelector('[data-vo-traj-plot]');
  const cam = new OrthographicCamera(-1,1,1,-1,.01,100);
  const matrix = new Matrix4();
  const center = new Vector3();
  const rest = new Quaternion(), delta = new Quaternion();
  const swayAxis = new Vector3(-.34,1,0).normalize();
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  let controls, frame=0;
  const pointers = new Map();
  let paths = [], svg, start, bar, unit, extent, width, height, baseScale;
  let zoom = 1, panX = 0, panY = 0, idle = 0, lastProgress = 1;

  // Same unconstrained orbit, speeds and damping as sphere-viewer.js.
  // The SVG metric view owns pan and magnification (including the scale bar).
  function home() {
    cancelAnimationFrame(frame); frame=0;
    controls?.dispose();
    rest.identity();
    cam.position.set(0,0,5); cam.up.set(0,1,0); cam.quaternion.identity();
    panX = panY = idle = 0; zoom = 1;
    controls = new TrackballControls(cam,host);
    controls.keys=[]; controls.rotateSpeed=1.2; controls.dynamicDampingFactor=.45;
    controls.noPan=true; controls.noZoom=true;
    controls.addEventListener('change',()=>{
      rest.copy(cam.quaternion);
      draw(1,0);
      if (!controls.staticMoving) orbitFrame();
    });
  }
  function orbitFrame() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if (host.clientWidth && !document.hidden) controls.update();
    });
  }
  function reset() { home(); draw(1); }
  function fit() {
    if (!svg || !host.clientWidth) return;
    controls.handleResize();
    width = host.clientWidth; height = host.clientHeight;
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    baseScale = Math.min((width - 46) / extent.x, (height - 72) / extent.y);
    draw(lastProgress);
  }
  function set(clip, name, keys) {
    // No fabricated elevation. Native exports are millimetres on the GT plane.
    // A future full export uses clip.gt_xyz / method.xyz, same frame and units.
    const spatial = Array.isArray(clip.gt_xyz) && keys.every(k => {
      const method=clip.methods[k];
      return !(method?.status==='ok' || method?.xy) || Array.isArray(method.xyz);
    });
    panel.querySelector('[data-vo-mode]').textContent = spatial ? '3D · Drag to orbit' : '2D projection · Drag to orbit';
    host.dataset.dimensions = spatial ? '3' : '2';
    svg = svgEl('svg', {class:'vo-traj-svg vo-svg', role:'img',
      'aria-label':name + (spatial ? ': aligned 3D paths' : ': paths projected onto the ground-truth plane')});
    const gt = prefix(spatial ? clip.gt_xyz : clip.gt);
    if (!spatial) host.title='Projection onto the ground-truth plane. Drag to orbit, shift-drag to pan, scroll or pinch to zoom.';
    else host.title='Drag to orbit, shift-drag to pan, scroll or pinch to zoom.';
    const box = new Box3().setFromPoints(gt);
    const span = Math.max(...box.getSize(new Vector3()).toArray(), 1);
    const limit = box.clone().expandByScalar(span);
    const layer = svgEl('g');
    // One continuous palette follows the *original* path length, even on
    // switchbacks and after rotation. Never assign colour from screen X.
    const defs = svgEl('defs');
    svg.append(defs);
    function ribbon(g,points) {
      let distance=0;
      const lengths=points.map((p,i)=>i ? distance+=p.distanceTo(points[i-1]) : 0);
      return lengths.slice(1).map((end,i)=>{
        const gradient=inkGradient(defs,[lengths[i]/(distance||1),end/(distance||1)]);
        const segment=svgEl('path',{class:'vo-line vo-ours',stroke:'url(#'+gradient.id+')'});
        g.append(segment);
        return {gradient,segment};
      });
    }
    function add(k, points, failed) {
      if (points.length < 2) return;
      const ref = k === 'gtpath';
      const g = svgEl('g', {class:ref ? 'vo-reference' : 'vo-series m-' + k + (failed ? ' is-lost' : ''), 'data-key':k});
      const halo = k === 'ours' && !failed ? svgEl('path',{class:'vo-halo'}) : null;
      const line = k==='ours' ? null : svgEl('path',{class:ref ? 'vo-gtpath' : 'vo-line vo-' + kindClass(k)});
      if (halo) g.append(halo);
      if (line) g.append(line);
      const ink = k==='ours' ? ribbon(g,points) : null;
      const cross = failed ? svgEl('path',{class:'vo-lost-mark'}) : null;
      if (cross) g.append(cross);
      layer.append(g);
      paths.push({points,g,line,halo,cross,ink});
    }
    paths = [];
    add('gtpath',gt,false);
    for (const k of keys) {
      const m = clip.methods[k];
      if (!m) continue;
      const pts = prefix(spatial ? m.xyz : m.xy);
      // Keep the framing constant while toggling curves. Far outliers can
      // still be inspected by zooming out or panning.
      if (m.status === 'ok') for (const p of pts) box.expandByPoint(p);
      add(k,pts,m.status !== 'ok');
    }
    box.intersect(limit).getCenter(center);
    extent = box.getSize(new Vector3());
    extent.x = Math.max(extent.x,span*.18,extent.z*.35);
    extent.y = Math.max(extent.y,span*.18,extent.z*.35);
    start = svgEl('circle', {r:4.4,class:'vo-start'});
    const scale = svgEl('g',{class:'vo-scale','aria-hidden':'true'});
    bar = svgEl('path'); unit = svgEl('text');
    scale.append(bar,unit); svg.append(layer,start,scale);
    host.replaceChildren(svg);
    home(); lastProgress = 0;
    fit();
  }

  function project(v) {
    pt.copy(v).sub(center).multiplyScalar(baseScale * zoom / width).applyMatrix4(matrix);
    return [width * (.5 + .5 * pt.x) + panX, height * (.5 - .5 * pt.y) - 10 + panY];
  }
  function draw(fraction, sway = idle) {
    if (!paths.length || !width) return;
    lastProgress = fraction; idle = sway;
    cam.quaternion.copy(rest).multiply(delta.setFromAxisAngle(swayAxis,sway));
    cam.left = -.5; cam.right = .5;
    cam.top = height / width / 2; cam.bottom = -cam.top;
    cam.position.set(0,0,5).applyQuaternion(cam.quaternion);
    cam.up.set(0,1,0).applyQuaternion(cam.quaternion);
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const step = (paths[0].points.length-1)*fraction;
    for (const {points,line,halo,cross,g,ink} of paths) {
      if (!g.parentNode) continue;
      const last = Math.min(points.length-1, Math.floor(step));
      let [x,y]=project(points[0]);
      let d='M'+x.toFixed(2)+','+y.toFixed(2), dash=0;
      for(let i=1;i<points.length;i++) {
        const amount=Math.min(1,step-i+1);
        const strip=ink?.[i-1];
        if (amount<=0) {
          if (!strip) break;
          strip.segment.removeAttribute('d');
          continue;
        }
        const [u,v]=project(points[i]);
        const nx=x+(u-x)*amount, ny=y+(v-y)*amount;
        const to='L'+nx.toFixed(2)+','+ny.toFixed(2);
        if (strip) {
          const {segment,gradient}=strip;
          // The frontier reveals part of the segment without rescaling its ink.
          gradient.setAttribute('x1',x); gradient.setAttribute('y1',y);
          gradient.setAttribute('x2',u); gradient.setAttribute('y2',v);
          segment.setAttribute('d','M'+x.toFixed(2)+','+y.toFixed(2)+to);
          if (cross) {
            segment.setAttribute('stroke-dashoffset',-dash);
            dash+=Math.hypot(u-x,v-y);
          }
        }
        d+=to; x=nx; y=ny;
      }
      line?.setAttribute('d',d); halo?.setAttribute('d',d);
      if (cross) cross.setAttribute('d', last===points.length-1
        ? 'M'+(x-4)+','+(y-4)+'l8,8m0,-8l-8,8' : '');
    }
    const [x,y] = project(paths[0].points[0]);
    start.setAttribute('cx',x); start.setAttribute('cy',y);
    const target = width * .18 / (baseScale * zoom * 1000);
    const magnitude = 10**Math.floor(Math.log10(target));
    const metres = [1,2,5,10].map(n=>n*magnitude).filter(n=>n<=target*1.15).at(-1);
    const length = metres*1000*baseScale*zoom;
    bar.setAttribute('d','M12,'+(height-16)+'v5h'+length+'v-5');
    unit.setAttribute('x',19+length); unit.setAttribute('y',height-10);
    unit.textContent = Number(metres.toPrecision(2))+' m';
  }
  const inspect = () => {
    cancelAnimationFrame(frame); frame=0;
    rest.copy(cam.quaternion); idle=0;
    onInspect(); draw(1);
  };
  function move(dx,dy,factor=1,pan=false) {
    if (pan) { panX+=dx; panY+=dy; }
    else if(dx || dy) {
      const axis = new Vector3(-dy,-dx,0).normalize();
      rest.multiply(delta.setFromAxisAngle(axis,Math.hypot(dx,dy)*.0125)).normalize();
    }
    zoom=clamp(zoom*factor,.08,14); draw(1);
  }
  function gesture() {
    const [p,q]=pointers.values();
    return q ? {x:(p.x+q.x)/2,y:(p.y+q.y)/2,span:Math.max(1,Math.hypot(p.x-q.x,p.y-q.y))} : {...p,span:1};
  }
  host.addEventListener('pointerdown',e=>{
    if (e.button!==0 || !controls) return;
    controls.handleResize();
    controls.staticMoving=reduced.matches;
    controls.mouseButtons.LEFT=e.shiftKey ? MOUSE.PAN : MOUSE.ROTATE;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey});
    inspect();
  },true);
  host.addEventListener('pointermove',e=>{
    const pointer=pointers.get(e.pointerId);
    if (!pointer) return;
    const a=gesture();
    pointer.x=e.clientX; pointer.y=e.clientY;
    const b=gesture();
    if (pointers.size>1 || pointer.pan) move(b.x-a.x,b.y-a.y,b.span/a.span,true);
    else orbitFrame();
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture'])
    host.addEventListener(event,e=>pointers.delete(e.pointerId));
  host.addEventListener('wheel',e=>{
    e.preventDefault(); inspect(); move(0,0,Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1)*.002,-.45,.45)));
  },{passive:false});
  host.addEventListener('dblclick',reset);
  panel.querySelector('[data-vo-reset]').onclick=()=>{inspect();reset()};
  host.addEventListener('keydown',e=>{
    const cmd={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12],
      '+':[0,0,1.2],'=':[0,0,1.2],'-':[0,0,1/1.2]}[e.key];
    if (!cmd && e.key!=='Home') return;
    e.preventDefault(); inspect();
    if (cmd) move(...cmd); else reset();
  });
  return {set,fit,draw,refresh:()=>draw(lastProgress)};
}
