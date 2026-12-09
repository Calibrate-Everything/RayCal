import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.SITE_URL??'http://127.0.0.1:8769/RayCal/';
const browser=await chromium.launch();
try {
 for (const width of [390,1440]) {
  const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
  const downloads=[];page.on('request',r=>downloads.push(r.url()));
  await page.goto(url,{waitUntil:'networkidle'});
  assert.equal(await page.locator('main > section').first().getAttribute('id'),'video');
  assert.equal(await page.getByRole('heading',{name:'Narrated Overview',exact:true}).count(),0);
  assert.equal(await page.getByText(/one scene, sixteen cameras|watch a recorded optimization/i).count(),0);
  assert.equal(await page.locator('#video video').count(),1);
  assert.equal(await page.locator('main > #viser, main > #sphere, main > #qualitative').count(),0);
  assert.equal(await page.locator('#explorer').count(),1);
  assert.deepEqual(await page.locator('#section-links a').evaluateAll(a=>a.map(x=>x.hash.slice(1))),await page.locator('main>section[id]').evaluateAll(a=>a.map(x=>x.id)));
  assert.equal(downloads.some(u=>/\.mp4(?:\?|$)/.test(u)),false);
  const progress=page.locator('.reading-progress i');
  // The gradient keeps its viewport-wide coordinate space even halfway through a read.
  for(const fraction of [0,.25,.5,1,.25,0]){
   await page.evaluate(f=>window.scrollTo({top:f*(document.documentElement.scrollHeight-innerHeight),behavior:'instant'}),fraction);
   await page.waitForFunction(f=>{
    const bar=document.querySelector('.reading-progress i'), style=getComputedStyle(bar);
    const right=Number(/inset\(0px ([-.\d]+)%/.exec(style.clipPath)?.[1]);
    return style.transform==='none' && Math.abs(bar.getBoundingClientRect().width-innerWidth)<1
     && Math.abs(right-(1-f)*100)<1;
   },fraction);
  }
  assert.ok(await progress.isVisible());
  await page.close();
  console.log('Page order, duplicate removal, no autoplay and reading progress verified at '+width+'px');
 }
} finally { await browser.close(); }
