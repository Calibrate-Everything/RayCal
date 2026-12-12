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
  if(width<=920)await page.locator('.section-nav .menu').click();
  const before=page.url();
  const [tab]=await Promise.all([page.waitForEvent('popup'),page.locator('#section-links a[href="#'+id+'"]').click()]);
  await tab.waitForURL(u=>u.hash==='#'+id);
  await tab.waitForLoadState('load');
  assert.equal(page.url(),before);
  assert.equal(await tab.evaluate(()=>window.opener===null),true);
  await tab.waitForTimeout(150);
  const box=await tab.evaluate((id)=>{
   const s=document.getElementById(id),r=s.getBoundingClientRect(),n=document.querySelector('.section-nav').getBoundingClientRect();
   return [Math.round(r.top-n.bottom),Math.round(innerHeight-r.bottom),document.body.scrollWidth-innerWidth];
  },id);
  await tab.close();
  if(id==='citation'){assert.ok(box[0]>=-2&&box[1]>=-2&&!box[2],'compact citation must be visible');continue}
  // A section is now content-sized; its bottom need not coincide with the viewport.
  if(box[0]<-2||box[2]!==0)problems.push([id,...box]);
 }
 console.log(width+'×'+height,problems.length?JSON.stringify(problems):'all anchors reachable without horizontal overflow');
 if(problems.length)process.exitCode=1;
 await page.close();
}
} finally {await browser.close()}
