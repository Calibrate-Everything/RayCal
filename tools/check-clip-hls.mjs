import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
const overview = '#video .clip';
const hlsRequest = path => /\/_astro\/hls[.-]|\/media\/hls\//.test(path);
const widthPattern = /\/media\/hls\/raycal-video\/(\d+)\/(\d+)\.m4s$/;
const paint = async (page, width, time, timeout = 35000) => page.waitForFunction(
  ({width, time}) => {
    const v = document.querySelector('#video video');
    return !v.paused && v.currentTime > time && (!width || [width].flat().includes(v.videoWidth));
  }, {width, time}, {timeout},
);
const inspect = page => page.locator('#video video').evaluate(v =>
  ({src: v.currentSrc, width: v.videoWidth, time: v.currentTime, muted: v.muted}));
const open = async page => {
  await page.goto(url);
  await page.locator(overview).evaluate(el => el.scrollIntoView({block: 'center', behavior: 'instant'}));
};
const click = page => page.locator(overview + ' button').click();

const browser = await chromium.launch();
try {
  const page = await browser.newPage({viewport: {width: 1440, height: 1050}, reducedMotion: 'reduce'});
  const cdp = await page.context().newCDPSession(page);
  // Network download throughput in bytes/s. Change only bandwidth; there is
  // no navigation, new video source, seek, or forced rendition during this test.
  const speed = bits => cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: 25, downloadThroughput: bits / 8, uploadThroughput: 1000000,
  });
  const requests = [];
  page.on('request', request => requests.push(new URL(request.url()).pathname));
  await open(page);
  await page.waitForTimeout(350);
  assert.deepEqual(requests.filter(hlsRequest), [], 'HLS must not load on arrival or merely viewing the overview');
  await speed(10000000);
  await click(page);
  await paint(page, 1920, 1);
  const menu = page.locator('#video .clip-quality select');
  assert.equal(await menu.inputValue(), 'auto');
  assert.deepEqual(await menu.locator('option').allTextContents(), ['Auto','1080p','720p','480p','360p','240p']);
  await menu.selectOption({label:'480p'});
  await paint(page, 854, 1);
  await menu.selectOption('auto');
  await paint(page, [1280,1920], 2);
  const initial = await inspect(page);
  assert.match(initial.src, /^blob:/);
  assert.equal(initial.muted, false);
  assert.ok(requests.some(p => /\/audio\/\d+\.m4s$/.test(p)), 'shared AAC narration did not load');
  assert.ok(await page.locator('#video video').evaluate(v => v.webkitAudioDecodedByteCount > 0),
    'AAC narration did not decode');
  await speed(550000);
  await paint(page, 426, initial.time + 3);
  const slow = await inspect(page);
  await speed(10000000);
  await paint(page, [640, 854, 1280, 1920], slow.time + 3);
  const recovered = await inspect(page);
  assert.equal(initial.src, slow.src);
  assert.equal(initial.src, recovered.src, 'switched playback sources rather than adapting in-session');
  const trace = requests.map(p => p.match(widthPattern)).filter(Boolean).map(([, width, sn]) => `${width}:${sn}`);
  console.log('Chromium ABR (playing video width, video time):', [initial, slow, recovered].map(v => [v.width, v.time.toFixed(2)]),
    '\n  requested video fragments:', trace.join(' '));

  await page.locator('#citation').evaluate(el => el.scrollIntoView({behavior: 'instant'}));
  await page.waitForFunction(() => {
    const v = document.querySelector('#video video');
    return v.paused && !v.getAttribute('src') && v.hidden;
  });
  await page.close();

  const fallback = await browser.newPage({viewport: {width: 1440, height: 1050}, reducedMotion: 'reduce'});
  await fallback.route('**/media/hls/raycal-video/master.m3u8', route => route.fulfill({body: '# invalid manifest'}));
  await open(fallback);
  await click(fallback);
  await paint(fallback, 1280, .2);
  assert.match((await inspect(fallback)).src, /\/raycal-video-1280\.mp4$/);
  console.log('Chromium invalid HLS manifest recovered to a playing progressive MP4.');
  await fallback.close();

  const interrupted = await browser.newPage({viewport: {width: 1440, height: 1050}, reducedMotion: 'reduce'});
  await open(interrupted);
  await click(interrupted);
  await paint(interrupted, undefined, .5);
  assert.match((await inspect(interrupted)).src, /^blob:/);
  await interrupted.route('**/media/hls/raycal-video/**/*.m4s', route => route.fulfill({status: 404, body: ''}));
  // Seek outside the buffered range so the broken stream must load new fragments.
  await interrupted.locator('#video video').evaluate(v => { v.currentTime = 96 });
  await paint(interrupted, undefined, 96.4);
  assert.match((await inspect(interrupted)).src, /\/raycal-video-1280\.mp4$/);
  console.log('Chromium fatal mid-playback fragment failure resumed the MP4 after the 96 s seek.');
  assert.ok(await interrupted.locator('#video .clip-quality').isHidden());
  await interrupted.close();

  const conserve = await browser.newPage({viewport: {width: 1440, height: 1050}});
  await conserve.addInitScript(() => Object.defineProperty(navigator, 'connection', {
    get: () => Object.assign(new EventTarget(), {saveData: true, effectiveType: '4g'}),
  }));
  const metered = [];
  conserve.on('request', request => metered.push(new URL(request.url()).pathname));
  await conserve.goto(url);
  await conserve.locator('#demos .clip').nth(1).evaluate(el => el.scrollIntoView({block: 'center', behavior: 'instant'}));
  await conserve.waitForTimeout(500);
  assert.deepEqual(metered.filter(hlsRequest), []);
  assert.equal(await conserve.locator('.rail video[src]').count(), 0);
  await conserve.locator(overview).evaluate(el => el.scrollIntoView({block: 'center', behavior: 'instant'}));
  await click(conserve);
  await paint(conserve, 426, .2);
  assert.deepEqual([...new Set(metered.map(p => p.match(widthPattern)?.[1]).filter(Boolean))], ['426']);
  console.log('Chromium Save-Data: no rail autoplay/stream requests; explicit playback capped at 426×240.');
  await conserve.close();
} finally {
  await browser.close();
}

// macOS WebKit exercises the actual native AVFoundation HLS stack. The
// Playwright Linux WebKit build may not include usable native HLS codecs.
if (process.platform === 'darwin' && process.env.SKIP_WEBKIT !== '1') {
  const safari = await webkit.launch();
  try {
    const page = await safari.newPage({reducedMotion: 'reduce'});
    const requests = [];
    page.on('request', req => requests.push(new URL(req.url()).pathname));
    await open(page);
    await click(page);
    await paint(page, undefined, .2);
    const state = await inspect(page);
    assert.match(state.src, /\/media\/hls\/raycal-video\/master\.m3u8$/);
    assert.equal(state.muted, false);
    assert.ok(requests.some(p => /\/audio\/\d+\.m4s$/.test(p)));
    assert.ok(!requests.some(p => /\/_astro\/hls[.-]/.test(p)));
    console.log('WebKit native HLS advanced, requested AAC, and did not download hls.js.');
  } finally {
    await safari.close();
  }
}
