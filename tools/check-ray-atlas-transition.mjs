// GPU pixel continuity, coverage, transparent overscan and picking projection.
// Usage: node tools/check-ray-atlas-transition.mjs [webkit]
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {chromium, webkit} from 'playwright';

const root = new URL('../', import.meta.url);
const files = new Map([
  ['/transition.js', 'src/lib/ray-atlas/transition.js'],
  ['/transition.css', 'src/lib/ray-atlas/transition.css'],
  ['/focus.js', 'src/lib/ray-atlas/focus.js'],
  ['/three.module.js', 'node_modules/three/build/three.module.js'],
  ['/three.core.js', 'node_modules/three/build/three.core.js'],
]);
const server = createServer(async (req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><style>body{margin:0}.viewport{position:relative;margin:100px auto}
      .viewport canvas{position:absolute;inset:0;width:100%;height:100%}</style>
      <link rel="stylesheet" href="/transition.css">
      <script type="importmap">{"imports":{"three":"/three.module.js"}}</script>
      <section id="ray-map"><div class="viewport"></div></section>`);
  } else if (files.has(req.url)) {
    res.setHeader('Content-Type', req.url.endsWith('.css') ? 'text/css' : 'text/javascript');
    const file = await readFile(new URL(files.get(req.url), root), 'utf8');
    // Vite serves a CSS import as JS; the fixture links the stylesheet directly.
    res.end(file.replace("import './transition.css';", ''));
  } else res.writeHead(404).end();
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const safari = process.argv.includes('webkit');
let browser;
try {
  browser = await (safari ? webkit : chromium).launch(safari ? {} : {args: ['--enable-unsafe-swiftshader']});
  const page = await browser.newPage({viewport: {width: 640, height: 640}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {if (m.type() === 'error' && !m.text().includes('404')) errors.push(m.text());});
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  const results = await page.evaluate(async () => {
    const T = await import('three');
    const {createTransition} = await import('/transition.js');
    const el = document.querySelector('.viewport');
    const results = [];
    for (const [w, h, ratio, premultipliedAlpha] of [[404, 230, 1, true], [198, 184, 1.65, false]]) {
      Object.assign(el.style, {width: w + 'px', height: h + 'px'});
      const renderer = new T.WebGLRenderer({alpha: true, preserveDrawingBuffer: true, antialias: true, premultipliedAlpha});
      const gl = renderer.getContext();
      renderer.setPixelRatio(ratio);
      renderer.setClearColor(0, 0);
      el.append(renderer.domElement);
      const transition = createTransition(renderer);
      transition.resize(w, h);
      const cam = new T.PerspectiveCamera(40, w / h, .1, 40);
      cam.position.z = 5;
      // Deliberately off-axis: preserving just FOV would move the sharp image.
      cam.setViewOffset(w, h, 9, -5, w, h);
      cam.updateMatrixWorld();
      const cameraState = () => JSON.stringify([cam.matrixWorld.elements, cam.projectionMatrix.elements]);
      const inputCamera = cameraState();
      const scene = new T.Scene();
      const groups = [new T.Group(), new T.Group()];
      function plate(parent, color, opacity, gx, gy, width, height) {
        const mesh = new T.Mesh(new T.PlaneGeometry(width, height),
          new T.MeshBasicMaterial({color, opacity, transparent: true, depthWrite: false}));
        mesh.position.set(gx, gy, 0);
        parent.add(mesh);
      }
      const color = [0xff0000, 0x0000ff];
      groups.forEach((g, j) => {
        plate(g, color[j], j ? .70 : .40, 0, 0, 1.30, 1.08);
        // Nominal element boundaries go through these plates. At the peak their
        // luminous halo must extend beyond the old hard crop, yet reach clear
        // before the expanded canvas edge.
        const halfH = 5 * Math.tan(cam.fov * Math.PI / 360);
        plate(g, color[j], .6, (.96 + .06*j) * halfH * w/h, 0, .30, .50);
        plate(g, color[j], .6, 0, halfH * (.96 + .03*j), .50, .30);
      });
      scene.add(...groups);
      let selected;
      const show = i => {
        selected = i;
        groups.forEach((g, n) => g.visible = i === n);
      };
      const canvas = renderer.domElement, box = canvas.getBoundingClientRect(), target = el.getBoundingClientRect();
      const read = () => {
        const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data);
        return data;
      };
      const readCSS = (data, x, y) => {
        const k = ((gl.drawingBufferHeight - 1 - Math.floor((y + target.top - box.top) * gl.drawingBufferHeight / box.height))
          * gl.drawingBufferWidth + Math.floor((x + target.left - box.left) * gl.drawingBufferWidth / box.width)) * 4;
        return [...data.subarray(k, k+4)];
      };
      const project = new T.Vector3(0,0,0).project(cam);
      const x0 = (project.x + 1) * w / 2, y0 = (1 - project.y) * h / 2;
      transition.render(scene, cam, 1, 0, show, 1, 0);
      const sharp = read();
      const nativeCanvas = new T.WebGLRenderer({alpha: true, antialias: true, preserveDrawingBuffer: true, premultipliedAlpha});
      nativeCanvas.setPixelRatio(ratio);
      nativeCanvas.setSize(w, h);
      nativeCanvas.setClearColor(0, 0);
      nativeCanvas.render(scene, cam);
      const nativeGl = nativeCanvas.getContext();
      const nativeImage = new Uint8Array(nativeGl.drawingBufferWidth * nativeGl.drawingBufferHeight * 4);
      nativeGl.readPixels(0, 0, nativeGl.drawingBufferWidth, nativeGl.drawingBufferHeight, nativeGl.RGBA, nativeGl.UNSIGNED_BYTE, nativeImage);
      function centroid(image, W, H, rx = .25, ry = .25) {
        let n = 0, xSum = 0, ySum = 0;
        for(let y = Math.ceil((.5-ry)*H); y < (.5+ry)*H; ++y) for(let x = Math.ceil((.5-rx)*W); x < (.5+rx)*W; ++x) {
          const a = image[4*(y*W+x)+3];
          n += a; xSum += (x+.5)*a; ySum += (y+.5)*a;
        }
        return [xSum/n, H-ySum/n];
      }
      const [nx, ny] = centroid(nativeImage, nativeGl.drawingBufferWidth, nativeGl.drawingBufferHeight);
      const [ox, oy] = centroid(sharp, gl.drawingBufferWidth, gl.drawingBufferHeight, .25*w/box.width, .25*h/box.height);
      const centerShift = Math.hypot(
        ox * box.width / gl.drawingBufferWidth + box.left - target.left - nx * w / nativeGl.drawingBufferWidth,
        oy * box.height / gl.drawingBufferHeight + box.top - target.top - ny * h / nativeGl.drawingBufferHeight);
      nativeCanvas.dispose();
      const samples = [];
      let peak;
      for (const p of [.339, .341, .45, .499, .5, .501, .55, .659, .661, 1]) {
        transition.render(scene, cam, p, 1.2, show, 0, 1);
        const image = read();
        samples.push({p, rgba: readCSS(image, x0, y0), selected});
        if (p === .5) peak = image;
      }
      let edgeAlpha = 0, edgeGuard = 8;
      const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
      for(let y = 0; y < H; ++y) for(let x = 0; x < W; ++x) {
        if (x < edgeGuard || x >= W-edgeGuard || y < edgeGuard || y >= H-edgeGuard) {
          edgeAlpha = Math.max(edgeAlpha, peak[4*(y*W+x)+3]);
        }
      }
      // CSS remains overdrawable vertically/horizontally within the section.
      const hit = document.elementFromPoint(box.x + box.width - 3, target.top + h/2);
      results.push({w, premultipliedAlpha, samples, cameraUnchanged: inputCamera === cameraState(), centerShift,
        edgeAlpha, rightOverflow: readCSS(peak, w + 2, y0)[3], topOverflow: readCSS(peak, x0, -2)[3],
        sectionOverflow: getComputedStyle(el.parentElement).overflowX,
        pageScroll: document.documentElement.scrollWidth - innerWidth, canvasHitsPointer: hit === canvas,
        glError: gl.getError()});
      transition.dispose();
      renderer.dispose();
      canvas.remove();
    }
    return results;
  });
  assert.deepEqual(errors, []);
  for (const r of results) {
    const near = (a, b, epsilon, msg) => assert(Math.abs(a-b) <= epsilon, msg + `: ${a} vs ${b}`);
    assert(r.cameraUnchanged);
    assert(r.centerShift < 1, 'device-pixel rounding only; nominal/off-axis picking stays aligned');
    assert.equal(r.edgeAlpha, 0, 'peak fades to zero before any canvas edge');
    assert(r.rightOverflow > 8 && r.topOverflow > 8, 'defocused pixels draw beyond old viewport boundaries');
    assert.equal(r.pageScroll, 0);
    assert.equal(r.sectionOverflow, 'clip');
    assert.equal(r.canvasHitsPointer, false);
    assert.equal(r.glError, 0);
    const peak = r.samples.find(x => x.p === .5).rgba;
    const A = .55;
    const encode = x => 1.055 * x ** (1/2.4) - .055;
    const mul = r.premultipliedAlpha ? A : 1;
    near(peak[0], 255 * mul * encode(.20 / A), 4, 'old red survives at half blend');
    near(peak[2], 255 * mul * encode(.35 / A), 4, 'new blue survives at half blend');
    near(peak[3], 255 * A, 3, 'cross-dissolve conserves weighted alpha');
    for (const [a, b] of [[0,1], [3,4], [4,5], [7,8]]) {
      r.samples[a].rgba.forEach((v, ch) => near(v, r.samples[b].rgba[ch], 4, 'continuous across entry/midpoint/exit'));
    }
    const settled = r.samples.at(-1);
    assert.equal(settled.selected, 1);
    assert.equal(settled.rgba[0], 0);
    near(settled.rgba[3], 255 * .7, 2, 'steady destination is no longer blurred or blended');
    console.log(`${safari ? 'WebKit' : 'Chromium'} ${r.w}px: midpoint RGBA ${peak}; right/top overscan alpha ${r.rightOverflow}/${r.topOverflow}; edge alpha ${r.edgeAlpha}; projection shift ${r.centerShift.toFixed(2)}px`);
  }
} finally {
  await browser?.close();
  server.close();
}
