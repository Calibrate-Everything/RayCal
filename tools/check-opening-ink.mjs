// Check actual composited pixels: computed color-scheme alone is not sufficient.
import {chromium,webkit,devices} from 'playwright';
import sharp from 'sharp';
import assert from 'node:assert/strict';
const url=process.env.SITE_URL||'http://127.0.0.1:18571/RayCal/';
for(const [engine,device] of [[webkit,'iPhone 13'],[chromium,'Pixel 7'],[chromium,null]]){
  const browser=await engine.launch();
  try{
    const page=await browser.newPage(device?devices[device]:{viewport:{width:1440,height:920}});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const im=page.locator('.brand-logo-opening img');
    const grab=async()=>sharp(await im.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
    for(const [scheme,motion] of [['light','no-preference'],['dark','reduce']]){
      await page.emulateMedia({colorScheme:scheme,reducedMotion:motion});
      await page.waitForFunction(m=>{const im=document.querySelector('.brand-logo-opening img');return im.complete&&im.naturalWidth>0&&im.currentSrc.includes('-flow')===(m==='no-preference')},motion);
      await page.waitForTimeout(200);
      const a=await grab();await page.waitForTimeout(900);const b=await grab();
      let ink=0,c=0,g=0;
      for(let y=0;y<a.info.height;y++)for(let x=0;x<a.info.width;x++){
        const i=(y*a.info.width+x)*3,X=32+x*413/a.info.width,Y=34+y*322/a.info.height;
        if(X>43&&X<58&&Y>67&&Y<110&&a.data[i]>230&&a.data[i+1]>230&&a.data[i+2]>230)ink++;
        if(Math.max(...[0,1,2].map(k=>Math.abs(a.data[i+k]-b.data[i+k])))<5)continue;
        if(X>168&&X<280&&Y>280&&Y<348)c++;
        if(X>82&&X<158&&Y>115&&Y<205)g++;
      }
      console.log(device||'desktop',scheme,motion,{ink,c,g});
      assert.ok(ink>1,'opening R must have light ink');
      assert.ok(motion==='reduce'?c===0&&g===0:c>2&&g>2,'check moving C and gold');
    }
  }finally{await browser.close()}
}
