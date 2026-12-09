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
      if(/\bRayCal\b/.test(n.nodeValue)&&!p.closest('script,style,.raycal-word,.raycal-label,template'))bare.push([p.tagName,n.nodeValue.slice(0,120)]);
    }
    return bare;
  });
  assert.deepEqual(bare,[],'Unbranded text nodes (including inactive panels)');
};
async function inkBounds(png){
  const {data,info:{width,height,channels}}=await sharp(png).removeAlpha().raw().toBuffer({resolveWithObject:true});
  let top=height,bottom=-1,left=width,right=-1;
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    let i=(y*width+x)*channels;
    // Actual ink, not pale antialias fringes on the light paper.
    if(Math.max(data[i],data[i+1],data[i+2])<218){
      top=Math.min(top,y);bottom=Math.max(bottom,y);left=Math.min(left,x);right=Math.max(right,x);
    }
  }
  assert.ok(bottom>top && right>left);
  return {top,bottom,left,right,height};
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
  assert.equal(await page.getByRole('heading',{level:1,name:'RayCal'}).count(),1);
  assert.equal(await page.getByRole('link',{name:'RayCal, back to top'}).count(),1);
  const bib=await page.locator('#bib').textContent();
  assert.match(bib,/title\s+= \{RayCal: Calibrating Generic/);
  await page.locator('#copy').click();assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),bib);
  const sort=page.locator('[data-ex=sort]');
  await sort.scrollIntoViewIfNeeded();await page.waitForSelector('[data-ex=split]:not([disabled])');
  await page.locator('[data-ex=next]').click();
  await page.waitForFunction(()=>document.querySelector('[data-panel=ours] small .raycal-word')?.textContent==='RayCal');
  await audit(page);
  assert.match(await page.locator('.raycal-label').evaluate(e=>getComputedStyle(e).fill),/url\(.*#rf-brand/);
  const mark=page.locator('.opening-brand .raycal-word');
  assert.equal(await mark.evaluate(e=>getComputedStyle(e).animationName),'none');
  await page.emulateMedia({reducedMotion:'no-preference'});assert.equal(await mark.evaluate(e=>getComputedStyle(e).animationName),'raycal-ink-travel');
  await page.emulateMedia({forcedColors:'active'});assert.equal(await mark.evaluate(e=>getComputedStyle(e).backgroundImage),'none');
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
    const title=p.locator('.title-word');
    await p.locator('.cover').evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    const name=p.locator('.author-row a').first();
    const [t,a]=await Promise.all([title.boundingBox(),name.boundingBox()]);
    if(await p.locator('.cover').evaluate(e=>getComputedStyle(e).display==='grid')){
      assert.ok(a.x>t.x+t.width,'desktop name must be beside title');
      // Sample both columns in the *same frame*, from a common screen y.
      // Crop horizontally to the name itself: affiliation superscripts are not letters.
      const frame=await p.screenshot();
      const top=Math.floor((Math.min(t.y,a.y)-2)*dpr);
      const tops=await Promise.all([t,a].map(async r=>{
        const left=Math.ceil(r.x*dpr), width=Math.floor((r.x+r.width)*dpr)-left;
        const height=Math.floor((r.y+r.height)*dpr)-top;
        const png=await sharp(frame).extract({top,left,width,height}).png().toBuffer();
        return (await inkBounds(png)).top;
      }));
      const delta=Math.abs(tops[0]-tops[1]);
      assert.ok(delta<=Math.ceil(2*dpr*zoom),JSON.stringify({family,width,dpr,zoom,tops,delta}));
      console.log('Aligned first visible title/name pixels:',family,width,'DPR',dpr,'zoom',zoom,'delta',delta,'physical px');
    }else{
      const subtitle=await p.locator('.cover-copy h2').boundingBox();
      assert.ok(a.y>=subtitle.y+subtitle.height,'mobile credits must remain below subtitle');
    }
    const ink=await inkBounds(await title.screenshot());
    // Reference: paint the same glyphs normally, without any gradient clip.
    await title.evaluate(e=>{e.style.cssText+=';background:none!important;color:#151515!important;-webkit-text-fill-color:currentColor!important'});
    const solid=await inkBounds(await title.screenshot());
    for(const k of ['top','bottom','left','right'])assert.ok(Math.abs(ink[k]-solid[k])<=2,JSON.stringify({family,dpr,zoom,k,ink,solid}));
    assert.ok(ink.height-1-ink.bottom>=5*dpr && ink.top>=3*dpr,JSON.stringify(ink));
    console.log(family,width,'DPR',dpr,'zoom',zoom,'bottom clearance',ink.height-1-ink.bottom,'physical px');
    await p.close();
  }
  console.log('SSR/dynamic coverage, native SVG, heading/link names, selection, clipboard, motion/contrast modes and title ink passed');
}finally{await browser.close()}
