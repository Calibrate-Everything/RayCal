import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch();
try {
  for (const width of [390,1440]) {
    const page = await browser.newPage({ viewport: {width,height:844} });
    const requests = new Set();
    page.on('request', r => requests.add(r.url()));
    await page.goto(process.env.SITE_URL || 'http://localhost:8769/RayCal/');
    const video = page.locator('.opening-scrub');
    await video.waitFor({state:'attached'});
    assert.equal(await video.getAttribute('src'), null);
    const hashes = [];
    for (const p of [.12,.16,.7,.16,.12,1]) {
      const t = await page.evaluate(p => {
        const h=document.querySelector('[data-hero]'),s=h.firstElementChild;
        const base=scrollY+h.getBoundingClientRect().top-parseFloat(getComputedStyle(s).top);
        const span=h.offsetHeight-s.offsetHeight;
        scrollTo({top:base+p*span,behavior:'instant'});
        return Math.round((scrollY-base)/span*148)/30;
      },p);
      await page.waitForFunction(t=>{
        const v=document.querySelector('.opening-scrub');
        return !v.seeking && v.readyState>=2 && v.hasAttribute('data-drawn') && Math.abs(v.currentTime-t)<.01;
      },t,{timeout:12000});
      hashes.push(await video.evaluate(v=>{
        const c=document.createElement('canvas');c.width=64;c.height=36;
        c.getContext('2d').drawImage(v,0,0,64,36);return c.toDataURL();
      }));
    }
    assert.notEqual(hashes[0],hashes[1]);assert.notEqual(hashes[1],hashes[2]);
    assert.equal(hashes[3],hashes[1]);assert.equal(hashes[4],hashes[0]);
    const movies=[...requests].filter(u=>u.includes('/scroll-sphere-'));
    assert.equal(movies.length,1);
    console.log(width, movies[0], 'forward/reverse decoded frames match');
    const {gap, expected, claimWidth, font}=await page.evaluate(()=>{
      const h=document.querySelector('[data-hero]'), copy=h.querySelector('figcaption');
      const measure=document.createElement('i'); measure.style.cssText='position:absolute;width:var(--handoff-gap);';h.append(measure);
      const expected=measure.getBoundingClientRect().width;measure.remove();
      const claim=h.querySelector('.opening-claims .current'), range=document.createRange();range.selectNodeContents(claim);
      return {gap:document.querySelector('#paper').getBoundingClientRect().top-copy.getBoundingClientRect().bottom,
        expected,claimWidth:range.getBoundingClientRect().width,font:getComputedStyle(claim).fontSize};
    });
    assert.ok(Math.abs(gap-expected)<2,JSON.stringify({gap,expected}));
    assert.ok(claimWidth<width);
    console.log({width,gap,claimWidth,font});
    await page.close();
  }
}finally{await browser.close()}
