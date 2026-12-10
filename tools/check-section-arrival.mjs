import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
const url=process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/';
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{for(const [width,reducedMotion] of [[390,'no-preference'],[1440,'no-preference'],[390,'reduce']]){
  const page=await browser.newPage({viewport:{width,height:844},reducedMotion});
  await page.addInitScript(()=>{window.arrivals=[];const orig=Element.prototype.animate;Element.prototype.animate=function(k,o){if(o?.id==='section-arrival')window.arrivals.push({el:this,lift:k[0].translate});return orig.call(this,k,o)}});
  await page.goto(url,{waitUntil:'networkidle'});
  const scroll=async id=>{await page.locator(id).evaluate(el=>el.scrollIntoView({behavior:'instant',block:'center'}));await page.waitForTimeout(200)};
  const audited=['#paper .cover','.result-highlights > div','#video .clip','#demos h2','#demos .lede','#demos .filmstrip','#wild h2','#wild .lede','#wild .filmstrip','#method h2','#method .method-summary','.ray-framework','#results h2','#results .quant','.ex-heading','.ex-filters','.ex-browse','.ex-summary','.ex-panels > figure','#citation .wrap','.footer-inner'];
  for(const section of audited){
    const nodes=page.locator(section);
    assert.ok(await nodes.count(),section);
    for(const node of await nodes.all())await node.evaluate(async el=>{el.scrollIntoView({behavior:'instant',block:'center'});await new Promise(r=>setTimeout(r,65))});
  }
  await scroll('#paper');await scroll('#demos h2');
  for(const selector of audited)for(const node of await page.locator(selector).all())
    assert.deepEqual(await node.evaluate(el=>window.arrivals.filter(a=>a.el===el).map(a=>a.lift)),reducedMotion==='reduce'?[]:[width===390?'0 34px':'0 64px'],selector);
  console.log(engine.name(),width,reducedMotion,'all reading units including leads, panes and footer verified');
  await page.close()
 }}finally{await browser.close()}
}
