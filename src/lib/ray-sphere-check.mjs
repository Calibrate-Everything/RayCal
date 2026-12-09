// Build + serve the page first. Usage: node src/lib/ray-sphere-check.mjs URL TEMP_DIR
// The screenshots and first decoded frames can also be checked against native endpoints.
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const [url,dir]=process.argv.slice(2);
if(!url||!dir) throw Error('Expected served project URL and temporary screenshot directory');
await mkdir(dir,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:1300,height:900},reducedMotion:'reduce'});
  const requests=[];page.on('request',r=>requests.push(r.url()));await page.goto(url);
  assert(!requests.some(u=>/\/sphere\/.*\.(i16|mp4)$/.test(u)),'no initial geometry or movie fetch');
  const view=page.locator('[data-ray-sphere]'),stage=view.locator('[data-stage]'),play=view.locator('[data-play]');
  await view.scrollIntoViewIfNeeded();
  await page.addStyleTag({content:'.rs-tag,.rs-hint,.sphere-tools{visibility:hidden}'});
  for(const key of ['archviz','replica']){
    await view.locator('[data-case]').selectOption(key);
    await page.waitForFunction(k=>document.querySelector('[data-stage]').dataset.rayField===k+'.i16'&&document.querySelector('[data-ray-sphere] video').readyState>=2,key);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const shot=await stage.screenshot({path:path.join(dir,key+'-surface.png')});
    const bytes=await view.locator('video').evaluate(v=>{
      const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL('image/png').split(',')[1];
    });
    await writeFile(path.join(dir,key+'-input.png'),Buffer.from(bytes,'base64'));
    await stage.focus();await page.keyboard.press('ArrowLeft');await stage.blur();
    assert(!shot.equals(await stage.screenshot()),'orbit changes render');
    await view.locator('[data-reset]').click();
    await play.click();await page.waitForFunction(()=>document.querySelector('[data-ray-sphere] video').currentTime>.3);
    await view.locator('[data-time]').fill('5.5');await play.click();
    assert(await view.locator('video').evaluate(v=>v.paused&&v.currentTime>=5.4));
  }
  await page.setViewportSize({width:390,height:844});
  const rect=await view.boundingBox();assert(rect.x>=0 && rect.x+rect.width<=390);
  await stage.scrollIntoViewIfNeeded();const b=await stage.boundingBox();const x=b.x+b.width/2,y=b.y+b.height/2;
  const initial=await stage.screenshot();const cdp=await page.context().newCDPSession(page);
  for(const [type,point] of [['touchStart',x],['touchMove',x+60],['touchEnd',null]]){
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:point===null?[]:[{x:point,y}]});
  }
  assert(!initial.equals(await stage.screenshot()),'mobile touch orbit changes render');
  console.log('Passed lazy geometry/media, both endpoints, playback/seek, desktop and touch orbit, mobile layout.');
} finally {await browser.close();}
