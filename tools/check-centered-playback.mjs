import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch();
try{for(const w of [390,1440]){
 const p=await browser.newPage({viewport:{width:w,height:844},hasTouch:w===390});
 const requests=[];p.on('request',r=>{if(/\.(?:mp4|m3u8|m4s)(?:\?|$)|\/_astro\/hls[.-]/.test(r.url()))requests.push(r.url())});
 await p.goto(process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/');
 await p.waitForTimeout(400);assert.ok(!requests.some(x=>/\/media\/hls\/|\/_astro\/hls[.-]|dist-|wild-/.test(x)));
 for(const s of ['#demos','#wild']){
   const clip=p.locator(s+' .clip').nth(1);await clip.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   for(const i of [1,2]){
    if(i===2)await p.locator(s+' video').nth(1).evaluate(v=>{v.currentTime=v.duration-.2});
    await p.waitForFunction(({s,i})=>{const v=document.querySelectorAll(s+' video')[i];return v.currentTime>.1 && !v.paused && v.muted && document.querySelectorAll('.rail video[src]').length===1},{s,i},{timeout:6000});
   }
   assert.equal(await p.locator(s+' .dot[aria-current=true]').getAttribute('aria-label').then(x=>x.startsWith('Show 3:')),true);
   const last=await p.locator(s+' .dot').count()-1;
   await p.locator(s+' .dot').last().click();
   await p.waitForFunction(({s,last})=>{const v=document.querySelectorAll(s+' video')[last];return !v.paused && v.currentTime>0},{s,last},{timeout:6000});
   await p.locator(s+' video').nth(last).evaluate(v=>{v.currentTime=v.duration-.2});
   await p.waitForFunction(s=>{const v=document.querySelector(s+' video');return !v.paused && v.currentTime>0 && document.querySelector(s+' .dot').hasAttribute('aria-current') && document.querySelectorAll('.rail video[src]').length===1},s,{timeout:6000});
   await p.locator(s+' video').nth(0).evaluate(v=>v.pause());await p.waitForTimeout(350);assert.ok(await p.locator(s+' video').nth(0).evaluate(v=>v.paused));
 }
 await p.locator('#citation').evaluate(e=>e.scrollIntoView({behavior:'instant'}));await p.waitForTimeout(400);assert.equal(await p.locator('.rail video[src]').count(),0);
 console.log(w,'px: both rails played center in mute, respected pause, released sources offscreen');await p.close();
}}finally{await browser.close()}
