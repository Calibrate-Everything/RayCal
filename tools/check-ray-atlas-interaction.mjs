// Exercise the actual pointer/keyboard listeners with the archived UCM mesh.
// No existing preview or WebGL context is needed.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright';

const root = resolve(import.meta.dirname, '..');
const html = `<!doctype html><style>
  body{margin:0}#zone{display:flex;touch-action:none;gap:10px}
  [data-viewport]{width:320px;height:360px}
</style><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>
<div id="zone" tabindex="0"><div data-viewport="map"></div><div data-viewport="body"></div><div data-viewport="capture"></div></div>`;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  try {
    if (path === '/') {res.setHeader('Content-Type', 'text/html');res.end(html);return;}
    if (!/^\/(src\/lib\/ray-atlas\/[\w-]+\.js|node_modules\/three\/build\/three[\w.-]*\.js|public\/(ray-atlas\/ucm\.uv|explorer\/spheres\/ucm\.bin))$/.test(path)) throw Error('unexpected path');
    res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
    res.end(await readFile(root + path));
  } catch {res.statusCode = 404;res.end();}
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:1040,height:400},hasTouch:true});
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.goto('http://127.0.0.1:' + server.address().port);
  const result = await page.evaluate(async () => {
    const T = await import('three');
    const {field} = await import('/src/lib/ray-atlas/surface.js');
    const {sensor} = await import('/src/lib/ray-atlas/capture.js');
    const {installAtlasInteraction} = await import('/src/lib/ray-atlas/interaction.js');
    const zone = document.querySelector('#zone'), views = [...zone.children];
    function viewport(el,y) {
      const cam = new T.PerspectiveCamera(35,el.clientWidth/el.clientHeight,.1,20);
      cam.position.set(0,y,4.5);cam.lookAt(0,0,0);
      cam.updateMatrixWorld();
      return {el,cam};
    }
    const left = viewport(views[0],1), right = viewport(views[2],0);
    const f = await field('/public/',3), cap = sensor(f,new T.CubeTexture()), pose = new T.Quaternion();
    const matrix = new T.Matrix4(), updates = [], gestures = [];
    function setPose(q) {
      pose.copy(q);f.group.quaternion.copy(q);updates.push(q.toArray());
      cap.u.pose.value.setFromMatrix4(matrix.makeRotationFromQuaternion(q));
    }
    let pick = null, enabled = true;
    const control = installAtlasInteraction({zone,left,right,getField:()=>f,getCapture:()=>cap,getPose:()=>pose,
      setPose,onPick:p=>pick=p,onClear:()=>pick=null,onGesture:active=>gestures.push(active),canPick:()=>enabled});
    function xy(view, ndc) {
      const b = view.el.getBoundingClientRect();
      return [b.left+(1+ndc.x)*b.width/2,b.top+(1-ndc.y)*b.height/2];
    }
    function captureXY(px,py) {
      const world = cap.surf.localToWorld(new T.Vector3(px/f.w-.5,.5-py/f.h,0));
      return xy(right,world.project(right.cam));
    }
    function hover(view,at) {
      view.el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:at[0],clientY:at[1]}));
    }
    function info() {
      return pick && {source:pick.source,pinned:pick.pinned,pixel:pick.pixel,kind:pick.marker.kind,
        ndc:pick.marker.ndc?.toArray(),uv:pick.uv.toArray(),direction:pick.direction.toArray()};
    }
    function fixed() {
      return [...left.cam.matrixWorld.elements,...right.cam.matrixWorld.elements,...cap.surf.matrixWorld.elements];
    }
    const sample = captureXY(410.27,254.73), hole = captureXY(256,256);
    const baseline = fixed();
    hover(right,hole);const holeMiss = pick === null;
    hover(right,sample);const rear = info();
    // A rear marker is at a true perspective tangent, not the hidden point's projection.
    const rimRay = new T.Raycaster();
    rimRay.setFromCamera(pick.marker.ndc,left.cam);
    const rimDistance = rimRay.ray.distanceToPoint(new T.Vector3());
    const observed = left.cam.position.clone().normalize();
    setPose(new T.Quaternion().setFromUnitVectors(pick.direction,observed));
    control.refresh();const front = info();
    const expected = pick.uv.clone();
    const frontPoint = xy(left,pick.marker.ndc);
    hover(left,frontPoint);const forward = info();
    const roundTrip = expected.distanceTo(pick.uv);
    // An exactly antipodal rear direction has no unique tangent heading.
    hover(right,sample);
    setPose(new T.Quaternion().setFromUnitVectors(pick.direction,observed.clone().negate()));
    control.refresh();const hidden = info();
    // Gate interactions while the host is dissolving a family.
    enabled = false;control.refresh();hover(right,sample);
    const gated = info();enabled = true;setPose(new T.Quaternion());
    updates.length = 0;
    window.fixture = {info,control,pose,updates,gestures,sample,fixed,baseline,
      axis: new T.Vector3(0,0,1).applyQuaternion(left.cam.quaternion).toArray(),
      xAxis: new T.Vector3(1,0,0).applyQuaternion(left.cam.quaternion).toArray(),
      deltaInView: () => {
        const q = left.cam.quaternion;
        return q.clone().invert().multiply(pose).multiply(q).toArray();
      },
      shaderError: () => new T.Vector3(0,0,1).applyQuaternion(pose).distanceTo(
        new T.Vector3(0,0,1).applyMatrix3(cap.u.pose.value)),
    };
    return {holeMiss,rear,rimDistance,front,forward,roundTrip,hidden,gated};
  });
  assert(result.holeMiss, 'the hole in the UCM annulus is not a valid ray');
  assert.equal(result.rear.source,'capture');
  assert.equal(result.rear.kind,'rim');
  assert(Math.abs(result.rimDistance-.987)<1e-8);
  assert.deepEqual(result.rear.pixel,{x:410,y:254});
  assert(Math.abs(result.rear.uv[0]-410.27/512)<1e-6);
  assert(Math.abs(result.rear.uv[1]-(1-254.73/512))<1e-6);
  // Cross-check against the archived UCM direction in FLU (sRGB-decoded fixture).
  const [l,u,f] = result.rear.direction;
  assert(Math.abs(f) < .03 && l < -.75 && u < -.6);
  assert.equal(result.front.kind,'surface');
  assert(Math.hypot(...result.front.ndc)<1e-6);
  assert.equal(result.forward.source,'sphere');
  assert.deepEqual(result.forward.pixel,result.rear.pixel);
  assert(result.roundTrip<1e-6,'screen → capture UV → exact field point → sphere → capture UV');
  assert.equal(result.hidden.kind,'hidden');
  assert.equal(result.hidden.ndc,undefined);
  assert.equal(result.gated,null);

  const sample = await page.evaluate(() => window.fixture.sample);
  await page.mouse.move(...sample);
  assert.equal(await page.evaluate(() => window.fixture.info().pinned), false);
  await page.touchscreen.tap(...sample);
  const touch = await page.evaluate(() => window.fixture.info());
  assert.equal(touch.source,'capture');
  assert.equal(touch.pinned,true);
  await page.mouse.move(1000,380);
  assert.equal(await page.evaluate(() => window.fixture.info().pinned),true);

  await page.locator('#zone').focus();
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => window.fixture.info()),null);
  await page.keyboard.press('q');
  const roll = await page.evaluate(() => ({q:window.fixture.pose.toArray(),axis:window.fixture.axis}));
  assert(roll.axis.every((n,i) => Math.abs(roll.q[i]-n*Math.sin(.075))<1e-8));
  await page.keyboard.press('Shift+ArrowRight');
  assert(Math.abs(await page.evaluate(() => window.fixture.pose.w)-1)<1e-8);
  // Unclamped pitch: the camera pose can go well past the first vertical pole.
  for (let i=0;i<15;i++) await page.keyboard.press('ArrowUp');
  const pitch = await page.evaluate(() => ({q:window.fixture.pose.toArray(),axis:window.fixture.xAxis}));
  assert(pitch.axis.every((n,i) => Math.abs(pitch.q[i]+n*Math.sin(2.25/2))<1e-8));
  await page.keyboard.press('Home');
  assert(Math.abs(await page.evaluate(() => window.fixture.pose.w)-1)<1e-8);

  // Straight drags from the panel center have equal angle per pixel in X and Y.
  // Off-center tangential drags gain genuine roll, including from the body view.
  async function drag(x0,y0,x1,y1) {
    await page.mouse.move(x0,y0);await page.mouse.down();
    assert.equal(await page.evaluate(() => window.fixture.control.dragging),true);
    await page.mouse.move(x1,y1,{steps:5});await page.mouse.up();
    assert.equal(await page.evaluate(() => window.fixture.control.dragging),false);
    return page.evaluate(() => window.fixture.deltaInView());
  }
  const yaw = await drag(490,180,550,180);
  assert(yaw[1]>.15 && Math.abs(yaw[0])+Math.abs(yaw[2])<1e-8);
  await page.keyboard.press('Home');
  const down = await drag(490,180,490,240);
  assert(down[0]>.15 && Math.abs(down[1])+Math.abs(down[2])<1e-8);
  assert(Math.abs(yaw[1]-down[0])<1e-8);
  await page.keyboard.press('Home');
  const offCenter = await drag(490,299,600,299);
  assert(Math.abs(offCenter[2])>.15);
  const unchanged = await page.evaluate(() => {
    const f = window.fixture;
    return {fixed:f.fixed(),baseline:f.baseline,shaderError:f.shaderError(),gestures:f.gestures};
  });
  assert.deepEqual(unchanged.fixed,unchanged.baseline,'observer cameras and capture plane stay fixed');
  assert(unchanged.shaderError<1e-8,'the capture samples with the same pose as the field');
  assert.deepEqual(unchanged.gestures,[true,false,true,false,true,false,true,false]);
  await page.evaluate(() => window.fixture.control.dispose());
  const count = await page.evaluate(() => window.fixture.updates.length);
  await page.keyboard.press('q');
  assert.equal(await page.evaluate(() => window.fixture.updates.length),count);
  assert.deepEqual(errors,[]);
  console.log('PASS: UCM off-center bidirectional round trip, hole and far-side markers, touch, keyboard roll, unclamped isotropic drag, fixed observer');
} finally {
  await browser?.close();
  server.close();
}
