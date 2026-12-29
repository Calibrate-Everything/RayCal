import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {mkdtemp, rm, stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const cwd = fileURLToPath(new URL('../', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'interactive-figure-'));
const dist = join(scratch, 'dist');
const base = '/figure-test/';
const fixture = '/tools/fixtures/interactive-figure/';
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.json': 'application/json', '.vtt': 'text/vtt', '.jpg': 'image/jpeg', '.png': 'image/png'};
let browser, server;

function asset(path) {
  if (path === fixture) return join(cwd, fixture, 'index.html');
  if (path === '/src/lib/interactive-figure/index.js') return join(cwd, path);
  if (!path.startsWith(base)) return null;
  const rel = path.slice(base.length);
  return join(dist, !rel || rel.endsWith('/') ? rel + 'index.html' : rel);
}

async function isExpanded(trigger, value) {
  await trigger.page().waitForFunction(([el, expected]) => el.getAttribute('aria-expanded') === expected,
    [await trigger.elementHandle(), String(value)]);
}

async function state(panel, {hidden, inert}) {
  await panel.page().waitForFunction(([el, hidden, inert]) =>
    el.hidden === hidden && (inert === undefined || el.inert === inert) &&
    el.getAttribute('aria-hidden') === String(hidden || inert === true) && (hidden || el.inert === (inert === true)),
    [await panel.elementHandle(), hidden, inert]);
}

try {
  execFileSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'build', '--outDir', dist], {
    cwd, env: {...process.env, RAYCAL_BASE_PATH: base}, stdio: 'inherit',
  });
  server = createServer(async (req, res) => {
    const file = asset(new URL(req.url, 'http://127.0.0.1').pathname);
    try {
      if (!file) throw Error('outside test site');
      const {size} = await stat(file);
      const headers = {'Content-Type': mime[extname(file)] || 'application/octet-stream', 'Accept-Ranges': 'bytes'};
      const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
      const start = range ? +range[1] : 0, end = range?.[2] ? Math.min(size - 1, +range[2]) : size - 1;
      if (range && (end < start || start >= size)) {
        res.writeHead(416, {'Content-Range': `bytes */${size}`}).end(); return;
      }
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      headers['Content-Length'] = end - start + 1;
      res.writeHead(range ? 206 : 200, headers);
      if (req.method === 'HEAD' || !size) {res.end(); return;}
      const stream = createReadStream(file, {start, end});
      stream.on('error', () => res.destroy());
      res.on('close', () => stream.destroy());
      stream.pipe(res);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});

  const errors = [];
  async function newPage(options) {
    const page = await browser.newPage(options);
    page.on('pageerror', error => errors.push(error.message));
    return page;
  }

  const map = await newPage({viewport: {width: 1000, height: 1000}});
  await map.goto(url + fixture);
  const north = map.locator('.watershed').first();
  const south = map.locator('.watershed').last();
  const ridge = north.getByRole('button', {name: 'Ridge'});
  const marshPath = north.locator('path[data-figure-trigger=marsh]');
  const marshButton = north.locator('button[data-figure-trigger=marsh]');
  const outlet = north.getByRole('button', {name: 'Stream outlet'});
  const panel = (root, key) => root.locator(`[data-figure-panel="${key}"]`);

  // The pixel just inside the bounding box but outside the actual painted
  // shape must not open it. Clicking its painted interior must open it.
  await ridge.evaluate(el => {
    const box = el.getBBox(), p = new DOMPoint(box.x + 2, box.y + 2).matrixTransform(el.getScreenCTM());
    if (document.elementFromPoint(p.x, p.y) === el) throw new Error('expected a hole outside the ridge silhouette');
  });
  const offset = await ridge.evaluate(el => {
    const box = el.getBBox(), toScreen = el.getScreenCTM();
    return [[box.x + 2, box.y + 2], [80, 64]].map(([x,y]) => {
      const p = new DOMPoint(x, y).matrixTransform(toScreen);
      return [p.x, p.y];
    });
  });
  await map.mouse.click(...offset[0]);
  await isExpanded(ridge, false);
  await map.mouse.click(...offset[1]);
  await isExpanded(ridge, true);
  await state(panel(north, 'ridge'), {hidden: false});
  await state(panel(south, 'ridge'), {hidden: true});
  assert.notEqual(await ridge.getAttribute('aria-controls'),
    await south.getByRole('button', {name: 'Ridge'}).getAttribute('aria-controls'));

  await outlet.press('Enter');
  await isExpanded(outlet, true); // fails if native Enter toggles twice
  await state(panel(north, 'ridge'), {hidden: true});
  await marshPath.press('Space');
  await isExpanded(marshPath, true);
  await isExpanded(marshButton, true);
  await isExpanded(outlet, false);
  await south.getByRole('button', {name: 'Ridge'}).press('Enter');
  await state(panel(south, 'ridge'), {hidden: false});
  await isExpanded(marshPath, true);
  const close = north.getByRole('button', {name: 'Back to the map'});
  await close.press('Escape');
  assert.equal(await marshPath.evaluate(el => el === document.activeElement), true);
  assert.equal(await north.getByRole('status').textContent(), 'Watershed overview');
  await state(panel(south, 'ridge'), {hidden: false});
  await marshButton.press('Space');
  await isExpanded(marshPath, true);
  await close.evaluate(el => el.addEventListener('keydown', e => e.preventDefault(), {once: true}));
  await close.press('Escape'); // allow child Escape handling
  await isExpanded(marshButton, true);
  await close.click(); // custom control in an authored detail surface
  await isExpanded(marshButton, false);
  assert.equal(await marshButton.evaluate(el => el === document.activeElement), true);

  // Nested scope, API switching while focus is inside, and destroy/remount.
  await map.evaluate(async () => {
    const {mountInteractiveFigure} = await import('/src/lib/interactive-figure/index.js');
    const root = document.querySelector('#watershed').content.firstElementChild.cloneNode(true);
    const parent = document.querySelector('.watershed');
    parent.append(root);
    const observed = [];
    const options = {onChange: s => observed.push(s)};
    let figure = mountInteractiveFigure(root, options);
    const key = id => root.querySelector(`[data-figure-trigger="${id}"]`);
    const units = root.querySelector('select');
    figure.select('ridge');
    units.focus();
    figure.select('outlet');
    if (document.activeElement !== key('outlet')) throw Error('focused detail was not rescued');
    // Parent selection stays open when Escape is handled by its nested figure.
    parent.querySelector('button[data-figure-trigger=marsh]').click();
    key('outlet').focus();
    key('outlet').dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true}));
    if (parent.querySelector('button[data-figure-trigger=marsh]').getAttribute('aria-expanded') !== 'true')
      throw Error('nested Escape leaked');
    figure.preview('outlet');
    const preview = root.querySelector('[data-figure-panel=outlet]');
    if (preview.hidden || !preview.inert || key('outlet').getAttribute('aria-expanded') !== 'false')
      throw Error('a visual preview is not a disclosure');
    figure.destroy();
    const length = observed.length;
    key('outlet').click();
    if (!preview.hidden || observed.length !== length) throw Error('destroy left listeners');
    figure = mountInteractiveFigure(root, options);
    key('outlet').click();
    if (preview.hidden || preview.inert) throw Error('remount did not activate');
    figure.destroy();
    root.remove();
  });
  await map.close();
  console.log('PASS authored SVG hit regions, HTML, custom sidebar, keyboard, lifecycle and isolated instances');

  const desktop = await newPage({viewport: {width: 1280, height: 860}});
  await desktop.goto(url + base, {waitUntil: 'domcontentloaded'});
  const ray = desktop.locator('[data-ray-framework]');
  const surface = ray.locator('.rf-accordion');
  const art = ray.locator('.rf-art');
  const stage = (root, id) => root.locator(`[data-stage="${id}"]`);
  const detail = (root, id) => root.locator(`[data-detail="${id}"]`);
  assert.equal(await stage(ray, 'mask').count(), 1);
  assert.equal(await art.getAttribute('href'), null, 'RayCal overview not eagerly loaded below fold');
  await ray.locator('.rf-map').scrollIntoViewIfNeeded();
  await desktop.waitForFunction(() => document.querySelector('.rf-art').getAttribute('href')?.endsWith('/paper-art.webp'));
  await ray.locator('.rf-caption').scrollIntoViewIfNeeded();
  await ray.locator('.rf-close[data-detail=ray]:not([hidden])[inert]').waitFor({state: 'attached'});
  await isExpanded(stage(ray, 'ray'), false);
  assert.equal(await ray.getByRole('status').textContent(), '');
  // Commit a real selection on top of the teaser.
  const mask = stage(ray, 'mask');
  await mask.press('Enter');
  await isExpanded(mask, true);
  await state(detail(ray, 'mask'), {hidden: false});
  assert.equal(await ray.getByRole('status').textContent(), 'Valid Sensor Mask');
  assert.equal(await ray.locator('.rf-scene').evaluate(el => getComputedStyle(el).transform), 'none');
  assert.equal(await art.getAttribute('clip-path'), null);
  await desktop.waitForFunction(() => {
    const root = document.querySelector('[data-ray-framework]');
    const active = root.querySelector('[data-detail=mask]');
    return root.querySelector('.rf-accordion').style.height === active.offsetHeight + 'px';
  });
  await detail(ray, 'mask').evaluate(el => {el.style.paddingBottom = '116px';});
  await desktop.waitForFunction(() => {
    const root = document.querySelector('[data-ray-framework]');
    return root.querySelector('.rf-accordion').style.height === root.querySelector('[data-detail=mask]').offsetHeight + 'px';
  });
  await desktop.emulateMedia({reducedMotion: 'reduce'});
  await mask.press('Escape');
  await state(detail(ray, 'mask'), {hidden: true});
  assert.equal(await surface.evaluate(el => el.getAnimations({subtree: true}).length), 0);
  assert.equal(await surface.evaluate(el => el.style.height), '0px');
  await stage(ray, 'retracking').press('Enter');
  const annotated = detail(ray, 'retracking').locator('.rt-pic:has([data-lightbox-overlay]) [data-lightbox-trigger]:visible').first();
  await annotated.click();
  await desktop.getByRole('dialog').waitFor();
  await desktop.keyboard.press('Escape');
  await desktop.getByRole('dialog').waitFor({state: 'hidden'});
  await isExpanded(stage(ray, 'retracking'), true);
  await desktop.close();

  const phone = await newPage({viewport: {width: 390, height: 844}, isMobile: true,
    deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce'});
  await phone.goto(url + base, {waitUntil: 'domcontentloaded'});
  const mobile = phone.locator('[data-ray-framework]');
  const requests = [];
  phone.on('request', r => {if (r.url().includes('paper-art')) requests.push(r.url().split('/').pop());});
  let releaseTile;
  const tile = new Promise(resolve => {releaseTile = resolve;});
  await phone.route('**/paper-art-ray-3x.webp', async route => {
    await tile; await route.continue().catch(() => {});
  });
  await mobile.locator('.rf-map').scrollIntoViewIfNeeded();
  await phone.waitForFunction(() => document.querySelector('.rf-art').getAttribute('href')?.endsWith('/paper-art-phone.webp'));
  assert.deepEqual(requests, ['paper-art-phone.webp']);
  assert.equal(await mobile.getAttribute('data-peek'), null);
  const tileRequest = phone.waitForRequest('**/paper-art-ray-3x.webp');
  await stage(mobile, 'ray').press('Space');
  await isExpanded(stage(mobile, 'ray'), true);
  await tileRequest;
  const mobileArt = mobile.locator('.rf-art');
  assert.match(await mobile.locator('.rf-scene').evaluate(el => el.style.transform), /^scale\(3\)/);
  assert.equal(await mobileArt.getAttribute('clip-path'), null, 'overview stays intact before tile load');
  assert.equal(await mobile.locator('.rf-detail-art image').getAttribute('opacity'), '0');
  releaseTile();
  await phone.waitForFunction(() => document.querySelector('.rf-art').hasAttribute('clip-path'));
  assert.equal(await mobile.locator('.rf-detail-art image').getAttribute('opacity'), null);
  const clip = await mobileArt.getAttribute('clip-path');
  assert.ok(await mobile.locator('clipPath').evaluate(el => 'url(#' + el.id + ')') === clip);
  // A leftward swipe requests the spatial neighbor to the right, not a step index.
  await mobile.locator('[data-overview]').evaluate(el => {
    const touch = (clientX) => new Touch({target: el, identifier: 7, clientX, clientY: 100});
    el.dispatchEvent(new TouchEvent('touchstart', {touches: [touch(160)], bubbles: true}));
    el.dispatchEvent(new TouchEvent('touchend', {changedTouches: [touch(75)], bubbles: true}));
  });
  await isExpanded(stage(mobile, 'state'), true);
  await isExpanded(stage(mobile, 'ray'), false);
  assert.equal(await mobile.locator('.rf-detail-art image').getAttribute('href').then(s => s?.split('/').pop()), 'paper-art-state-3x.webp');
  await stage(mobile, 'state').press('Escape');
  await state(detail(mobile, 'state'), {hidden: true});
  assert.equal(await mobileArt.getAttribute('clip-path'), null);
  assert.equal(await mobile.locator('.rf-detail-art image').count(), 0);
  assert.equal(await mobile.locator('.rf-scene').evaluate(el => getComputedStyle(el).transform), 'none');
  await phone.close();
  assert.deepEqual(errors, []);
  console.log('PASS built RayCal: lazy desktop and phone overview, inert teaser, animated sizing, reduced motion, on-demand tile, spatial swipe');
} finally {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise(resolve => server ? server.close(resolve) : resolve());
  await rm(scratch, {recursive: true, force: true});
}
