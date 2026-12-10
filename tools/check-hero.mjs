import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const url=process.env.SITE_URL||'http://localhost:8769/RayCal/';
if(process.env.SHOTS)await mkdir(process.env.SHOTS,{recursive:true});
const browser=await chromium.launch();
try{
for(const w of [320,375,390,430,760,768,1440]){
 const page=await browser.newPage({viewport:{width:w,height:844},reducedMotion:'no-preference'});
 await page.goto(url,{waitUntil:'networkidle'});
 const shot=async id=>{if(process.env.SHOTS) await page.screenshot({path:process.env.SHOTS+'/'+w+'-'+id+'.png'})};
 assert.deepEqual(await page.locator('.opening-claims span').allTextContents(),['Any Camera','Unknown Distortion','No Checkerboard','Unconstrained Motion']);
 await page.waitForSelector('[data-hero][data-scrub]'); await shot('arrival');
 for(let i=0;i<4;i++){
  await page.evaluate(i=>{
   const root=document.querySelector('[data-hero]'), copy=root.querySelector('figcaption'), nav=document.querySelector('.section-nav');
   const rect=root.getBoundingClientRect(), gap=Math.max(10,Math.min(rect.width*.038,rect.height*.032,34));
   const range=Math.max(1,rect.height-copy.offsetHeight-2*gap);
   scrollTo({top:scrollY+rect.top-nav.getBoundingClientRect().height+range*(i+.2)/4,behavior:'instant'});
  },i);
  await page.waitForFunction(i=>document.querySelectorAll('.opening-claims span')[i].classList.contains('current'),i);
  const geom=await page.locator('.opening-copy').boundingBox();assert.ok(Math.abs(geom.x+geom.width/2-w/2)<2);
  if(i===3){await page.waitForTimeout(180);await shot('scroll');}
 }
 const hero=await page.locator('.title-sequence').evaluate(el=>getComputedStyle(el).overflow);
 assert.equal(hero,'clip');
 assert.ok(await page.locator('.org-marks img').evaluateAll(imgs=>imgs.length===5&&imgs.every(im=>im.complete&&im.naturalWidth)));
 assert.equal(await page.locator('.authors span').evaluateAll(a=>a.filter(el=>getComputedStyle(el).whiteSpace==='nowrap').length),6);
 assert.deepEqual(await page.locator('.author-row').evaluateAll(rows=>rows.map(row=>{
    const authors=[...row.querySelectorAll('a')];
    return [authors.length,new Set(authors.map(a=>Math.round(a.getBoundingClientRect().top))).size];
 })),[[3,w<=390 ? 2 : 1],[3,1]]); // Full display names wrap between authors on compact phones.
 if(w<=760){
  for(const selector of ['#paper .brand-logo','#paper .paper-subtitle','.author-row','.org-marks','.paper-intro .actions']){
   const dx=await page.locator(selector).first().evaluate(el=>{
    const items=el.matches('.author-row,.org-marks,.actions')?[...el.children]:[el];
    const rects=items.map(i=>i.getBoundingClientRect());
    return (Math.min(...rects.map(r=>r.left))+Math.max(...rects.map(r=>r.right))-innerWidth)/2;
   });
   assert.ok(Math.abs(dx)<2,selector+' offset '+dx+'px at '+w);
  }
  assert.equal(await page.locator('.affils a[href="https://starlife.ai/"]').evaluate(a=>a.getClientRects().length),1);
 }
 assert.equal(await page.locator('.affils a[href^="https://"]').count(),3);
 assert.deepEqual(await page.locator('.org-marks a').evaluateAll(as=>as.slice(0,2).map(a=>a.href)),['https://www.cmu.edu/','https://www.ri.cmu.edu/']);
 assert.ok(await page.locator('.opening-deck').evaluate(p=>{const r=document.createRange();r.selectNodeContents(p);const rect=r.getBoundingClientRect();return r.getClientRects().length===1 && rect.left>=0 && rect.right<=innerWidth}));
 assert.equal(await page.locator('.opening-brand').getByRole('img',{name:'RayCal',exact:true}).count(),1);
 assert.ok(await page.locator('.opening-brand').evaluate(e=>e.getBoundingClientRect().bottom<=e.nextElementSibling.getBoundingClientRect().top));
 assert.equal(await page.locator('.opening-copy').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
 assert.equal(await page.evaluate(()=>['#paper','.result-highlights','#video'].map(s=>document.querySelector(s)).every((el,i,all)=>!i||!!(all[i-1].compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING))),true);
 assert.equal(await page.locator('#video h2').count(),0);
 await page.locator('#paper').evaluate(e=>scrollTo({top:scrollY+e.getBoundingClientRect().top-55,behavior:'instant'}));await page.waitForTimeout(180);await shot('paper');
 for (const scheme of ['dark','light']){
  await page.evaluate(t=>document.documentElement.dataset.theme=t,scheme);
  assert.ok(await page.locator('.org-marks').evaluate(el=>[el,...el.querySelectorAll('img,a')].every(n=>getComputedStyle(n).backgroundColor==='rgba(0, 0, 0, 0)')));
  assert.ok(await page.locator('.org-marks img').evaluateAll(imgs=>imgs.every(im=>{
   const ctx=document.createElement('canvas').getContext('2d');
   ctx.drawImage(im,0,0);return ctx.getImageData(0,0,1,1).data[3]===0;
  })));
  await shot('paper-'+scheme);
 }
 await page.locator('.result-highlights').scrollIntoViewIfNeeded();await shot('highlights');
 await page.emulateMedia({reducedMotion:'reduce'});await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
 await page.waitForFunction(()=>!document.querySelector("[data-hero][data-scrub]"));
 assert.equal(await page.locator('[data-hero][data-scrub]').count(),0);await shot('reduced');
 assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
 await page.close();
 console.log('Verified title, art, paper resources, qualifiers, highlights and reduced motion at '+w+'px');
}
}finally{await browser.close()}
