import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';

const base=process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
  for(const width of [390,1200]){
   const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<600,isMobile:width<600});
   const errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   await page.goto(base+'#method',{waitUntil:'domcontentloaded'});
   const trigger=page.locator('.rf-map [data-stage=retracking]');
   if(width<600)await trigger.tap();else await trigger.click({position:{x:8,y:8}});
   for(const selector of ['.rt:visible','#results .quant']){
    const root=page.locator(selector).first();
    const tabs=root.getByRole('tab');
    await tabs.first().waitFor({timeout:7000});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(()=>!matchMedia('(prefers-reduced-motion:reduce)').matches);
    await root.evaluate(r=>{
      r.querySelector('[role=tablist]').scrollIntoView({block:'center',behavior:'instant'});
      window.started=[];
      const orig=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const a=orig.apply(this,args);
        if(r.contains(this))window.started.push(a.id);
        return a;
      };
    });
    if(width<600)await tabs.nth(1).tap();else await tabs.nth(1).click();
    assert.deepEqual(await page.evaluate(()=>window.started.filter(n=>n.startsWith('tab-'))),['tab-ink','tab-content']);
    await tabs.nth(1).press('End');
    await tabs.last().press('Home');
    await page.waitForTimeout(350);
    assert.equal(await root.locator('.tab-ink').count(),0);
    assert.equal(await root.getByRole('tabpanel').count(),1);
    assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>matchMedia('(prefers-reduced-motion:reduce)').matches);
    await page.evaluate(()=>window.started=[]);
    await tabs.first().press('ArrowRight');
    assert.equal(await tabs.nth(1).getAttribute('aria-selected'),'true');
    assert.equal(await page.evaluate(()=>window.started.some(n=>n.startsWith('tab-'))),false);
    console.log(engine.name(),width,selector,'PASS');
   }
   assert.deepEqual(errors,[]);
   await page.close();
  }
 }finally{await browser.close()}
}
