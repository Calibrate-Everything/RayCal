// SITE_URL=http://127.0.0.1:4487/RayCal/ node tools/check-branding.mjs
// Optional WIN_FONT: local Segoe UI Semibold woff2. It never leaves this browser.
import {chromium} from 'playwright';
import sharp from 'sharp';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const url=process.env.SITE_URL||'http://localhost:8769/RayCal/';
const font=process.env.WIN_FONT&&await readFile(process.env.WIN_FONT);
const browser=await chromium.launch();
const audit=async page=>{
  const bare=await page.evaluate(()=>{
    const bare=[],walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const n=walker.currentNode,p=n.parentElement;
      if(/\bRayCal\b/.test(n.nodeValue)&&!p.closest('script,noscript,style,.raycal-word,.raycal-label,template'))bare.push([p.tagName,n.nodeValue.slice(0,120)]);
    }
    return bare;
  });
  assert.deepEqual(bare,[],'Unbranded text nodes (including inactive panels)');
};
async function pixels(locator){
  return sharp(await locator.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
}
try{
  const ssr=await browser.newPage({javaScriptEnabled:false});
  await ssr.goto(url,{waitUntil:'domcontentloaded'});await audit(ssr);
  await ssr.goto(new URL('viser-demo/index.html',url).href,{waitUntil:'domcontentloaded'});
  await audit(ssr);assert.match(await ssr.locator('.k .raycal-word').evaluate(e=>getComputedStyle(e).backgroundImage),/gradient/);
  await ssr.close();
  const context=await browser.newContext({viewport:{width:1200,height:900},reducedMotion:'reduce',colorScheme:'light',permissions:['clipboard-read','clipboard-write']});
  const page=await context.newPage();
  await page.goto(url,{waitUntil:'domcontentloaded'});await audit(page);
  const selection=await page.locator('#citation h2').evaluate(h=>{const range=document.createRange();range.selectNodeContents(h);getSelection().removeAllRanges();getSelection().addRange(range);return getSelection().toString();});
  assert.equal(selection,'Cite RayCal');
  assert.equal(await page.getByRole('heading',{level:1,name:'RayCal: Calibrating Generic Ray Models for Any Camera from Video in the Wild',exact:true}).count(),1);
  assert.equal(await page.getByRole('link',{name:'RayCal, back to top'}).count(),1);
  const bib=await page.locator('#bib').textContent();
  assert.match(bib,/title\s+= \{\{RayCal\}: Calibrating Generic/);
  assert.match(bib,/^@misc\{yu2026raycal,/);
  assert.match(bib,/Yu, Mukai and Fei, Xiang.*Jeni, László A\./);
  const markInBib=page.locator('#bib .raycal-word');
  assert.match(await markInBib.evaluate(el=>getComputedStyle(el).backgroundImage),/gradient/);
  const exported=(await (await page.request.get(new URL('citation.bib',url).href)).text()).trimEnd();
  assert.equal(exported,bib.normalize('NFD').replace(/(\p{L})\u0301/gu, "{\\'$1}").normalize('NFC'));
  await page.locator('#copy').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),exported);
  const sort=page.locator('[data-ex=sort]');
  await sort.scrollIntoViewIfNeeded();await page.waitForSelector('[data-ex=split]:not([disabled])');
  await page.locator('[data-ex=next]').click();
  await page.waitForFunction(()=>document.querySelector('[data-panel=ours] .ex-metric-name .raycal-word')?.textContent==='RayCal');
  await audit(page);
  assert.equal(await page.locator('.highlight-feature strong').evaluate(e=>getComputedStyle(e).backgroundImage),await page.locator('#citation h2 .raycal-word').evaluate(e=>getComputedStyle(e).backgroundImage));
  const mark=page.locator('#citation h2 .raycal-word');
  assert.equal(await mark.evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await mark.evaluate(e=>getComputedStyle(e).animationName),'raycal-ink-travel');
  await page.emulateMedia({forcedColors:'active'});assert.equal(await mark.evaluate(e=>getComputedStyle(e).backgroundImage),'none');
  await page.emulateMedia({forcedColors:'none',reducedMotion:'reduce'});
  const logos=page.locator('.brand-logo img');
  assert.equal(await logos.count(),4);
  const waitVariant = suffix => page.waitForFunction(s=>[...document.querySelectorAll('.brand-logo img')]
    .every(im=>im.complete&&im.naturalWidth>0&&im.currentSrc.endsWith(im.closest(".brand-logo-opening") ? s.replace(".svg","-on-film.svg") : s)),suffix);
  await waitVariant('/raycal-pen.svg');
  for(const [system,theme,expected] of [['light','device','light'],['dark','device','dark'],['dark','light','light'],['light','dark','dark']]){
    await page.emulateMedia({colorScheme:system});
    await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
    assert.deepEqual(await logos.evaluateAll(imgs=>imgs.map(i=>getComputedStyle(i).colorScheme)),[expected,'dark',expected,expected]);
  }
  const title=page.locator('.brand-logo-title img');
  const frozen=await pixels(title);
  assert.deepEqual((await pixels(title)).data,frozen.data,'reduced-motion SVG must be static');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await waitVariant('/raycal-pen-flow.svg');
  const first=await pixels(title);
  await page.waitForTimeout(650);
  const last=await pixels(title);
  let inside=0,incoming=0,outgoing=0,outside=0;
  const {width:w,height:h,channels}=first.info;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(y*w+x)*channels;
    if([0,1,2].some(c=>Math.abs(first.data[i+c]-last.data[i+c])>3)){
      // Handwritten C's bounds in the SVG's cropped viewBox, plus 2px for antialiasing.
      if(x>=(172-32)*w/413-2&&x<=(282-32)*w/413+2&&y>=(190-34)*h/322-2&&y<=(350-34)*h/322+2)inside++;
      else {
        const X=32+x*413/w,Y=34+y*322/h;
        if(X>=75&&X<=225&&Math.abs(Y-115-(X-82)*163/141)<30)incoming++;
        else if(X>=227&&X<=342&&Math.abs(Y-266-(X-233)*184/-102)<38)outgoing++;
        else outside++;
      }
    }
  }
  assert.ok(inside>15,'C ink must visibly flow');
  assert.ok(incoming>10&&outgoing>10,'Both gold rays must visibly flow');
  assert.equal(outside,0,'Plain ink must remain stationary');
  await context.close();
  for(const [width,dpr,zoom,face] of [
    [320,1,1,'system-ui'],[390,2,1,'Arial'],[760,1,1,'system-ui'],[761,1,1,'system-ui'],[1440,1,1,'Verdana'],[1600,1,1,'system-ui'],[1366,1.25,1,'win'],[1280,1.5,1.25,'win'],[1024,2,1.5,'win'],[1280,1.25,2,'Tahoma']
  ]){
    const p=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:dpr,colorScheme:'light',reducedMotion:'reduce'});
    await p.goto(url,{waitUntil:'domcontentloaded'});
    const family=face==='win'?(font?'RayCalTestWin':'Arial'):face;
    if(face==='win'&&font)await p.evaluate(async data=>{
      const f=await new FontFace('RayCalTestWin','url(data:font/woff2;base64,'+data+')',{weight:'600 900'}).load();
      document.fonts.add(f);
    },font.toString('base64'));
    await p.addStyleTag({content:'html{zoom:'+zoom+'}.paper-intro .cover h1,.paper-intro .authors{font-family:"'+family+'",sans-serif}'});
    const [logo,subtitle,credits]=await Promise.all(['.brand-logo-title','.paper-subtitle','.paper-credits']
      .map(s=>p.locator(s).boundingBox()));
    if(await p.locator('.cover-copy').evaluate(e=>getComputedStyle(e).flexDirection==='row')){
      assert.ok(logo.x+logo.width<=subtitle.x && subtitle.x+subtitle.width<=credits.x,JSON.stringify({width,dpr,zoom,logo,subtitle,credits}));
      const centers=[logo,subtitle,credits].map(r=>r.y+r.height/2);
      assert.ok(Math.max(...centers)-Math.min(...centers)<2*zoom,'align desktop row centers');
    }else{
      assert.ok(logo.y+logo.height<=subtitle.y && subtitle.y+subtitle.height<=credits.y,'stack on mobile');
    }
    await p.close();
  }
  console.log('SSR/dynamic coverage, native SVG, heading/link names, selection, clipboard, motion/contrast modes and title ink passed');
}finally{await browser.close()}
