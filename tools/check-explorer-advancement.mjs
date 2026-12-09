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
    await page.locator('[data-ex=panels]').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('[data-ex=jump]').length===56);
    if(!blocked){
      await jump.focus();await jump.selectOption({index:1});
      assert.ok(await jump.evaluate(el=>el===document.activeElement));
    }
    await page.waitForFunction(n=>document.querySelector('[data-ex=count]').textContent===n+' / 56',blocked?2:3,{timeout:45000});
    await page.close();
  }));
  console.log('Advances after selecting a still without blurring, and after displaying a video frame when autoplay is denied.');
} finally {await browser.close();}
