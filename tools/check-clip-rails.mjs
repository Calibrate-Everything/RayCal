import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/';
const browser=await chromium.launch();
try {
  for(const mobile of [true,false]){
    const width=mobile?390:1440;
    const page=await browser.newPage({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
    const cdp=await page.context().newCDPSession(page);
    const mediaRequests=[];
    page.on('request',r=>{if(/\.(?:mp4|m3u8|m4s)(?:[?#]|$)|\/_astro\/hls[.-]/.test(r.url()))mediaRequests.push(r.url())});
    await page.goto(url);
    for(const section of ['#demos','#wild']){
      const strip=page.locator(section+' .filmstrip'), track=strip.locator('.rail');
      const dots=strip.locator('.dot'), last=await dots.count()-1;
      const evidence=[];
      async function centered(expected,action){
        await page.waitForFunction(({section,expected})=>{
          const strip=document.querySelector(section+' .filmstrip');
          const s=strip.querySelectorAll('.slide')[expected].getBoundingClientRect();
          const t=strip.querySelector('.rail').getBoundingClientRect();
          return strip.querySelectorAll('.dot')[expected].hasAttribute('aria-current') &&
            Math.abs((s.left+s.right-t.left-t.right)/2)<=1;
        },{section,expected},{timeout:4500});
        // Check geometry again after native momentum/snap and scrollend debounce.
        await page.waitForTimeout(220);
        const info=await strip.evaluate((el,i)=>{
          const box=el.querySelectorAll('.slide')[i].getBoundingClientRect();
          return {delta:(box.left+box.right-document.documentElement.clientWidth)/2,
            index:[...el.querySelectorAll('.dot')].findIndex(d=>d.hasAttribute('aria-current')),
            prev:el.querySelector('[data-prev]').disabled,next:el.querySelector('[data-next]').disabled};
        },expected);
        assert.ok(Math.abs(info.delta)<=1,JSON.stringify(info)); assert.equal(info.index,expected);
        assert.equal(info.prev,false); assert.equal(info.next,false);
        evidence.push([action,expected,info.delta]);
      }
      async function gesture(direction){
        await track.scrollIntoViewIfNeeded();
        const box=await track.boundingBox(), y=Math.max(85,Math.min(650,box.y+box.height*.45));
        const cardWidth=(await strip.locator('.slide').first().boundingBox()).width;
        const x=width*(direction>0?.78:.22), dx=-direction*cardWidth*.72;
        if(mobile){
          const input=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
          await input('touchStart',[{x,y}]);
          for(let step=1;step<=12;step++){
            await input('touchMove',[{x:x+dx*step/12,y}]); await page.waitForTimeout(24);
          }
          await page.waitForTimeout(110); await input('touchEnd',[]);
        }else{
          await page.mouse.move(x,y); await page.mouse.down();
          await page.mouse.move(x+dx,y,{steps:18}); await page.mouse.up();
        }
      }
      await centered(0,'initial');
      await dots.first().click(); await centered(0,'first');
      await gesture(-1); await centered(last,'first to last');
      await gesture(1); await centered(0,'forward across seam');
      await gesture(1); await centered(1,'forward gesture');
      await dots.last().click(); await centered(last,'last');
      await gesture(1); await centered(0,'last to first');
      await gesture(-1); await centered(last,'backward across seam');
      await gesture(-1); await centered(last-1,'backward gesture');
      if(!mobile){
        await strip.locator('[data-next]').click(); await centered(last,'next arrow');
        await strip.locator('[data-prev]').click(); await centered(last-1,'previous arrow');
        await track.focus(); await page.keyboard.press('Home'); await centered(0,'keyboard Home');
        const box=await track.boundingBox(); await page.mouse.move(width/2,box.y+box.height*.45);
        await page.mouse.wheel((await strip.locator('.slide').first().boundingBox()).width*.8,0); await centered(1,'horizontal wheel');
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      console.log(JSON.stringify({width,section,slides:last+1,evidence}));
    }
    assert.deepEqual(mediaRequests,[],'A gesture played/downloaded a movie');
    await page.close();
  }
  // Exercise the same shipped component with alternate consumer settings.
  for (const [width,height,n,cyclic] of [[1366,768,2,true],[1024,650,3,false],[1024,650,1,false]]) {
    const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
    await page.route(url,async route=>{
      const response=await route.fetch();
      const fixture=`<script>for(const f of document.querySelectorAll('.filmstrip')){
        f.dataset.cyclic='${cyclic}'; for(const q of ['.dot','.slide']) [...f.querySelectorAll(q)].slice(${n}).forEach(e=>e.remove());
      }</script>`;
      await route.fulfill({response,body:(await response.text()).replace('</body>',fixture+'</body>')});
    });
    await page.goto(url);
    const root=page.locator('#demos'),rail=root.locator('.rail');
    await root.evaluate(e=>e.scrollIntoView({behavior:'instant'}));
    const layout=await root.evaluate(e=>({top:e.querySelector('h2').getBoundingClientRect().top,
      nav:document.querySelector('nav').getBoundingClientRect().bottom,bottom:e.querySelector('.caption').getBoundingClientRect().bottom}));
    assert.ok(layout.top>=layout.nav && layout.bottom<=height,JSON.stringify(layout));
    assert.equal(await rail.locator('video').count(),n);
    assert.equal(await rail.locator('.rail-guard:not([inert]), .rail-guard video, .rail-guard button').count(),0);
    const prev=root.locator('[data-prev]'),next=root.locator('[data-next]');
    await root.locator('.dot').first().click();
    assert.equal(await prev.isDisabled(),!cyclic);assert.equal(await next.isDisabled(),n===1);
    await rail.focus();await page.keyboard.press('End');await page.waitForTimeout(250);
    assert.equal(await next.isDisabled(),!cyclic);
    if(cyclic){
      await page.keyboard.press('ArrowRight');await page.waitForTimeout(250);
      assert.equal(await root.locator('.dot').first().getAttribute('aria-current'),'true');
      await page.keyboard.press('ArrowLeft');await page.waitForTimeout(250);
      assert.equal(await root.locator('.dot').last().getAttribute('aria-current'),'true');
    }
    console.log(JSON.stringify({width,height,n,cyclic,layout}));await page.close();
  }
} finally { await browser.close() }
