// Remote input clips: quick look by default, a real-time switch, full-benchmark clips from the media host,
// the mainland-China host order, and the local frame stack when every media host is unreachable.
// SITE_URL=http://127.0.0.1:8769/RayCal/ node tools/check-explorer-remote.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
const get = async (page, path) => (await page.request.get(new URL(path, site).href)).json();
const playing = (page, test, arg) => page.waitForFunction(test, arg, {timeout: 60000});
const browser = await chromium.launch({args: ['--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']});

async function open(options = {}, block = []) {
  const context = await browser.newContext({reducedMotion: 'reduce', ...options});
  const page = await context.newPage();
  const errors = [], requested = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('request', r => { if (/\.mp4(\?|$)/.test(r.url())) requested.push(r.url()); });
  for (const host of block) await page.route(`https://${host}/**`, route => route.abort());
  await page.goto(new URL('#explorer', site).href, {waitUntil: 'domcontentloaded'});
  await page.locator('[data-ex=panels]').scrollIntoViewIfNeeded();
  return {context, page, errors, requested};
}

// The explorer's search also matches the case ID, so a full-benchmark case can be shown alone.
async function showCase(page, c) {
  await page.locator('[data-ex=scope]').selectOption('full');
  await page.waitForFunction(() => document.querySelector('[data-ex=jump]').length > 1000, null, {timeout: 60000});
  await page.locator('[data-ex=query]').fill(c);
  await page.waitForFunction(() => document.querySelector('[data-ex=jump]').length === 1);
}

try {
  const featured = await get(await browser.newPage(), 'explorer/featured.json');
  const idx = await get(await browser.newPage(), 'explorer/videos/index.json');
  const remote = await get(await browser.newPage(), 'explorer/videos/archive.json');
  assert.ok(Object.values(idx).every(r => r.realtime?.src.startsWith(remote.base)), 'every featured case links its real-time clip');
  assert.ok(Object.keys(remote.cases).every(c => !idx[c]), 'featured cases keep their local quick look');

  // 1. Featured: quick look by default, real time on demand, and back.
  {
    const {context, page, errors} = await open();
    const id = featured.findIndex(r => r.case === 'table3-4bcaeaffde70ab3a2e30');   // TUM-VI, 20 Hz, 1200 frames
    await page.waitForFunction(n => document.querySelector('[data-ex=jump]').length === n, featured.length);
    await page.locator('[data-ex=jump]').selectOption(String(id));
    const clip = idx[featured[id].case];
    await playing(page, src => { const v = document.querySelector('#explorer video'); return v?.readyState >= 2 && v.currentSrc === src; }, new URL(clip.src, site).href);
    const speed = page.locator('[data-ex=speed]');
    await speed.waitFor({state: 'visible'});
    assert.equal(await speed.getAttribute('aria-pressed'), 'false');
    assert.match(await speed.textContent(), /Quick look · 10×/);
    await speed.click();
    await page.waitForFunction(src => { const v = document.querySelector('#explorer video'); return v?.readyState >= 2 && v.currentSrc === src; }, clip.realtime.src, {timeout: 60000});
    const meta = await page.locator('#explorer video').evaluate(v => ({duration: v.duration, w: v.videoWidth}));
    assert.ok(Math.abs(meta.duration - clip.realtime.seconds) < 0.2, `real-time duration ${meta.duration}`);
    assert.match(await speed.textContent(), /Real time · 20 Hz/);
    await speed.click();
    await page.waitForFunction(src => document.querySelector('#explorer video')?.currentSrc === src, new URL(clip.src, site).href);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('featured quick look and real time: ok', meta);
  }

  // 2. Full benchmark: a non-featured case streams its quick look from the media host.
  const archiveCase = Object.keys(remote.cases).find(c => remote.cases[c][0] === 10);
  {
    const {context, page, errors, requested} = await open({timezoneId: 'America/New_York'});
    await showCase(page, archiveCase);
    const want = remote.base + archiveCase + '.mp4';
    await playing(page, src => { const v = document.querySelector('#explorer video'); return v?.readyState >= 2 && v.currentSrc === src; }, want);
    const host = requested.find(u => u.includes('RayCal-media'));
    assert.ok(host?.startsWith('https://huggingface.co/'), `outside mainland China the first host is huggingface.co, got ${host}`);
    await page.locator('[data-ex=speed]').click();
    await page.waitForFunction(src => { const v = document.querySelector('#explorer video'); return v?.readyState >= 2 && v.currentSrc === src; }, remote.base + archiveCase + '-rt.mp4', {timeout: 60000});
    assert.deepEqual(errors, []);
    await context.close();
    console.log('full benchmark remote quick look and real time: ok', archiveCase);

    // 3. Mainland-China time zone: the mirror is asked first.
    const cn = await open({timezoneId: 'Asia/Shanghai'});
    await showCase(cn.page, archiveCase);
    await cn.page.waitForFunction(() => document.querySelector('#explorer video')?.currentSrc, null, {timeout: 30000});
    const first = cn.requested.find(u => u.includes('RayCal-media'));
    assert.ok(first?.startsWith('https://hf-mirror.com/'), `mirror first in Asia/Shanghai, got ${first}`);
    await cn.context.close();
    console.log('Asia/Shanghai asks hf-mirror.com first: ok');

    // 4. Every media host unreachable: the local frame stack stays, and real time is not offered.
    const off = await open({timezoneId: 'Asia/Shanghai'}, ['huggingface.co', 'hf-mirror.com']);
    await showCase(off.page, archiveCase);
    await off.page.waitForFunction(() => {
      const p = document.querySelector('[data-panel=stack] .ex-visual');
      return p && !p.querySelector('video') && p.querySelector('img')?.complete;
    }, null, {timeout: 40000});
    assert.equal(await off.page.locator('[data-ex=speed]').isHidden(), true);
    assert.deepEqual(off.errors, []);
    await off.context.close();
    console.log('no media host: frame stack fallback, no real-time option: ok');
  }
  console.log('PASS: remote input clips');
} finally {
  await browser.close();
}
