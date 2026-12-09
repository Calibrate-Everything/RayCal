// Browser check: node tools/check_qualitative_gallery.mjs http://localhost:4321/RayCal/
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url = process.argv[2];
if (!url) throw Error('Supply the locally served build URL.');
const browser = await chromium.launch();
try {
  for (const width of [1280,375]) {
    const page = await browser.newPage({viewport:{width,height:890},javaScriptEnabled:true});
    const loaded = new Set();
    page.on('request',req=>loaded.add(req.url()));
    await page.goto(url);
    const root=page.locator('#qual-gallery');
    await root.scrollIntoViewIfNeeded();
    assert.equal(await root.locator('article').count(),56);
    assert.equal(await root.locator('article img').count(),336);
    assert.equal(await root.locator('.sheet:visible article').count(),6);
    assert.equal([...loaded].filter(p=>p.includes('/fig/gallery/')).length,0,'Inactive supplements must not fetch panels.');
    for (const [fig,num] of [['4',6],['S1',10],['S2',8],['S3',12],['S4',12],['S5',8]]) {
      await root.locator('label').filter({has:page.locator('input[value="'+fig+'"]')}).click();
      const sheet=root.locator('.sheet:visible');
      assert.equal(await sheet.count(),1);
      assert.equal(await sheet.locator('article').count(),num);
      assert.equal(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      const images=sheet.locator('article img');
      assert.equal(await images.evaluateAll(async els=>{
        await Promise.all(els.map(async e=>{e.loading='eager';await e.decode()}));
        return els.filter(e=>e.naturalWidth>0).length;
      }), num*6);
      if (fig==='S1') assert.match(await sheet.locator('[data-case="re-pinhole-1"]').innerText(),/office_0[\s\S]+COLMAP/);
    }
    console.log(width+' px: exact figure counts, 336 decoded panels, no horizontal overflow, no hidden supplement fetches on entry.');
    await page.close();
  }
} finally {await browser.close()}
