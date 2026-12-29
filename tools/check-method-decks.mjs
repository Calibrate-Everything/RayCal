import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try{
 for(const width of [1280,390]){
  const p=await browser.newPage({viewport:{width,height:920}});const errors=[];
  p.on('pageerror',err=>errors.push(err.message));await p.goto(base);
  const open=async id=>{await p.locator('[data-stage="'+id+'"]').evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));const panel=p.locator('[data-detail="'+id+'"]');await panel.scrollIntoViewIfNeeded();return panel;};
  const playing=deck=>p.waitForFunction(el=>{let v=el.querySelector('video');return v&&!v.paused&&v.currentTime>.05;},deck);
  for(const id of ['input','frontend','output']){
   const panel=await open(id),d=panel.locator('[data-media-deck]'),el=await d.elementHandle();
   await d.scrollIntoViewIfNeeded();await playing(el);
   assert.equal(await d.locator('.md-sheet button,.md-sheet .md-label,.md-sheet .md-nav').count(),0);
   const geometry=await d.evaluate(e=>{
    const bottom=e.querySelector('.md-stack').getBoundingClientRect().bottom;
    const footer=e.querySelector('.md-footer');
    return {gap:Math.min(...[...footer.querySelectorAll('button,.md-label')].map(b=>b.getBoundingClientRect().top))-bottom,
      bg:getComputedStyle(footer).backgroundColor,shadow:getComputedStyle(footer).boxShadow};
   });
   assert(geometry.gap>=8);assert.equal(geometry.bg,'rgba(0, 0, 0, 0)');assert.equal(geometry.shadow,'none');
   if(id!=='output')assert(await d.locator('video').evaluate(v=>v.controls));
   if(id==='frontend'){
    // RoMa v2 tracks are drawn on a canvas; the switch hides only the video layer.
    const sw=panel.getByRole('switch',{name:'Video background'}),face=d.locator('[data-front=true] .md-tracks');
    await face.locator('canvas.md-track-canvas').waitFor();assert.equal(await sw.getAttribute('aria-checked'),'true');
    await sw.click();assert.equal(await face.getAttribute('data-backdrop'),'none');assert.equal(await sw.getAttribute('aria-checked'),'false');
    await sw.click();assert.equal(await face.getAttribute('data-backdrop'),'video');
   }
   const order=()=>d.locator('[data-front=true]').getAttribute('data-sheet');
   const first=await order();
   await d.locator('video').evaluate(v=>{v.currentTime=v.duration-.15;});
   await p.waitForFunction(({el,first})=>el.querySelector('[data-front=true]').dataset.sheet!==first,{el,first});
   await playing(el);await d.getByRole('button',{name:'Pause automatic playback'}).click();
   const t=await d.locator('video').evaluate(v=>v.currentTime);await p.waitForTimeout(450);assert.equal(await d.locator('video').evaluate(v=>v.currentTime),t);
   for(const [i,c] of ['fisheye','erp','c019'].entries()){
    const b=d.locator('.md-dot').nth(i);await b.click();
    await p.waitForFunction(({el,c})=>el.querySelector('[data-front=true]').dataset.sheet===c,{el,c});await p.waitForTimeout(470);
    assert.equal(await b.getAttribute('aria-current'),'true');
    assert(await p.evaluate(c=>[...document.querySelectorAll('[data-media-deck]:not(astro-island[ssr] *) [data-front=true]')].every(el=>el.dataset.sheet===c),c));
    assert.equal((await d.innerText()).includes('c019'),false);
    assert(await d.locator('video').evaluate(v=>v.paused));
    if(id==='output'){
     await d.locator('[data-ray-field="'+c+'-reference.i16"]').waitFor();
     assert((await d.innerText()).includes('not an estimate'));
     if(i===0){
      await d.getByRole('button',{name:'Enter fullscreen'}).click();
      await p.waitForFunction(()=>document.fullscreenElement?.querySelector('.sphere-tools')||document.querySelector('.sphere-expanded .sphere-tools'));
      await p.getByRole('button',{name:'Exit fullscreen'}).click();
      await d.locator('[data-sphere-tools-host] [aria-label="Enter fullscreen"]').waitFor();
     }
     assert((await d.locator('video').getAttribute('src')).endsWith(c+'-input.mp4'));
    }
    const box=await d.locator(id==='output'?'canvas':'video').boundingBox();
    assert(Math.abs(box.width/box.height-(id==='output'||c!=='erp'?1:2))<.02);
   }
   await d.getByRole('button',{name:'Resume automatic playback'}).click();await playing(el);
  }
  const initial=await open('initial');await initial.locator('.rf-story .mrm-bank').waitFor();
  await initial.getByRole('button',{name:/ERP, 90 degree/}).click();
  await initial.locator('[data-ray-field="cylindrical-90.i16"]').waitFor();
  assert.equal(await initial.getByRole('button',{name:'Reset view'}).count(),1);
  assert.deepEqual(errors,[]);await p.close();
  console.log(width,'px: all three decks advance on video end, pause/resume, manual dots, clip/field identity, intrinsic ratios and story-side ERP selector.');
 }
 // A failed movie leaves its source poster in place: the still timer takes over.
 const p=await browser.newPage();
 await p.route('**/*-input.mp4',r=>r.abort());await p.goto(base);
 await p.locator('[data-stage=input]').evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));
 const d=p.locator('[data-media-deck=input]');await d.scrollIntoViewIfNeeded();await d.getByText('Video unavailable.').waitFor();
 await p.waitForFunction(()=>Number(document.querySelector('[data-media-deck=input]').style.getPropertyValue('--progress'))>.03);
 await d.getByRole('button',{name:'Pause automatic playback'}).click();
 const elapsed=()=>d.evaluate(e=>Number(e.style.getPropertyValue('--progress')));
 const held=await elapsed();await p.waitForTimeout(400);assert.equal(await elapsed(),held);
 await d.getByRole('button',{name:'Resume automatic playback'}).click();
 await p.waitForFunction(()=>document.querySelector('[data-media-deck=input] [data-front=true]').dataset.sheet==='erp',null,{timeout:8500});
 console.log('Poster-only slide: timed progress, pause/resume and advance.');
}finally{await browser.close();}
