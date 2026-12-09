// Run against the built site served at its configured base URL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url = process.argv[2];
if (!url) throw Error('Usage: node tools/check_scientific_figures.mjs http://localhost:4321/RayCal/');
const browser = await chromium.launch();
try {
  for (const width of [1280,375]) {
    const page = await browser.newPage({viewport:{width,height:850}});
    await page.goto(url);
    await page.locator('.science').evaluateAll(fs=>fs.forEach(f=>{
      for (let e=f.parentElement;e;e=e.parentElement) if(e.tagName==='DETAILS') e.open=true;
    }));
    assert.equal(await page.locator('.qrow').count(),6);
    assert.equal(await page.locator('.qrow img').count(),36);
    assert.equal(await page.locator('.rt-cell').count(),8);
    assert.equal(await page.locator('.evidence .plot circle').count(),8);
    assert.equal(await page.locator('.wheel text').allTextContents().then(t=>t.join(' ')),'0.25° 1° 3° 10°');
    const figErrors = await page.locator('.science img').evaluateAll(async (imgs)=>{
      await Promise.all(imgs.map(async im=>{im.loading='eager';await im.decode().catch(()=>{});}));
      return imgs.filter(im=>!im.naturalWidth).map(im=>im.src);
    });
    assert.deepEqual(figErrors,[]);
    await page.locator('.plot-data summary').click();
    assert.match(await page.locator('.plot-data tbody').innerText(),/5\.698/);
    const bad = await page.locator('.science').evaluateAll(figs=>figs.filter(f=>f.scrollWidth>f.clientWidth+2).map(f=>f.className));
    assert.deepEqual(bad,[]);
    console.log(width+'px: all four scientific plates, labels, panels and data disclosure verified');
    await page.close();
  }
} finally {await browser.close();}
