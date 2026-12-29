// Test the reset on real glyphs, not just the equality of two CSS color stops.
import {chromium} from 'playwright';
import sharp from 'sharp';
import assert from 'node:assert/strict';
const b=await chromium.launch();
try {
  for (const width of [390,1440]) for (const colorScheme of ['light','dark']) {
    const page=await b.newPage({viewport:{width,height:844},colorScheme});
    await page.goto(process.env.SITE_URL||'http://localhost:17838/RayCal/',{waitUntil:'domcontentloaded'});
    for(const selector of ['.highlight-feature strong','#citation h2 .raycal-word']){
      const el=page.locator(selector);await el.scrollIntoViewIfNeeded();
      const a=await el.evaluateHandle(n=>n.getAnimations().find(a=>a.animationName==='raycal-ink-travel'));
      const sample=async t=>{
        await a.evaluate((ani,t)=>{ani.pause();ani.currentTime=t},t);
        return sharp(await el.screenshot()).removeAlpha().raw().toBuffer();
      };
      const prev=await sample(11999),next=await sample(12001),mid=await sample(6000);
      const max=(a,b)=>a.reduce((d,v,i)=>Math.max(d,Math.abs(v-b[i])),0);
      const seam=max(prev,next);
      assert.ok(seam<=6,selector+' reset channel delta '+seam);
      assert.ok(max(mid,next)>20,'Animation must still travel');
      console.log(width,colorScheme,selector,'wrap max delta:',seam);
    }
    await page.close();
  }
} finally {await b.close()}
