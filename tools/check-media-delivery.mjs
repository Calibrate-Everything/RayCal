import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createReadStream} from 'node:fs';
import {copyFile, mkdir, mkdtemp, readFile, rm, stat, symlink, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {dirname, extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = await mkdtemp(join(tmpdir(), 'media-delivery-'));
const base = '/nested/test/';
const output = join(scratch, 'public/demo-media');
const dist = join(scratch, 'dist');
const mimes = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.mp4': 'video/mp4', '.m4s': 'video/iso.segment',
  '.m3u8': 'application/vnd.apple.mpegurl'};
let server, browser;

try {
  const fixture = 'tools/fixtures/media-delivery';
  execFileSync('bash', [join(root, fixture, 'generate.sh'), output], {stdio: 'inherit'});
  const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));
  assert.deepEqual(manifest.assets.still.variants.map(v => v.width), [240, 640, 1280]);
  assert.deepEqual(manifest.assets.motion.variants.map(v => v.width), [426, 640]);
  const master = await readFile(join(output, 'hls/motion/master.m3u8'), 'utf8');
  assert.equal((master.match(/#EXT-X-STREAM-INF/g) ?? []).length, 2);
  assert.match(master, /CHANNELS="2",URI="audio\/index.m3u8"/);

  // Compile just the generic components, not the research site or its assets.
  const files = ['components/Clip.astro', 'components/ResponsiveStill.astro',
    'components/ImageLightboxDialog.astro', 'lib/media-manifest.ts', 'lib/clip-playback.ts',
    'lib/clip-posters.ts', 'lib/site/responsive-still.js', 'lib/site/image-treatment.js', 'lib/site/image-lightbox.js'];
  for (const file of files) {
    const dest = join(scratch, 'src', file);
    await mkdir(dirname(dest), {recursive: true});
    await copyFile(join(root, 'src', file), dest);
  }
  await mkdir(join(scratch, 'src/pages'));
  await copyFile(join(root, fixture, 'index.astro'), join(scratch, 'src/pages/index.astro'));
  await symlink(join(root, 'node_modules'), join(scratch, 'node_modules'), 'dir');
  await writeFile(join(scratch, 'package.json'), '{"type":"module"}');
  await writeFile(join(scratch, 'astro.config.mjs'), `export default {base:${JSON.stringify(base)},devToolbar:{enabled:false}};`);
  execFileSync(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: scratch, stdio: 'inherit',
  });

  server = createServer(async (request, response) => {
    try {
      const path = new URL(request.url, 'http://localhost').pathname;
      if (!path.startsWith(base)) throw Error('outside fixture');
      const file = join(dist, path.slice(base.length) || 'index.html');
      const {size} = await stat(file);
      const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
      const start = range ? +range[1] : 0;
      const end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1;
      if (end < start || start >= size) {
        response.writeHead(416, {'Content-Range': `bytes */${size}`}).end();
        return;
      }
      const headers = {'Content-Type': mimes[extname(file)] || 'application/octet-stream',
        'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1};
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      response.writeHead(range ? 206 : 200, headers);
      if (request.method === 'HEAD') response.end();
      else createReadStream(file, {start, end}).on('error', () => response.destroy()).pipe(response);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}${base}`;
  browser = await chromium.launch();
  const errors = [];

  async function open(options = {}) {
    const page = await browser.newPage({deviceScaleFactor: 1, viewport: {width: 900, height: 950}, ...options});
    const requests = [];
    page.on('pageerror', error => errors.push(error));
    page.on('request', request => requests.push(new URL(request.url()).pathname));
    return {page, requests};
  }

  const small = await open({viewport: {width: 380, height: 900}});
  await small.page.goto(url);
  const trigger = small.page.getByRole('button', {name: 'Enlarge color chart'});
  assert.match(await trigger.locator('img').evaluate(img => img.decode().then(() => img.currentSrc)), /still-240\.webp$/);
  assert.ok(!small.requests.some(path => path.endsWith('/still-1280.webp')), 'full still fetched before interaction');
  let release;
  const wait = new Promise(resolve => { release = resolve; });
  await small.page.route('**/still-1280.webp', async route => { await wait; await route.continue(); });
  try {
    await trigger.click();
    await small.page.locator('dialog[open] canvas').waitFor();
  } finally { release(); }
  const full = small.page.locator('dialog[open] img');
  await full.waitFor();
  assert.equal(await full.evaluate(img => img.naturalWidth), 1280);
  assert.equal(small.requests.filter(path => path.endsWith('/still-1280.webp')).length, 1);
  await small.page.keyboard.press('Escape');
  await small.page.waitForFunction(() => document.activeElement?.id === 'inspect-still');
  await small.page.close();

  const wide = await open();
  await wide.page.goto(url);
  const wideStill = wide.page.locator('#inspect-still img');
  assert.match(await wideStill.evaluate(img => img.decode().then(() => img.currentSrc)), /still-640\.webp$/);
  await wide.page.route('**/still-1280.webp', route => route.fulfill({status: 404}));
  const failedFull = wide.page.waitForResponse(response => response.url().endsWith('/still-1280.webp'));
  await wide.page.locator('#inspect-still').click();
  await failedFull;
  await wide.page.locator('dialog[open] canvas').waitFor();
  await wide.page.keyboard.press('Escape');
  assert.ok(!wide.requests.some(path => /\/hls\/|\.mp4$|\/_astro\/hls[.-]/.test(path)), 'video fetched before play');
  const play = page => page.getByRole('button', {name: 'Play Moving color chart'}).click();
  const advance = (page, width, time = .2) => page.waitForFunction(([width, time]) => {
    const v = document.querySelector('video');
    return !v.paused && v.currentTime > time && v.videoWidth === width;
  }, [width, time]);
  const currentSrc = page => page.locator('video').evaluate(v => v.currentSrc);

  await play(wide.page);
  await advance(wide.page, 640);
  const source = await currentSrc(wide.page);
  const menu = wide.page.getByRole('combobox', {name: 'Quality of Moving color chart'});
  assert.match(source, /^blob:/);
  assert.equal(await menu.inputValue(), 'auto');
  assert.deepEqual(await menu.locator('option').allTextContents(), ['Auto', '360p', '240p']);
  await menu.selectOption({label: '240p'});
  await advance(wide.page, 426, .3);
  await menu.selectOption('auto');
  await advance(wide.page, 640, .4);
  assert.equal(await currentSrc(wide.page), source, 'quality change must not replace the transport');
  assert.ok(wide.requests.some(path => /\/audio\/\d+\.m4s$/.test(path)));
  await wide.page.close();

  const metered = await open();
  await metered.page.addInitScript(() => {
    const connection = Object.assign(new EventTarget(), {saveData: true, effectiveType: '4g'});
    Object.defineProperty(navigator, 'connection', {value: connection});
    window.leaveDataSaver = () => {
      connection.saveData = false;
      connection.dispatchEvent(new Event('change'));
    };
  });
  await metered.page.goto(url);
  await play(metered.page);
  await advance(metered.page, 426);
  const meterSource = await currentSrc(metered.page);
  await metered.page.evaluate(() => {
    window.leaveDataSaver();
    // Seek beyond what the 8–10 second buffer can already hold.
    document.querySelector('video').currentTime = 14;
  });
  await advance(metered.page, 640, 14.2);
  assert.equal(await currentSrc(metered.page), meterSource);
  await metered.page.close();

  const broken = await open();
  await broken.page.route('**/master.m3u8', route => route.fulfill({body: 'broken playlist'}));
  await broken.page.goto(url);
  await play(broken.page);
  await advance(broken.page, 640);
  assert.equal(new URL(await currentSrc(broken.page)).pathname, base + 'demo-media/motion-640.mp4');
  assert.ok(await broken.page.locator('.clip-quality').isHidden());
  await broken.page.close();

  const unsupported = await open();
  await unsupported.page.addInitScript(() => {
    delete window.MediaSource;
    delete window.ManagedMediaSource;
    const canPlayType = HTMLMediaElement.prototype.canPlayType;
    HTMLMediaElement.prototype.canPlayType = function(type) {
      return type.includes('mpegurl') ? '' : canPlayType.call(this, type);
    };
  });
  await unsupported.page.goto(url);
  await play(unsupported.page);
  await advance(unsupported.page, 640);
  assert.match(await currentSrc(unsupported.page), /motion-640\.mp4$/);
  assert.ok(!unsupported.requests.some(path => /\/hls\/|\/_astro\/hls[.-]/.test(path)));
  assert.deepEqual(errors, []);
  console.log('Synthetic media: 240/640px previews → on-demand 1280px lightbox; HLS Auto/manual switching, shared AAC, and MP4 fallback played on a nested base.');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(scratch, {recursive: true, force: true});
}
