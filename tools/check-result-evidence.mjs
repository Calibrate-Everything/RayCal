// Serve the Astro build, then set SITE_URL to its project root.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const site = process.env.SITE_URL ?? 'http://127.0.0.1:8769/RayCal/';
const dataURL = new URL('results.json', site);
const response = await fetch(dataURL);
assert.equal(response.status, 200);
assert.match(response.headers.get('content-type'), /application\/json/);
const {claims, charts} = await response.json();
assert.deepEqual(charts.map(g => g.rows.length), [9, 10, 10, 7]);
assert.deepEqual(charts.slice(0, 2).map(g => g.rows.reduce((n,r) => n + r.attempts, 0)), [234, 864]);
assert.deepEqual(claims.filter(c => c.errorRatio != null).map(c => c.errorRatio), [7.5, 11]);
for (const c of claims) {
  assert.equal(c.unit, 'degrees');
  assert.match(c.source, /Table [23]/);
  assert.ok(c.denominator.length > 80);
  const row = charts.find(g => g.id === c.chart).rows.find(r => r.id === c.rowId);
  assert.ok(row);
  assert.deepEqual([row.marks[0].number, row.marks[1].number, row.marks[1].method, row.attempts],
    [c.raycalMeanDegrees, c.comparatorMeanDegrees, c.comparator, c.attemptsPerMethod]);
}
assert.doesNotMatch(JSON.stringify(charts.map(c => c.rows.map(r => r.name))), /panorama/i);
const [replica, distortion, erp] = claims;
assert.match(replica.condition, /180° equisolid fisheye/);
assert.deepEqual([replica.comparatorMeanDegrees, replica.raycalMeanDegrees, replica.attemptsPerMethod], [.15,.02,10]);
assert.deepEqual([distortion.comparatorMeanDegrees, distortion.raycalMeanDegrees, distortion.attemptsPerMethod,
  distortion.raycalFailurePercent, distortion.comparatorFailurePercent], [2.7,.24,108,0,47]);
assert.match(distortion.denominator, /108\/108.*57\/108/);
assert.equal(erp.errorRatio, undefined);
const browser = await chromium.launch();
try {
  const href = row => new URL(row.href, dataURL).href;
  for (const javaScriptEnabled of [true, false]) {
    const page = await browser.newPage({javaScriptEnabled, reducedMotion:'reduce'});
    // Initial navigation to a normally inactive panel, two fragment changes,
    // and browser Back all reveal the requested evidence.
    for (const c of [distortion, replica, erp, distortion]) {
      await page.goto(href(c), {waitUntil:'domcontentloaded'});
      const target = page.locator(':target');
      await target.waitFor({state:'visible'});
      assert.equal(await target.getAttribute('id'), c.rowId);
      assert.ok(await target.locator('.quant-row-evidence').isVisible());
      if (javaScriptEnabled)
        assert.equal(await page.locator('#quant-tab-' + c.chart).getAttribute('aria-selected'), 'true');
      assert.equal(await page.locator('.result-highlights a[href="#' + c.rowId + '"]').count() > 0, true);
    }
    await page.goBack();
    assert.equal(await page.locator(':target').getAttribute('id'), erp.rowId);
    assert.ok(await page.locator(':target').isVisible());
    for (const chart of charts) {
      await page.goto(href(chart), {waitUntil:'domcontentloaded'});
      assert.ok(await page.locator(':target').isVisible());
      assert.equal(await page.locator(':target .quant-row').count(), chart.rows.length);
      const ids = await page.locator(':target .quant-row').evaluateAll(els => els.map(el => el.id));
      assert.deepEqual(ids, chart.rows.map(r => r.id));
    }
    await page.close();
  }
  console.log('PASS: evidence endpoint, denominators, all chart/row anchors, history and no-JS links');
} finally { await browser.close(); }
