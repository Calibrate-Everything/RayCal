import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url=process.env.SITE_URL||'http://127.0.0.1:4397/RayCal/';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  await Promise.all([false,true].map(async blocked=>{
    const page=await browser.newPage();
    if(blocked)await page.addInitScript(()=>{
      const native=HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play=function(){
        return this.closest('#explorer')?Promise.reject(new DOMException('Blocked autoplay','NotAllowedError')):native.call(this);
      };
    });
    await page.goto(url+'#explorer',{waitUntil:'domcontentloaded'});
    const jump=page.locator('[data-ex=jump]');
    await page.locator('#explorer').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('[data-ex=jump]').length===56);
    if(!blocked){
      await jump.focus();await jump.selectOption({index:1});
      assert.ok(await jump.evaluate(el=>el===document.activeElement));
      await page.waitForFunction(()=>document.querySelector('#explorer video')?.currentTime>.05);
      await page.locator('#explorer video').evaluate(v=>{v.currentTime=v.duration-.12;});
    }
    await page.waitForFunction(n=>document.querySelector('[data-ex=count]').textContent===n+' / 56',blocked?2:3,{timeout:45000});
    await page.close();
  }));
  console.log('Advances after the selected full-frame video ends without blurring, and after a decoded frame when autoplay is denied.');
} finally {await browser.close();}
