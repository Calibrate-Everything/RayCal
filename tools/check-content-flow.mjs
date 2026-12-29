import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.SITE_URL||'http://localhost:18769/RayCal/';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
 for (const [width,height] of [[390,844],[1440,900]]) {
  const page=await browser.newPage({viewport:{width,height},colorScheme:'light',reducedMotion:'reduce'});
  await page.goto(url);
  const sections=await page.locator('main>section').evaluateAll(es=>es.map(e=>({id:e.id,min:parseFloat(getComputedStyle(e).minBlockSize)||0,h:e.offsetHeight})));
  assert.ok(sections.every(s=>s.min<height/2),JSON.stringify(sections));
  await page.locator('#method').scrollIntoViewIfNeeded();
  const art=page.locator('.rf-map');
  assert.match(await art.evaluate(e=>getComputedStyle(e).filter),/invert\(0\)/);
  await page.locator('#scheme').click();
  assert.match(await art.evaluate(e=>getComputedStyle(e).filter),/invert\(1\).*hue-rotate\(180deg\)/);
  assert.equal(await page.locator('#video video').evaluate(e=>getComputedStyle(e).filter),'none');
  assert.equal(await page.locator('body').evaluate(e=>e.scrollWidth>innerWidth),false);
  console.log(width,sections.map(x=>[x.id,x.h]));
  await page.close();
 }
}finally{await browser.close()}
