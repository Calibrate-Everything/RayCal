import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url=process.env.SITE_URL ?? 'http://127.0.0.1:8769/RayCal/';
const browser=await chromium.launch();
try {
  for(const [width,height,scheme] of [[320,568,'light'],[390,844,'dark'],[768,1024,'light'],[844,390,'dark'],[1440,900,'light']]){
    const page=await browser.newPage({viewport:{width,height},colorScheme:scheme,reducedMotion:'reduce'});
    await page.goto(url,{waitUntil:'domcontentloaded'});
    const root=page.locator('#results');
    const tabs=root.getByRole('tab');
    const captions=new Set();
    for(let i=0;i<4;i++){
      await tabs.nth(i).click();
      const panel=root.getByRole('tabpanel');
      assert.equal(await panel.count(),1);
      assert.equal(await panel.locator('.quant-row').count(),[9,10,10,7][i]);
      assert.equal(await panel.locator('.quant-track b').count(),[18,18,20,14][i]);
      assert.equal(await panel.locator('.quant-value').count(),[18,20,20,14][i]);
      assert.equal(await root.locator('h2').evaluate(el=>getComputedStyle(el).textAlign),'center');
      assert.doesNotMatch(await panel.innerText(), /panorama/i);
      const names = await panel.locator('.quant-label strong').allTextContents();
      assert.ok(names.every(n => !/ · [a-z]|-axis|pure rotation/.test(n)));
      const pictures = panel.locator('.quant-label img');
      assert.equal(await pictures.count(),[9,10,10,7][i]);
      assert.equal(await panel.locator('canvas').count(),0);
      {
        const items = await pictures.evaluateAll(async imgs => Promise.all(imgs.map(async img => {
          img.loading='eager'; await img.decode();
          const box=img.getBoundingClientRect(), row=img.closest('li').getBoundingClientRect();
          return {src:img.currentSrc, alt:img.alt, fits:box.width>=30 && box.height>=24 && box.left>=row.left-1 && box.bottom<=row.bottom+1};
        })));
        assert.equal(new Set(items.map(x=>x.src)).size,items.length);
        assert.ok(items.every(x=>x.fits && x.alt.length>20));
      }
      const plot=panel.locator('.quant-data');
      assert.ok(await plot.evaluate(el=>el.clientHeight>=60 && getComputedStyle(el.querySelector('.quant-value')).userSelect!=='none'));
      await plot.evaluate(el=>{el.scrollTop=el.scrollHeight;});
      assert.ok(await plot.evaluate(el=>el.querySelector('li:last-child').getBoundingClientRect().bottom<=el.getBoundingClientRect().bottom+2));
      const c=await panel.locator('figcaption').innerText();
      assert.doesNotMatch(c,/(?:table|fig(?:ure)?\.?)\s*\d/i);
      captions.add(c);
      const g=await panel.evaluate(el=>{
        const d=el.querySelector('.quant-data'), t=d.getBoundingClientRect(), c=el.querySelector('figcaption').getBoundingClientRect(), h=document.querySelector('#quant-title').getBoundingClientRect();
        return {x:t.left,right:t.right,w:d.clientWidth,sw:d.scrollWidth,below:c.top>=d.getBoundingClientRect().bottom,span:c.bottom-h.top};
      });
      assert.ok(g.x>=0 && g.right<=width+1 && g.w>=g.sw-1 && g.below,JSON.stringify(g));
      assert.ok(await plot.evaluate(el=>el.scrollHeight<=el.clientHeight+1),'Rows expand naturally without a nested vertical scroller');
      assert.equal(await plot.locator('.quant-row').first().evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');
      assert.match(await panel.locator('.quant-key strong').innerText(), /Angular Error/);
      const geometry=await plot.evaluate(el=>{
        const bounds=el.querySelector('.quant-plot').getBoundingClientRect();
        const ticks=Array.from(el.querySelectorAll('.ticks span'),n=>n.getBoundingClientRect());
        const guides=Array.from(el.querySelectorAll('.guide'),n=>n.getBoundingClientRect());
        const marks=Array.from(el.querySelectorAll('.quant-track b'),bar=>{
          const b=bar.getBoundingClientRect(),label=bar.nextElementSibling,r=label.getBoundingClientRect();
          return {gap:r.left-b.right, inBounds:r.right<=bounds.right+1 && label.scrollWidth<=label.clientWidth+1,
            fill:getComputedStyle(bar).backgroundImage};
        });
        return {axes:guides.length===ticks.length && guides.every((g,j)=>Math.abs(g.left-(ticks[j].left+ticks[j].width/2))<1 && Math.abs(g.height-bounds.height)<1),marks};
      });
      assert.ok(geometry.axes,'Tick centers align with full-height guides');
      assert.ok(geometry.marks.every(m=>m.inBounds && m.gap>=4 && m.gap<=8 && m.fill.includes('linear-gradient')),JSON.stringify(geometry.marks));
      if(i===2){
        const labels=await panel.locator('.quant-value').allInnerTexts();
        assert.ok(labels.every((s,j)=>s.startsWith(j%2?'No ITA:':'No PR:')));
        assert.equal(labels[7],'No ITA: −0.05°');
      }
    }
    assert.equal(captions.size,4);
    await tabs.last().press('ArrowRight');
    assert.equal(await tabs.first().getAttribute('aria-selected'),'true');
    await tabs.first().press('End');
    assert.equal(await tabs.last().getAttribute('aria-selected'),'true');
    console.log(`PASS ${width}×${height} ${scheme}: all results, captions, keyboard, natural chart height`);
    await page.close();
  }
  const animated=await browser.newPage({reducedMotion:'no-preference'});
  await animated.goto(url,{waitUntil:'domcontentloaded'});
  const root=animated.locator('#results'),panel=root.getByRole('tabpanel');
  await root.getByRole('tab',{name:'Feedback Ablation'}).click();
  await root.locator('.quant.in-view').waitFor();
  const bars=await panel.locator('.quant-track b').evaluateAll(els=>els.map(el=>({
    origin:getComputedStyle(el).transformOrigin.split(' ')[0],
    right:el.style.getPropertyValue('--bar-origin')==='right',
    width:el.offsetWidth,name:getComputedStyle(el).animationName,
    duration:parseFloat(getComputedStyle(el).animationDuration)
  })));
  assert.ok(bars.some(b=>b.right && b.width>0));
  for(const b of bars){
    assert.match(b.name,/quant-grow/);
    assert.ok(Math.abs(parseFloat(b.origin)-(b.right?b.width:0))<=1);
  }
  const [short,long]=[...bars].sort((a,b)=>a.width-b.width).filter((_,i,a)=>i===0||i===a.length-1);
  assert.ok(long.duration>short.duration);
  // Sample each pair halfway through its own playback, not just the end frame.
  const gaps=await panel.locator('.quant-track').evaluateAll(tracks=>tracks.map(track=>{
    const [bar,label]=track.children;
    for(const n of [bar,label]){ const [a]=n.getAnimations(); a.pause(); a.currentTime=a.effect.getTiming().duration/2; }
    return label.getBoundingClientRect().left-bar.getBoundingClientRect().right;
  }));
  assert.ok(gaps.every(g=>g>=4 && g<=8),'Labels stay adjacent while bars grow');
  await animated.close();
} finally { await browser.close(); }
