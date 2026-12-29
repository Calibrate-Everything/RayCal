import {chromium} from 'playwright';
import fs from 'node:fs';
const url=process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/';
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try{
for(const width of [390,1440]){
 const page=await browser.newPage({viewport:{width,height:width===390?844:920},colorScheme:'light'});
 const errors=[],bad=[],downloads=[];
 page.on('response',r=>{if(r.status()>=400)bad.push([r.status(),r.url()]);downloads.push(r.url())});page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'networkidle'});
 const initial=await page.evaluate(()=>({bytes:performance.getEntriesByType('resource').reduce((s,x)=>s+x.transferSize,performance.getEntriesByType('navigation')[0].transferSize),pageWidth:document.body.scrollWidth,demosTop:document.querySelector('#demos').getBoundingClientRect().top}));
 if(initial.pageWidth>width+1||downloads.some(u=>/\.mp4([?#]|$)/.test(u)))throw Error('Overflow or unsolicited video: '+JSON.stringify(initial));
 if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+width+'.png'});
 const rail=page.locator('.rail').first(); await page.getByRole('button',{name:'Next calibration results'}).click(); await page.waitForTimeout(450);
 if(!await rail.evaluate(e=>e.scrollLeft>0))throw Error('Rail did not scroll');
 await page.locator('#scheme').click();await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');await page.reload();if(await page.locator('html').getAttribute('data-theme')!=='dark')throw Error('Theme not retained');
 await page.evaluate(()=>localStorage.removeItem('raycal-color-scheme'));await page.reload();await page.emulateMedia({colorScheme:'dark'});
 const bg=await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor);
 await page.locator('#explorer').scrollIntoViewIfNeeded();await page.locator('#explorer [data-ex=jump] option').first().waitFor({state:'attached'});await page.locator('#explorer [data-ex=query]').fill('not-a-sequence');await page.waitForFunction(()=>document.querySelector('#explorer [data-ex=count]').textContent==='0 / 0');await page.locator('#explorer [data-ex=query]').fill('');
 // Rail previews start automatically; exercise explicit, responsive playback on the overview.
 await page.locator('#video .clip-play').click();await page.waitForFunction(()=>document.querySelector('#video video').readyState>=2);
 const selected=await page.locator('#video video').evaluate(v=>({src:v.currentSrc,width:v.videoWidth}));
 console.log(JSON.stringify({width,initial,bg,selected,bad,errors}));
 if(errors.length||bad.length)throw Error('Browser errors');
 await page.close();
}
}finally{await browser.close()}
