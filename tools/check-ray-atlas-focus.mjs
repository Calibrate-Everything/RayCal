// Standalone Three/WebGL check: node tools/check-ray-atlas-focus.mjs [webkit]
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium, webkit} from 'playwright';

const root = new URL('../', import.meta.url);
const files = new Map([
  ['/focus.js', 'src/lib/ray-atlas/focus.js'],
  ['/three.module.js', 'node_modules/three/build/three.module.js'],
  ['/three.core.js', 'node_modules/three/build/three.core.js'],
]);
const server = createServer(async (req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html');
    res.end('<script type="importmap">{"imports":{"three":"/three.module.js"}}</script>');
  } else if (files.has(req.url)) {
    res.setHeader('Content-Type', 'text/javascript');
    res.end(await readFile(new URL(files.get(req.url), root)));
  } else {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const safari = process.argv.includes('webkit');
let browser;
try {
  browser = await (safari ? webkit : chromium).launch(safari ? {} : {args: ['--enable-unsafe-swiftshader']});
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const samples = await page.evaluate(async () => {
    const T = await import('three');
    const {createFocus} = await import('/focus.js');
    const result = [];
    // Sphere-map-like, narrow phone-like, and a separate capture-like viewport.
    for (const [w, h, ratio] of [[400, 224, 1], [186, 265, 2], [504, 268, 1]]) {
      const renderer = new T.WebGLRenderer({alpha: true, preserveDrawingBuffer: true, antialias: true});
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h);
      renderer.setClearColor(0, 0);
      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(40, w / h, .1, 40);
      camera.position.z = 5;
      const atFocus = new T.Mesh(new T.CircleGeometry(.19, 48), new T.MeshBasicMaterial({color: 0xff1100}));
      atFocus.position.set(-2.5 * w / h, 0, -7.5);
      scene.add(atFocus);

      const point = new T.Points(new T.BufferGeometry(), new T.ShaderMaterial({
        transparent: true, depthWrite: false,
        vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=9.;}',
        fragmentShader: 'void main(){if(length(gl_PointCoord-.5)>.5)discard;gl_FragColor=vec4(0.,1.,0.,.8);}',
      }));
      point.geometry.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0], 3));
      scene.add(point);

      const tex = new T.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1);
      tex.colorSpace = T.SRGBColorSpace;
      tex.needsUpdate = true;
      const plate = new T.Mesh(new T.PlaneGeometry(.32, .32),
        new T.MeshBasicMaterial({map: tex, transparent: true, opacity: .55, depthWrite: false}));
      plate.position.set(1.2 * w / h, 0, -1);
      scene.add(plate);

      const effect = createFocus(renderer);
      const gl = renderer.getContext();
      const buffer = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      const center = [];
      function inspect() {
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
        const metrics = [0, 1, 2].map((channel) => {
          let mask = 0, sx = 0, sx2 = 0, sy = 0, sy2 = 0, maxAlpha = 0;
          for (let j = 0; j < buffer.length; j += 4) {
            const k = j / 4, x = k % gl.drawingBufferWidth, y = Math.floor(k / gl.drawingBufferWidth);
            const a = buffer[j+3], c = buffer[j+channel];
            if (a < 3 || c < 3 || c <= buffer[j+(channel+1)%3] || c <= buffer[j+(channel+2)%3]) continue;
            mask += a;
            sx += x * a; sx2 += x * x * a; sy += y * a; sy2 += y * y * a;
            maxAlpha = Math.max(maxAlpha, a);
          }
          return {center: [sx / mask, sy / mask], radius: Math.sqrt((sx2 + sy2) / mask - (sx*sx + sy*sy) / (mask*mask)), maxAlpha};
        });
        return {metrics, empty: [...buffer.slice(0, 4)], glError: gl.getError()};
      }

      const before = performance.now();
      camera.updateMatrixWorld();
      const matrix = [...camera.matrixWorld.elements], projection = [...camera.projectionMatrix.elements];
      effect.render(scene, camera, 0, 0);
      const sharp = inspect();
      effect.render(scene, camera, 1, 1);
      const blurred = inspect();
      effect.render(scene, camera, 0, 2);
      const settled = inspect();
      camera.userData.atlasBudget=4;
      const tail=[];
      for(const strength of [.40,.20,.10,.05,.026,0]){
        effect.render(scene,camera,strength,2);tail.push(inspect().metrics[1].radius);
      }
      delete camera.userData.atlasBudget;
      const unchanged = JSON.stringify(matrix) === JSON.stringify(camera.matrixWorld.elements)
        && JSON.stringify(projection) === JSON.stringify(camera.projectionMatrix.elements);
      for (let i = 0; i < 12; ++i) effect.render(scene, camera, Math.sin(Math.PI * i / 12), i / 12 * 2.8);
      gl.finish();
      result.push({w, ratio, sharp, blurred, settled, tail, unchanged, ms: Math.round(performance.now() - before)});
      effect.dispose();
      renderer.dispose();
    }
    return result;
  });

  assert.deepEqual(errors, []);
  for (const {w, ratio, sharp, blurred, settled, tail, unchanged, ms} of samples) {
    console.log('closing point radii (framebuffer px)',w,tail.map(v=>+v.toFixed(2)));
    assert(Math.abs(tail.at(-2)-tail.at(-1))<.25,'subpixel continuity at native handoff');
    assert.deepEqual(settled, sharp, 'sharp endpoint must be native and deterministic');
    assert(unchanged, 'input camera must not shift');
    assert.equal(blurred.glError, 0);
    assert.deepEqual(blurred.empty, [0,0,0,0], 'fully transparent corners');
    const [focal, points, plate] = blurred.metrics;
    const [sharpFocal, sharpPoints, sharpPlate] = sharp.metrics;
    assert(Math.abs(focal.radius - sharpFocal.radius) < 2 * ratio, 'zero CoC at axial focus');
    assert(points.radius > sharpPoints.radius + 9 * ratio, 'points spread through the sampled aperture');
    assert(plate.radius > sharpPlate.radius + 4 * ratio, 'rendered capture plane defocuses');
    assert(plate.maxAlpha > 0 && plate.maxAlpha < .6 * 255, 'translucent plane stays translucent');
    for (const [i, f] of blurred.metrics.entries()) {
      assert(Math.hypot(f.center[0] - sharp.metrics[i].center[0], f.center[1] - sharp.metrics[i].center[1]) < 2 * ratio,
        'symmetric centered aperture');
    }
    console.log(`${safari ? 'WebKit' : 'Chromium'} ${w}px @${ratio}x: radii ${sharp.metrics.map(x=>x.radius.toFixed(1))} → ${blurred.metrics.map(x=>x.radius.toFixed(1))}; ${ms}ms incl. warmup, readbacks, and 12 transition frames`);
  }
} finally {
  await browser?.close();
  server.close();
}
