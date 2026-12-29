import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const site = process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch({args: engine === chromium ? ['--enable-unsafe-swiftshader'] : []});
  try {
    for (const breakWebm of [false, true]) {
      const page = await browser.newPage({reducedMotion: 'reduce'});
      const errors = [], failed = [];
      page.on('pageerror', e => errors.push(e.message));
      if (breakWebm) {
        await page.route('**/explorer/videos/*.webm', route => {
          failed.push(route.request().url());
          return route.abort();
        });
      }
      await page.goto(new URL('#explorer', site).href, {waitUntil: 'domcontentloaded'});
      const examples = await (await page.request.get(new URL('explorer/featured.json', site).href)).json();
      const idx = await (await page.request.get(new URL('explorer/videos/index.json', site).href)).json();
      assert.deepEqual(Object.keys(idx).sort(), [...new Set(examples.map(r => r.case))].sort());
      assert.ok(Object.values(idx).every(r => r.kind === 'full-frame'));
      const id = examples.findIndex(r => idx[r.case]?.webm);
      assert.ok(id >= 0, 'at least one worthwhile VP9 alternative');
      const clip = idx[examples[id].case];
      await page.locator('[data-ex=panels]').scrollIntoViewIfNeeded();
      await page.waitForFunction(n => document.querySelector('[data-ex=jump]').length === n, examples.length);
      await page.locator('[data-ex=jump]').selectOption(String(id));

      const v = page.locator('#explorer video');
      const support = await v.evaluate(el => !!el.canPlayType('video/webm; codecs="vp9"'));
      const path = support && !breakWebm ? clip.webm : clip.src;
      await page.waitForFunction(expected => {
        const el = document.querySelector('#explorer video');
        return el?.readyState >= 2 && el.currentSrc === expected && el.controls;
      }, new URL(path, site).href);
      const meta = await v.evaluate(el => ({duration: el.duration, width: el.videoWidth, height: el.videoHeight}));
      assert.ok(meta.width > 0 && meta.height > 0);
      assert.ok(Math.abs(meta.duration - clip.frames / clip.fps) <= 0.001);
      if (breakWebm && support) assert.ok(failed.includes(new URL(clip.webm, site).href));
      assert.deepEqual(errors, []);
      console.log(engine.name(), 'WebM support:', support, 'WebM blocked:', breakWebm, 'selected:', path, meta);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
