import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.SITE_URL||'http://127.0.0.1:4321/RayCal/#ray-map';
for (const engine of [webkit,chromium]){
 const b=await engine.launch(engine===chromium?{args:['--enable-unsafe-swiftshader']}:{});try{
 const page=await b.newPage({hasTouch:true,viewport:{width:1000,height:780},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&/shader|program/i.test(m.text()))errors.push(m.text())});
 const cdp=engine===chromium?await page.context().newCDPSession(page):null;
 await page.addInitScript(()=>{
 const p=WebGL2RenderingContext.prototype, get=p.getUniformLocation,set=p.uniformMatrix3fv,watched=new WeakSet();
 p.getUniformLocation=function(pg,n){const u=get.call(this,pg,n);if(u&&n==='pose')watched.add(u);return u};
 p.uniformMatrix3fv=function(u,t,m,...rest){if(watched.has(u)&&this.canvas.closest('[data-viewport=capture]'))window.R=Array.from(m);return set.call(this,u,t,m,...rest)};
 });await page.goto(url,{waitUntil:'domcontentloaded'});const a=page.locator('.atlas'),r=a.locator('[data-viewport=capture]');
 await a.scrollIntoViewIfNeeded();await page.waitForSelector('.atlas[data-ready]');await page.waitForFunction(()=>window.R?.length);
 await r.evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:-60,bubbles:true,cancelable:true})));
 for(let k=0;k<4;k++){await a.locator('.dot').nth(k).click();await page.waitForSelector('.atlas[data-current="'+k+'"][data-phase=steady]');await r.scrollIntoViewIfNeeded();
 const box=await r.boundingBox(),xy=(x,y)=>[box.x+x*box.width,box.y+y*box.height];
 const world=()=>page.evaluate(()=>{const t=document.querySelector('[data-readout]').textContent.match(/= \(([-.\d]+), ([-.\d]+), ([-.\d]+)\)/);if(!t)throw Error(document.querySelector('[data-readout]').textContent);const [x,y,z]=[+t[2],+t[3],+t[1]],m=window.R;return [0,1,2].map(j=>m[j]*x+m[j+3]*y+m[j+6]*z)});
 await page.mouse.move(...xy(k===3?.64:.48,.5));await page.waitForTimeout(110);const init=await world();const touch=cdp&&k%2;const send=(type,at=[])=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:at.length?[{x:at[0],y:at[1]}]:[]});if(touch)await send('touchStart',xy(k===3?.64:.48,.5));else await page.mouse.down();
 let max=0;for (const [x,y] of (k===3?[[.65,.55],[.63,.60],[.57,.65],[.51,.68]]:[[.52,.53],[.57,.56],[.62,.55],[.65,.53]])){
 if(touch)await send('touchMove',xy(x,y));else await page.mouse.move(...xy(x,y),{steps:4});await page.waitForTimeout(150);const w=await world();max=Math.max(max,Math.hypot(...w.map((v,j)=>v-init[j])));}
 if(touch)await send('touchEnd');else await page.mouse.up();assert(max<.022,`case ${k} world error ${max} (two-decimal displayed directions)`);console.log(engine.name(),k,'world lock',max);}
 // Observe the actual capture shader while transitioning mid-sweep.
 await page.emulateMedia({reducedMotion:'no-preference'});await a.locator('[data-play]').click();await page.waitForTimeout(1150);
 await page.evaluate(()=>{window.samples=[];function take(t){window.samples.push([t,[...window.R],document.querySelector('.atlas').dataset.phase]);if(window.samples.length<500)window.rr=requestAnimationFrame(take)}window.rr=requestAnimationFrame(take)});
 await a.locator('.dot').nth(0).click();await page.waitForSelector('.atlas[data-current="0"][data-phase=steady]');await page.waitForTimeout(300);
 const report=await page.evaluate(()=>{cancelAnimationFrame(window.rr);let s=window.samples,changed=0,steps=[];for(let i=1;i<s.length;i++){let [t,r,phase]=s[i],[u,q,prev]=s[i-1];if(![phase,prev].includes('transition'))continue;const d=Math.max(...r.map((x,j)=>Math.abs(x-q[j])));if(d>1e-5)changed++;steps.push({dt:t-u,d});}return {changed,maxDelta:Math.max(...steps.map(s=>s.d)),maxGap:Math.max(...steps.map(s=>s.dt))}});console.log(engine.name(),report);assert(report.changed>2&&report.maxDelta<.25);assert.deepEqual(errors,[]);
 }finally{await b.close()}
}
