import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';

const url=process.env.SITE_URL||'http://127.0.0.1:8769/RayCal/';
const screenshots=process.env.RAIL_SCREENSHOTS;
if(screenshots) await mkdir(screenshots,{recursive:true});

for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  try {
    for(const mobile of [false,true]){
      const viewport=mobile?{width:390,height:844}:{width:1440,height:900};
      const page=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,
        deviceScaleFactor:mobile?2:1,reducedMotion:'reduce'});
      const posterPaths=new Set(), requested=new Set(), videos=[];
      await page.route('**/media/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        if(path.endsWith('.mp4')) videos.push(path);
        const stem=path.replace(/-\d+\.webp$/,'');
        if(path!==stem && posterPaths.has(stem)){
          requested.add(stem);
          // Slow cold responses let us distinguish starting a request early
          // from merely loading an image sometime after the card is centered.
          await new Promise(resolve=>setTimeout(resolve,420));
        }
        await route.continue();
      });
      await page.goto(url,{waitUntil:'domcontentloaded'});
      for(const path of await page.locator('.filmstrip .slide img[data-src]').evaluateAll(imgs=>
        imgs.map(img=>new URL(img.dataset.src,document.baseURI).pathname.replace(/-\d+\.webp$/,''))))
        posterPaths.add(path);
      await page.waitForSelector('.rail-guard',{state:'attached'});
      assert.equal(await page.locator('.filmstrip img[srcset]').count(),0,'Offscreen rails must keep their poster sources deferred');
      assert.equal(requested.size,0,'No rail posters should be requested on arrival');

      for(const section of ['demos','wild']){
        const root=page.locator('#'+section), track=root.locator('.rail'), slides=track.locator('.slide');
        const n=await slides.count();
        const poster=async i=>slides.nth(i).locator('img').evaluate(img=>
          new URL(img.dataset.src,document.baseURI).pathname.replace(/-\d+\.webp$/,''));
        async function checkView(i) {
          await page.waitForFunction(({section,i})=>{
            const root=document.getElementById(section), rail=root.querySelector('.rail');
            const r=rail.getBoundingClientRect(), slide=rail.querySelectorAll('.slide')[i].getBoundingClientRect();
            return root.querySelectorAll('.dot')[i].getAttribute('aria-current')==='true' &&
              Math.abs((slide.left+slide.right-r.left-r.right)/2)<=1;
          },{section,i});
          await page.waitForFunction(section=>{
            const rail=document.querySelector('#'+section+' .rail'), r=rail.getBoundingClientRect();
            const visible=[...rail.children].filter(slot=>{
              const box=slot.getBoundingClientRect();
              return box.left<r.right-1 && box.right>r.left+1;
            });
            return visible.length>=3 && visible.every(slot=>{
              const img=slot.querySelector('img');
              return img.complete && img.naturalWidth>0 &&
                img.getBoundingClientRect().width>=slot.getBoundingClientRect().width-1;
            });
          },section);
        }
        await root.evaluate(root=>{
          const r=root.querySelector('.rail').getBoundingClientRect();
          // Stop before the poster frames have entered the actual viewport.
          window.scrollBy({top:r.top-innerHeight-100,behavior:'instant'});
        });
        const initial=[n-2,n-1,0,1,2];
        const earlyPaths=await Promise.all(initial.map(poster));
        await expectPoll(()=>earlyPaths.every(path=>requested.has(path)),section+' initial neighborhood did not start before entering the viewport');
        assert.ok((await track.boundingBox()).y>viewport.height);
        assert.equal(await slides.locator('img[srcset]').count(),initial.length,'Unrelated posters in a nearby rail must remain deferred');

        await root.evaluate(el=>el.scrollIntoView({behavior:'instant'}));
        await checkView(0);
        if(screenshots) await page.screenshot({path:join(screenshots,`${engine.name()}-${mobile?'mobile':'desktop'}-${section}-initial.png`)});

        // Keyboard stepping targets the same code as arrows (including mobile,
        // where arrow buttons are hidden). Exercise both seam directions.
        await track.focus();
        await page.keyboard.press('ArrowRight'); await checkView(1);
        await page.keyboard.press('ArrowLeft'); await checkView(0);
        await page.keyboard.press('ArrowLeft'); await checkView(n-1);
        if(screenshots) await page.screenshot({path:join(screenshots,`${engine.name()}-${mobile?'mobile':'desktop'}-${section}-wrapped.png`)});
        await page.keyboard.press('ArrowRight'); await checkView(0);
        console.log(`${engine.name()} ${viewport.width}px #${section}: lookahead, steps and both seams decoded`);
      }
      assert.deepEqual(videos,[],'Poster preparation must not fetch movies');
      await page.close();
    }
  } finally { await browser.close() }
}

async function expectPoll(check,message){
  const end=Date.now()+3000;
  do {
    if(check()) return;
    await new Promise(resolve=>setTimeout(resolve,50));
  } while(Date.now()<end);
  assert.fail(message);
}
