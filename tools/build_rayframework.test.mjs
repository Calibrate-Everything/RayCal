// Self-contained Astro build + real-browser interaction checks; no project deployment.
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {cp,mkdtemp,mkdir,symlink,writeFile,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {createServer} from 'node:http';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const cwd=process.cwd(),tmp=await mkdtemp(path.join(tmpdir(),'ray-framework-')),base='/RayCal/';
let browser,server;
try{
  await mkdir(tmp+'/src/pages',{recursive:true});
  for(const f of ['public','node_modules'])await symlink(cwd+'/'+f,tmp+'/'+f);
  for(const f of ['src/components','src/lib','src/styles','astro.config.mjs','package.json'])await cp(cwd+'/'+f,tmp+'/'+f,{recursive:true});
  await writeFile(tmp+'/src/pages/index.astro','---\nimport Framework from "../components/RayFramework.astro";\nimport "../styles/site.css";\n---\n<html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/></head><body><a href="#method">Method navigation</a><div style="height:130vh"></div><main><section id="method"><div class="wrap"><h2>Method</h2><Framework/></div></section><div style="height:150vh"></div></main></body></html>');
  execFileSync(process.execPath,[cwd+'/node_modules/astro/bin/astro.mjs','build','--silent'],{cwd:tmp,stdio:'inherit'});
  server=createServer(async(req,res)=>{
    try{
      const rel=new URL(req.url,'http://localhost').pathname.slice(base.length)||'index.html';
      const types={'.js':'application/javascript','.css':'text/css','.html':'text/html','.webp':'image/webp','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.mp4':'video/mp4','.webm':'video/webm','.json':'application/json','.jpg':'image/jpeg'};
      res.setHeader('Content-Type',types[path.extname(rel)]||'application/octet-stream');res.end(await readFile(tmp+'/dist/'+rel).catch(()=>readFile(cwd+'/public/'+rel)));
    }catch{res.statusCode=404;res.end();}
  });
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  browser=await chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1200,height:800},reducedMotion:'reduce'}),root=page.locator('[data-ray-framework]');
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  const desktopArt=[];
  page.on('request',r=>{if(r.url().includes('/paper-art'))desktopArt.push(new URL(r.url()).pathname.split('/').at(-1));});
  await page.goto('http://127.0.0.1:'+server.address().port+base);
  await page.getByText('Method navigation').click();
  await root.locator('.rf-art[href]').waitFor({state:'attached'});
  assert.equal(await root.locator('select[data-choice]').count(),0);
  assert.equal(await root.locator('rect[data-hole]').count(),0,'a selected region must not paint the rectangular hit box');
  assert.equal(await root.locator('ellipse[data-hole]').count(),await root.locator('[data-stage]').count());
  assert.equal(await root.locator('radialGradient stop').last().getAttribute('stop-opacity'),'0');
  const expectedLabels=JSON.parse(await readFile('public/fig/method/paper-labels.json'));
  assert.deepEqual(await root.locator('.rf-map text').allTextContents(),expectedLabels.filter(t=>t.text!=='RayCal').map(t=>t.text));
  assert.equal(await root.locator('.rf-nav,[data-reset],path[data-arrow]').count(),0);
  assert.equal(await root.locator('.rf-guide').evaluate(el=>getComputedStyle(el.parentNode).textAlign),'center');
  assert.doesNotMatch(await root.locator('.rf-map').evaluate(el=>getComputedStyle(el).filter),/drop-shadow/);
  assert.equal(await root.locator('.rf-art').evaluate(el=>getComputedStyle(el).filter),'none');
  assert.equal(await root.locator('[data-opt-lab] iframe[src]').count(),0);
  // Center/tail samples from Poppler's render of the actual published PDF
  // (paper commit 09795ee), not RGBs guessed from the earlier flat SVG.
  const paperSamples=[
    [320,350,210,230,247],[1478,350,204,223,247],[1800,471,203,222,246],
    [980,725,203,222,246],[1134,597,194,218,247],[1366,505,203,222,246],
    [409,600,211,231,248],[1718,523,203,222,246],[1531,532,203,222,246],
    [955,350,196,210,244],[1121,350,200,215,247],[1280,350,200,215,247]
  ];
  for(const theme of ['light','dark']){
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    const shot=await root.locator('.rf-map').screenshot();
    const {data,info}=await sharp(shot).removeAlpha().raw().toBuffer({resolveWithObject:true});
    for(const [x,y,...rgb] of paperSamples){
      const offset=3*(info.width*Math.round(info.height*y/920)+Math.round(info.width*x/2100));
      const actual=[...data.subarray(offset,offset+3)];
      assert.ok(theme==='light'?actual.every((v,i)=>Math.abs(v-rgb[i])<=4):Math.max(...actual)<100,JSON.stringify({theme,x,y,actual,rgb}));
    }
    for(const [x,y,expected] of [[1890,630,0],[1963,700,255]]){
      const p=3*(info.width*Math.round(info.height*y/920)+Math.round(info.width*x/2100));
      assert.ok([...data.subarray(p,p+3)].every(v=>Math.abs(v-(theme==='dark'?255-expected:expected))<6),theme+' mask polarity');
    }
    if(process.env.RF_SCREENSHOTS)await root.screenshot({path:process.env.RF_SCREENSHOTS+'/'+theme+'-full.png'});
  }
  for(const width of [1200,390,320]){
    await page.setViewportSize({width,height:800});
    await page.evaluate(t=>document.documentElement.dataset.theme=t,width===390?'dark':'light');
    const closed=await root.locator('.rf-map').boundingBox();
    if(width===1200)console.log('Desktop overview measured '+closed.width+' × '+closed.height+' CSS px; checking every open panel against this box.');
    for(const id of await root.locator('[data-stage]').evaluateAll(e=>e.map(n=>n.dataset.stage))){
      const node=root.locator('[data-stage="'+id+'"]');
      if(width>=768)await node.click({position:{x:8,y:8}});
      else {await node.focus();await page.keyboard.press('Enter');}
      const stage=root.locator('[data-detail="'+id+'"]');await stage.waitFor({state:'visible'});
      const geo=await root.evaluate((el,id)=>{
        const scene=el.querySelector('.rf-scene'),tf=getComputedStyle(scene).transform,t=el.querySelector('[data-stage="'+id+'"]');
        return {zoom:tf==='none'?1:new DOMMatrix(tf).a,spot:el.querySelector('[data-hole="'+id+'"]').style.fillOpacity,expanded:t.getAttribute('aria-expanded'),dim:getComputedStyle(el.querySelector('.rf-level')).opacity,overflow:document.documentElement.scrollWidth>innerWidth+1}
      },id);
      assert.ok((width<768?geo.zoom>=1:geo.zoom===1)&&geo.spot==='1'&&geo.dim==='0.25'&&geo.expanded==='true'&&!geo.overflow,JSON.stringify({width,id,...geo}));
      if(width>=768){
        const open=await root.locator('.rf-map').boundingBox();
        assert.deepEqual([open.width,open.height],[closed.width,closed.height],id+' changed full diagram size');
      }
      if(id==='initial'){
        await stage.locator('.rf-story .mrm-bank').waitFor();
        assert.match(await stage.locator('.mrm-bank').textContent(),/ERP/);
        assert.ok(await stage.locator('.mrm-row').evaluateAll(rows=>rows.every(row=>{
          const label=row.querySelector('span').getBoundingClientRect();
          return [...row.querySelectorAll('button')].every(b=>b.getBoundingClientRect().left>=label.right);
        })), 'wrapped angles must stay in the options column');
      }
      if(id==='ray')assert.equal(await stage.locator('h3:visible').first().innerText(),'Ray Map');
      assert.equal(await root.locator('.rf-caption').evaluate(e=>e.offsetHeight),0);
      if(id==='joint'){assert.equal(await stage.locator('math').count(),2);assert.equal(await stage.locator('.objective').evaluate(e=>getComputedStyle(e).borderTopWidth),'0px')}
      if(['retracking','support'].includes(id)){
        const story=await stage.locator('.rf-story').boundingBox(),content=await stage.locator('.rf-evidence').boundingBox();
        assert.ok(content.y>=story.y+story.height-1,id+' story must precede artwork vertically');
      }
      if(id==='state'){
        assert.equal(await stage.locator('iframe').count(),1);
        assert.equal(await stage.locator('h3:visible').innerText(),'Geometry Update');
      }
      if(id==='support'){assert.equal(await stage.locator('svg.plot').count(),1);assert.equal(await stage.locator('details').count(),0);}
      if(id==='admission'){await stage.locator('input').fill('40');assert.equal(await stage.locator('[data-state]').innerText(),'Pending');
        assert.match(await stage.locator('[data-result]').innerText(),/Negative depth/);await stage.locator('input').fill('64');assert.match(await stage.locator('[data-result]').innerText(),/Infinite depth/);
        await stage.locator('input').fill('65');assert.match(await stage.locator('[data-result]').innerText(),/Positive depth/);
        await stage.locator('input').fill('140');assert.equal(await stage.locator('[data-hit]').getAttribute('visibility'),'visible');assert.equal(await stage.locator('[data-state]').innerText(),'Feasible');}
      if(id==='mask')assert.match(await stage.locator('figcaption').innerText(),width===390?/White: outside/:/Black: outside/);
      if(id==='retracking' && width>=768){
        const labels=await stage.locator('.rt-flow strong').evaluateAll(es=>es.map(e=>[e.offsetHeight,e.getBoundingClientRect().top]));
        assert.ok(Math.max(...labels.map(x=>x[1]))-Math.min(...labels.map(x=>x[1]))<1);
        assert.equal(labels[0][0],labels[1][0]);await stage.getByRole('tab',{name:'Angular Error'}).click();await stage.locator('[data-pane=error]').waitFor();
      }
      if(process.env.RF_SCREENSHOTS&&width!==320)await root.screenshot({path:process.env.RF_SCREENSHOTS+'/'+width+'-'+id+'.png'});
    }
    await page.keyboard.press('Escape');assert.equal(await root.locator('[data-detail]:visible').count(),0);
    assert.deepEqual(desktopArt,['paper-art.webp'],'desktop and low-DPR zoom should not fetch detail tiles');
  }
  await page.setViewportSize({width:1200,height:800});const joint=root.locator('[data-stage=joint]');
  await joint.click({position:{x:5,y:5}});assert.equal(await joint.evaluate(el=>getComputedStyle(el).stroke),'none');
  assert.equal(await joint.evaluate(el=>getComputedStyle(el).outlineStyle),'none','pointer focus must not paint the native SVG outline');
  const clickedScreenshot=await root.locator('.rf-map').screenshot();
  const noOutline=await page.addStyleTag({content:'svg [data-figure-trigger]:focus { outline:none !important; }'});
  assert.deepEqual(await root.locator('.rf-map').screenshot(),clickedScreenshot,'real pointer selection paints no native outline');
  await noOutline.evaluate(el=>el.remove());
  await page.keyboard.press('Escape');await joint.focus();await page.keyboard.press('Enter');assert.equal(await root.locator('[data-detail=joint]').isVisible(),true);
  // Test the explicit playback path (including when automatic motion is reduced).
  await root.locator('[data-stage=admission]').click({position:{x:8,y:8}});
  const ita=root.locator('[data-ita]');
  await ita.scrollIntoViewIfNeeded();
  await ita.locator('input').fill('40');
  await ita.locator('[data-play]').click();
  await page.waitForFunction(()=>document.querySelector('[data-ita] [data-play]').textContent==='Replay',{},{timeout:7000});
  const rays=await ita.locator('[data-ray]').evaluateAll(es=>es.map(e=>[Number(e.getAttribute('x2')),Number(e.getAttribute('y2'))]));
  assert.ok(Math.abs(rays[0][0]-250)<.01 && Math.abs(rays[1][0]-250)<.01 && rays[0][1]===rays[1][1]);
  assert.ok(Math.abs(rays[0][1]-(215-80/Math.tan(28.5*Math.PI/180)))<.01,'forward rays must meet at triangulated range');
  const phone=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:3,reducedMotion:'reduce'});
  const requests=[];
  phone.on('request',r=>{if(r.url().includes('/paper-art'))requests.push(new URL(r.url()).pathname.split('/').at(-1));});
  await phone.goto(page.url().split('#')[0]);
  assert.deepEqual(requests,[],'the diagram should not transfer offscreen');
  const overviewResponse=phone.waitForResponse(r=>r.url().endsWith('/paper-art-phone.webp')&&r.ok());
  await phone.getByText('Method navigation').tap();
  await overviewResponse;
  assert.deepEqual(requests,['paper-art-phone.webp'],'only the lightweight mobile overview should transfer before selection');
  const phoneY=await phone.evaluate(()=>scrollY);
  const triggerBox=await phone.locator('text[data-label-stage=joint]').first().boundingBox();
  await phone.touchscreen.tap(triggerBox.x+triggerBox.width/2,triggerBox.y+triggerBox.height/2);
  await phone.locator('.rf-detail-art image:not([opacity])').waitFor({state:'attached'});
  assert.deepEqual(requests,['paper-art-phone.webp','paper-art-joint-3x.webp']);
  const asset=JSON.parse(await readFile('public/fig/method/paper-detail.json'));
  const {box:[,,w,h],file}=asset.tiles.joint;
  const {width:tileWidth,height:tileHeight}=await sharp('public/fig/method/'+file).metadata();
  assert.deepEqual([tileWidth,tileHeight],[w*3,h*3],'selected crop should have native pixels');
  const ctm=await phone.locator('.rf-detail-art image').evaluate(e=>e.getScreenCTM().a);
  assert.ok(tileWidth/w>ctm*3,'stage raster should cover zoomed device pixels');
  const shot=await phone.locator('[data-overview]').screenshot(process.env.RF_SCREENSHOTS?{path:process.env.RF_SCREENSHOTS+'/phone-3x-joint-zoom.png'}:{});
  const pixel=await phone.locator('[data-stage=joint]').evaluate(el=>{
    const t=el.getBoundingClientRect(),o=el.closest('[data-overview]').getBoundingClientRect(),s=t.width/260;
    return {left:Math.floor((t.left-o.left+37*s)*3),top:Math.floor((t.top-o.top+51*s)*3)};
  });
  const actual=[...await sharp(shot).extract({...pixel,width:1,height:1}).removeAlpha().raw().toBuffer()];
  assert.ok(actual.every((v,i)=>Math.abs(v-[216,215,247][i])<=4),'the crop should replace, not overpaint, the translucent preview: '+actual);
  await phone.locator('[data-stage=joint]').focus();
  await phone.keyboard.press('Escape');
  assert.equal(await phone.locator('.rf-art').getAttribute('clip-path'),null);
  const admissionBox=await phone.locator('text[data-label-stage=admission]').first().boundingBox();
  await phone.touchscreen.tap(admissionBox.x+admissionBox.width/2,admissionBox.y+admissionBox.height/2);
  const b=await phone.locator('[data-overview]').boundingBox(),cdp=await phone.context().newCDPSession(phone),x=Math.floor(b.x+b.width*.7),y=Math.floor(b.y+b.height*.5);
  for(const [type,cx] of [['touchStart',x],['touchMove',x-80],['touchEnd',0]])await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:cx,y}]});
  await phone.locator('[data-detail=joint]:visible').waitFor();
  await phone.locator('.rf-detail-art image[href$="paper-art-joint-3x.webp"]:not([opacity])').waitFor({state:'attached'});
  assert.equal(await phone.evaluate(()=>scrollY),phoneY,'touch open and swipe must preserve native Method anchor');
  const swipe=async(dx,dy,id)=>{
    const box=await phone.locator('[data-overview]').boundingBox(),px=Math.round(box.x+box.width*.5),py=Math.round(box.y+box.height*.5);
    for(const [type,rx,ry] of [['touchStart',px,py],['touchMove',px+dx,py+dy],['touchEnd',0,0]])
      await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:rx,y:ry}]});
    assert.equal(await phone.locator('[aria-expanded=true]').getAttribute('data-stage'),id);
    assert.equal(await phone.evaluate(()=>scrollY),phoneY);
  };
  await swipe(0,-72,'state'); await swipe(72,38,'initial');
  await swipe(-72,-38,'state'); await swipe(0,72,'joint');
  await phone.waitForTimeout(420);await phone.locator('text[data-label-stage=joint]').first().tap();
  await phone.locator('[data-detail=joint]').waitFor({state:'hidden'});
  assert.equal(await phone.evaluate(()=>scrollY),phoneY,'touch collapse moved window');
  // Wait for the compositor to pick up the restored pan-y touch action.
  await phone.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  const bx=await phone.locator('[data-overview]').boundingBox(),px=Math.round(bx.x+bx.width/2),py=Math.round(bx.y+bx.height*.8);
  for(const [type,delta] of [['touchStart',0],['touchMove',-40],['touchMove',-90],['touchEnd',0]])
    await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:px,y:py+delta}]});
  await phone.waitForFunction(y=>scrollY>y+15,phoneY);
  const motion=await browser.newPage({viewport:{width:1280,height:900}});
  await motion.goto(page.url().split('#')[0]);await motion.getByText('Method navigation').click();
  const rf=motion.locator('[data-ray-framework]'), deck=rf.locator('.rf-accordion');
  await rf.locator('[data-detail=ray]:visible').waitFor();
  await motion.waitForFunction(()=>!!document.querySelector('[data-peek]')&&document.querySelector('.rf-accordion').getBoundingClientRect().height>50);
  await motion.waitForFunction(()=>!document.querySelector('[data-peek]')&&document.querySelector('.rf-accordion').getBoundingClientRect().height<1);
  assert.equal(await rf.locator('.rf-detail-art image').count(),0,'the help peek should not load details');
  const sample=()=>motion.evaluate(()=>({scroll:scrollY,top:document.querySelector('#method').getBoundingClientRect().top,heading:document.querySelector('#method h2').getBoundingClientRect().top,height:document.querySelector('.rf-accordion').getBoundingClientRect().height}));
  const before=await sample();
  const opacity=()=>rf.locator('.rf-caption').evaluate(e=>Number(getComputedStyle(e).opacity));
  const select=async(id)=>{const b=await rf.locator('[data-stage='+id+']').boundingBox();await motion.mouse.click(b.x+8,b.y+8)};
  await select('joint');await motion.waitForTimeout(90);assert.ok((await opacity())<1&&(await opacity())>0);await motion.waitForTimeout(510);assert.equal(await opacity(),0);const opened=await sample();
  const hover=await rf.locator('[data-stage=initial]').boundingBox();await motion.mouse.move(hover.x+8,hover.y+8);
  assert.equal(await rf.locator('[data-hole=initial]').evaluate(e=>e.style.fillOpacity),'0.72');
  await select('admission');await motion.waitForTimeout(75);
  assert.ok(await rf.locator('[data-detail=joint]').isVisible()&&await rf.locator('[data-detail=admission]').isVisible(),'crossfade overlap');
  await motion.waitForTimeout(500);const switched=await sample();
  await select('admission');await motion.waitForTimeout(100);const closing=await sample();
  await motion.waitForTimeout(500);const done=await sample();assert.equal(await opacity(),1);
  assert.ok(opened.heading<before.heading&&opened.height>0&&switched.height>0);
  assert.ok(closing.height>0&&closing.height<switched.height&&done.height===0,'continuous collapse');
  for(const snapshot of [opened,switched,closing,done]){
    assert.equal(snapshot.scroll,before.scroll,'window scrollY changed');assert.equal(snapshot.top,before.top,'section boundary moved');
  }
  console.log('Native Method anchor / open / switch / collapse:',JSON.stringify({before,opened,switched,closing,done}));
  assert.deepEqual(errors,[]);
  console.log('PASS: published label-free glass artwork, invariant desktop diagram dimensions, all stage targets & panels, desktop dimming/mobile zoom, ITA, objective, geometry replay, support evidence, keyboard, pointer, swipe, no stage navigation controls or horizontal overflow at 320, 390, 1200 px.');
}finally{await browser?.close();server?.close();await rm(tmp,{force:true,recursive:true});}
