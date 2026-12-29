import assert from 'node:assert/strict';
import {chromium, webkit} from 'playwright';

const url = process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
for (const engine of [chromium,webkit]) {
  const browser = await engine.launch();
  try {
    for(const [width,height] of [[1440,900],[320,568],[390,844],[844,390]]){
      const page=await browser.newPage({viewport:{width,height},hasTouch:width<1000,isMobile:width<1000,reducedMotion:'reduce'});
      // Keep the first request pending long enough to expose intrinsic 300x150 video sizing.
      await page.route('**/media/hls/raycal-video/master.m3u8', async route=>{
        await new Promise(resolve=>setTimeout(resolve,1600));
        await route.continue();
      });
      await page.goto(url+'#video',{waitUntil:'domcontentloaded'});
      const clip=page.locator('#video .clip');
      await clip.scrollIntoViewIfNeeded();
      await clip.locator('img').first().evaluate(i=>i.decode());
      await page.evaluate(async()=>{
        await document.fonts.ready;
        const block=document.querySelector('#ray-map'), clip=document.querySelector('#video .clip');
        const v=clip.querySelector('video');
        window.samples=[];
        function sample(){
          const r=clip.getBoundingClientRect();
          samples.push([r.height,block.getBoundingClientRect().top-r.top,v.readyState]);
          window.rr=requestAnimationFrame(sample);
        }
        sample();
      });
      const b = clip.locator('button');
      if(width<1000) await b.tap(); else await b.click();
      await page.waitForFunction(()=>document.querySelector('#video video').currentTime>.25);
      const changes=await page.evaluate(()=>{
        cancelAnimationFrame(window.rr);
        return [0,1].map(i=>Math.max(...samples.map(s=>s[i]))-Math.min(...samples.map(s=>s[i])));
      });
      console.log(engine.name(),width,'height/next section shift px:',changes);
      assert.ok(changes.every(d=>d<1));
      await page.close();
    }
  }finally{await browser.close()}
}
