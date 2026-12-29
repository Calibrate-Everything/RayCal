// SITE_URL=http://127.0.0.1:4487/RayCal/ node tools/check-odometry.mjs
// Downstream visual odometry: tabs, curves, table, trajectories, keyboard and mobile fit.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
const browser = await chromium.launch();
const errors = [];
const watch = page => {
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
};
const visible = '#odometry [role=tabpanel]:not([hidden])';

async function rendered(page, group) {
  await page.waitForFunction(([sel, group]) => {
    const p = document.querySelector(sel);
    return p && p.querySelector('[data-vo-chart] .vo-series path') &&
      p.querySelector('[data-vo-traj-plot] .vo-series path') && p.querySelector('[data-vo-table] tbody tr') &&
      (!group || p.querySelector('[data-vo-traj] select')?.dataset.group === group);
  }, [visible, group]);
}

try {
  const summary = await (await fetch(new URL('vo/summary.json', url))).json();
  const page = await browser.newPage({viewport: {width: 1280, height: 900}, reducedMotion: 'reduce', colorScheme: 'light'});
  watch(page);
  await page.goto(url, {waitUntil: 'domcontentloaded'});
  assert.equal(await page.locator('#section-links a[href="#odometry"]').count(), 1, 'nav entry');
  const order = await page.locator('main > section[id]').evaluateAll(n => n.map(s => s.id));
  const sequence = ['results', 'explorer', 'odometry', 'citation'];
  const start = order.indexOf('results');
  assert.deepEqual(order.slice(start, start + sequence.length), sequence);
  assert.equal(await page.locator('#odometry h2').innerText(), 'Why does calibration matter?');
  await page.locator('#odometry').scrollIntoViewIfNeeded();
  await rendered(page);
  const first = summary.sections[0].groups[0];
  assert.equal(await page.locator(visible + ' [data-vo-chart] .vo-series').count(), Object.keys(first.methods).length, 'one curve per method');
  assert.equal(await page.locator(visible + ' [data-vo-table] tbody tr').count(), Object.keys(first.methods).length);
  assert.equal(await page.locator(visible + ' [data-vo-table] tbody tr th').first().textContent(), 'Official calibration (target-based)');
  assert.ok(await page.locator('#odometry .vo-protocol dd').count() >= 4, 'protocol note');

  // Tabs: click and keyboard.
  await page.getByRole('tab', {name: 'Synthetic benchmark'}).click();
  assert.equal(await page.locator(visible).getAttribute('data-vo-section'), 'synthetic');
  await rendered(page, summary.sections[1].groups[0].id);
  assert.equal(await page.locator(visible + ' [data-vo-table] tbody tr th').nth(1).textContent(), 'Best parametric fit');
  await page.getByRole('tab', {name: 'Synthetic benchmark'}).press('ArrowRight');
  assert.equal(await page.locator(visible).getAttribute('data-vo-section'), 'dist');
  await rendered(page);
  await page.locator(visible + ' select[data-vo-groups]').selectOption('c021');
  await rendered(page, 'c021');
  assert.match(await page.locator(visible + ' .vo-traj-key').textContent(), /no calibration/);

  // Group chips, legend toggle, clip stepping and keyboard read-out.
  await page.getByRole('tab', {name: 'Real cameras'}).click();
  await page.locator(visible + ' [data-vo-group=tum-vi]').click();
  await rendered(page, 'tum-vi');
  const key = page.locator(visible + ' .vo-keys .vo-key[data-key=ours]');
  await key.click();
  assert.equal(await key.getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator(visible + ' [data-vo-chart] .vo-series.m-ours').count(), 0);
  assert.equal(await page.locator(visible + ' [data-vo-traj-plot] .vo-series.m-ours').count(), 0);
  await page.locator(visible + ' .vo-keys .vo-key[data-key=ours]').click();
  assert.equal(await page.locator(visible + ' [data-vo-chart] .vo-series.m-ours').count(), 1);
  const clip = page.locator(visible + ' [data-vo-traj] select');
  const before = await clip.inputValue();
  await page.locator(visible + ' [data-vo-next]').click();
  await page.waitForFunction(([sel, v]) => document.querySelector(sel).value !== v, [visible + ' [data-vo-traj] select', before]);
  await page.locator(visible + ' .vo-plot').focus();
  await page.keyboard.press('ArrowRight');
  assert.ok(await page.locator(visible + ' .vo-tip:not([hidden]) li').count() > 0, 'keyboard read-out');
  assert.match(await page.locator('[data-vo-live]').textContent(), /Relative ATE at most/);
  await page.locator(visible + ' .vo-plot > svg.vo-svg').hover({position: {x: 200, y: 100}});
  assert.equal(await page.locator(visible + ' .vo-tip').isVisible(), true, 'hover read-out');

  const bare = await page.evaluate(() => {
    const out = [], walk = document.createTreeWalker(document.querySelector('#odometry'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (/\bRayCal\b/.test(walk.currentNode.nodeValue) && !walk.currentNode.parentElement.closest('.raycal-word,noscript,script,style')) out.push(walk.currentNode.nodeValue);
    return out;
  });
  assert.deepEqual(bare, [], 'RayCal is branded in dynamic text');
  // Dark theme keeps rendering without errors.
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  await page.getByRole('tab', {name: 'Distortion study'}).click();
  await rendered(page, 'c021');
  await page.close();

  for (const width of [360, 400]) {
    const mobile = await browser.newPage({viewport: {width, height: 860}, reducedMotion: 'reduce'});
    watch(mobile);
    await mobile.goto(url, {waitUntil: 'domcontentloaded'});
    await mobile.locator('#odometry').scrollIntoViewIfNeeded();
    await rendered(mobile);
    for (const tab of ['Synthetic benchmark', 'Distortion study', 'Real cameras']) {
      await mobile.getByRole('tab', {name: tab}).click();
      await rendered(mobile);
      const overflow = await mobile.evaluate(() => [document.documentElement.scrollWidth - innerWidth,
        Math.max(...[...document.querySelectorAll('#odometry *')].map(e => e.getBoundingClientRect().right)) - innerWidth]);
      assert.ok(overflow[0] <= 0 && overflow[1] <= 1, width + 'px ' + tab + ' overflows: ' + overflow);
    }
    await mobile.close();
  }
  assert.deepEqual(errors, [], 'console errors');
  console.log('Odometry: tabs, groups, curves, table, trajectories, keyboard, dark theme and mobile fit passed');
} finally {
  await browser.close();
}
