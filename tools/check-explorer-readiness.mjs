// Hold the last panel longer than the entire still interval. Neither video
// nor still cases may spend their viewing budget on the network.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage();
  let release, seen;
  const gate=new Promise(resolve=>{release=resolve;});
  const held=new Promise(resolve=>{seen=resolve;});
  await page.route('**/explorer/spheres/pinhole.bin',async route=>{seen();await gate;await route.continue();});
  await page.goto(process.env.SITE_URL||'http://127.0.0.1:4397/RayCal/',{waitUntil:'domcontentloaded'});
  const panels=page.locator('[data-ex=panels]'),count=page.locator('[data-ex=count]');
  await panels.scrollIntoViewIfNeeded();
  await held;
  await page.waitForTimeout(700);
  assert.equal(await panels.locator('video').evaluate(v=>v.currentTime),0);
  release();
  await page.waitForFunction(()=>document.querySelector('#explorer video')?.currentTime>.05);
  let resume, notified;
  const hold=new Promise(resolve=>{resume=resolve;});
  const requested=new Promise(resolve=>{notified=resolve;});
  await page.route('**/fisheye-support.webp',async route=>{notified();await hold;await route.continue();});
  await page.locator('[data-ex=next]').click();await requested;
  await page.waitForTimeout(8300);
  assert.equal(await count.textContent(),'2 / 56');
  assert.equal(await page.locator('[data-ex=clock]').evaluate(e=>Number(e.style.getPropertyValue('--elapsed'))),0);
  resume();
  await page.waitForFunction(()=>Number(document.querySelector('[data-ex=clock]').style.getPropertyValue('--elapsed'))>.02);
  await page.waitForFunction(()=>document.querySelector('[data-ex=count]').textContent==='3 / 56');
  console.log('Slow sphere holds video at frame zero; slow support holds still for >8s, then normal advancement resumes.');
} finally {await browser.close();}
