import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser = await chromium.launch();
try {
for (const [width,height] of [[390,844],[1440,900],[1366,768],[1024,650]]) {
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
 await page.goto(process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/',{waitUntil:'networkidle'});
 const ids=await page.locator('main > section[id]').evaluateAll(nodes=>nodes.map(n=>n.id));
 const targets=await page.locator('#section-links a').evaluateAll(nodes=>nodes.map(n=>n.hash.slice(1)));
 assert.deepEqual(targets,ids);
 const problems=[];
 for (const id of targets){
  if(await page.locator('.section-nav .menu').isVisible())await page.locator('.section-nav .menu').click();
  await page.locator('#section-links a[href="#'+id+'"]').click();
  await page.waitForURL(u=>u.hash==='#'+id);
  assert.equal(page.context().pages().length,1);
  await page.waitForTimeout(150);
  const box=await page.evaluate((id)=>{
   const s=document.getElementById(id),r=s.getBoundingClientRect(),n=document.querySelector('.section-nav').getBoundingClientRect();
   return [Math.round(r.top-n.bottom),Math.round(innerHeight-r.bottom),document.body.scrollWidth-innerWidth];
  },id);
  if(id==='citation'){assert.ok(box[0]>=-2&&box[1]>=-2&&!box[2],'compact citation must be visible');continue}
  // A section is now content-sized; its bottom need not coincide with the viewport.
  if(box[0]<-2||box[2]!==0)problems.push([id,...box]);
 }
 console.log(width+'×'+height,problems.length?JSON.stringify(problems):'all anchors reachable without horizontal overflow');
 if(problems.length)process.exitCode=1;
 if(width===1440){
  const source=page.url();
  // Verify popup routing without making CI depend on arXiv.
  await page.context().route('https://arxiv.org/**',route=>route.fulfill({body:'External destination'}));
  const [external]=await Promise.all([page.waitForEvent('popup'),page.locator('#paper .actions a[href^="https://arxiv.org/"]').click()]);
  await external.waitForURL('https://arxiv.org/abs/**'); assert.equal(page.url(),source);
  assert.equal(await external.evaluate(()=>window.opener===null),true); await external.close();
  await page.locator('footer a[href$="credits/media.txt"]:visible').first().click();
  await page.waitForURL('**/credits/media.txt'); assert.equal(page.context().pages().length,1);
 }
 await page.close();
}
} finally {await browser.close()}
