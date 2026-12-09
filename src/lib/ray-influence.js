import { DEG, makeGrid, buildModels, responseMetrics } from './ray-influence-math.js';

const N = 21, FIELD = 160, SIZE = 720, PAD = 42, SPAN = SIZE - 2 * PAD;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const points = makeGrid(N, N);
let models;
const position = ([u,v]) => [PAD + (u + 1) * SPAN / 2, SIZE - PAD - (v + 1) * SPAN / 2];
const positions = points.map(position);
const degree = a => a.toFixed(4) + '°';
const initialNudge = () => [Math.cos(30*DEG)*1.5*DEG, Math.sin(30*DEG)*1.5*DEG];
const directions = {ArrowUp:[0,1], ArrowDown:[0,-1], ArrowLeft:[-1,0], ArrowRight:[1,0]};

export function mountRayInfluence(root) {
  if (root.dataset.riReady) return;
  const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d');
  const ui = Object.fromEntries(Array.from(root.querySelectorAll('[data-ri]'), el=>[el.dataset.ri, el]));
  models ??= buildModels(points, FIELD);
  for (const [key, model] of Object.entries(models)) ui.model.add(new Option(model.label, key));
  ui.model.value = 'cubic_bspline_6x6';
  ui.model.disabled = ui.reset.disabled = false;
  const layers=['propagated','selected'].map(id=>root.querySelector('[data-vectors="'+id+'"]'));
  let selected = 220, desired = initialNudge(), drag = null, metrics;

  function draw() {
    if (!ctx) return; // Numeric controls and the text readouts still work without canvas.
    const side = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 3)));
    if (side !== canvas.width) canvas.width = canvas.height = side;
    ctx.setTransform(side / SIZE, 0, 0, side / SIZE, 0, 0);
    const css = getComputedStyle(canvas), token = k => css.getPropertyValue('--' + k).trim();
    ctx.fillStyle = token('bg'); ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.strokeStyle = token('line'); ctx.lineWidth = 1.1; ctx.beginPath();
    for (let i=0; i<=10; i++) {
      const p = PAD + i * SPAN / 10;
      ctx.moveTo(PAD,p); ctx.lineTo(SIZE - PAD,p);
      ctx.moveTo(p,PAD); ctx.lineTo(p,SIZE - PAD);
    }
    ctx.stroke();
    const paths=[[],[]];
    for (let i=0; i<points.length; i++) {
      const [x,y] = positions[i], [dx,dy] = metrics.response[i];
      const affected = metrics.motionsDegrees[i] > metrics.selectedMotionDegrees * .001;
      ctx.strokeStyle = ctx.fillStyle = token(i===selected ? 'accent' : affected ? 'orange' : 'base');
      ctx.lineWidth = i===selected ? 3.4 : 2.1;
      // Keep displacements separate from the bounded grid bitmap. Paint the
      // selected vector last, including its head when the tip leaves the grid.
      const vx=1150*dx,vy=-1150*dy,len=Math.hypot(vx,vy);
      if ((affected||i===selected)&&len>.0001){
        const X=x+vx,Y=y+vy,u=vx/len,v=vy/len,h=Math.min(len*.45,i===selected?12:8),w=h*.46;
        paths[+(i===selected)].push(`M${x},${y}L${X},${Y}M${X-u*h-v*w},${Y-v*h+u*w}L${X},${Y}L${X-u*h+v*w},${Y-v*h-u*w}`);
      }
      ctx.beginPath(); ctx.arc(x,y,i===selected ? 5 : 2.4,0,2*Math.PI); ctx.fill();
    }
    layers.forEach((el,i)=>el.setAttribute('d',paths[i].join(' ')));
    ctx.strokeStyle = token('accent'); ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.arc(...positions[selected],9,0,2*Math.PI); ctx.stroke();
  }
  function update(announce=false) {
    const model = models[ui.model.value];
    metrics = responseMetrics(model, points, selected, desired, FIELD);
    const n = Math.round(metrics.affectedRayFraction * points.length);
    const values = {
      point:'(' + points[selected].map(v=>v.toFixed(1)).join(', ') + ')',
      assumption:model.assumption, parameters:model.parameterCount,
      selected:degree(metrics.selectedMotionDegrees), affected:n + ' / ' + points.length,
      radius:metrics.supportRadiusNormalized.toFixed(3), mean:degree(metrics.meanCollateralDegrees),
      max:degree(metrics.maxCollateralDegrees)
    };
    for (const [k,v] of Object.entries(values)) ui[k].textContent = v;
    if (announce) ui.status.textContent = 'Sample ' + values.point + '. Selected motion ' + values.selected +
      '; ' + n + ' affected rays. Tangent displacement ' + desired.map(v=>v.toFixed(4)).join(', ') + '.';
    draw();
  }
  const bounded = ([x,y]) => {const s = Math.max(1, Math.hypot(x,y)/(6*DEG)); return [x/s,y/s];};
  const pointer = e => {
    const b = canvas.getBoundingClientRect();
    return [(e.clientX-b.left) * SIZE / b.width, (e.clientY-b.top) * SIZE / b.height];
  };
  const indexAt = (i,j) => clamp(i,0,N-1) + N*clamp(j,0,N-1);
  canvas.addEventListener('pointerdown',e=>{
    if (drag || e.button !== 0 || !e.isPrimary) return;
    const [x,y] = pointer(e);
    selected = indexAt(Math.round((x-PAD)*(N-1)/SPAN), Math.round((SIZE-PAD-y)*(N-1)/SPAN));
    drag = {id:e.pointerId, x,y, initial:desired};
    canvas.setPointerCapture(e.pointerId);
    update();
  });
  canvas.addEventListener('pointermove',e=>{
    if (drag?.id!==e.pointerId) return;
    const [x,y] = pointer(e);
    desired = bounded([drag.initial[0]+(x-drag.x)*.0007, drag.initial[1]-(y-drag.y)*.0007]);
    update();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,e=>{
    if (drag?.id!==e.pointerId) return;
    drag = null;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    update(true);
  });
  canvas.addEventListener('keydown',e=>{
    const dir = directions[e.key];
    if (!dir || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    if (e.shiftKey) desired = bounded(desired.map((v,i)=>v+.5*DEG*dir[i]));
    else selected = indexAt(selected%N+dir[0], Math.floor(selected/N)+dir[1]);
    update(true);
  });
  ui.model.addEventListener('change',()=>update(true));
  ui.reset.addEventListener('click',()=>{
    selected = 220; desired = initialNudge(); update(true);
  });
  update();
  root.dataset.riReady = 'true';
  new ResizeObserver(draw).observe(canvas);
  // The site's theme control emits this for manual switches and system changes.
  document.addEventListener('usf-theme-change',draw);
}
