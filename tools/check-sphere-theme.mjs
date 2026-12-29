// Verify the rendered data, not just the theme attribute, shell or page color.
// Run against the local project-page preview: SITE_URL=... node tools/check-sphere-theme.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import sharp from 'sharp';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try{
 const p=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1,colorScheme:'light',reducedMotion:'reduce'});
 await p.goto(process.env.SITE_URL||'http://127.0.0.1:18769/RayCal/',{waitUntil:'domcontentloaded'});
 // Activate the real toggle without scrolling away from the field (a deck may
 // otherwise pause, resume or advance due to its viewport playback policy).
 const theme=async value=>{
   await p.locator('#scheme').evaluate((b,v)=>{if((b.title==='Switch to light mode'?'dark':'light')!==v)b.click()},value);
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 };
 const inspect=async(stage,label)=>{
   await stage.scrollIntoViewIfNeeded();
   await stage.locator('canvas').waitFor();
   const canvas=stage.locator('canvas'),video=stage.locator('..').locator('video').first();
   await theme('light');
   const backdrop=()=>stage.evaluate(el=>getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number));
   const lightBg=await backdrop(),before=await canvas.screenshot(),time=await video.count()?await video.evaluate(v=>v.currentTime):null;
   await theme('dark');
   const darkBg=await backdrop(),after=await canvas.screenshot();
   if(time!==null)assert.equal(await video.evaluate(v=>v.currentTime),time,'same spherical video frame');
   const reference=await browser.newPage({viewport:{width:1280,height:960},deviceScaleFactor:1});
   await reference.setContent('<body style="margin:0"><img style="display:block;filter:invert(1) hue-rotate(180deg)" src="data:image/png;base64,'+before.toString('base64')+'">');
   const filtered=await reference.locator('img').screenshot();await reference.close();
   const raw=buf=>sharp(buf).removeAlpha().raw().toBuffer({resolveWithObject:true});
   const [a,b,c]=await Promise.all([before,after,filtered].map(raw));
   const w=a.info.width,h=a.info.height;
   const rgb=(img,x,y)=>Array.from(img.data.subarray((y*w+x)*3,(y*w+x)*3+3));
   const distance=(r,s)=>Math.max(...r.map((v,i)=>Math.abs(v-s[i])));
   const mid=Math.floor(w/2);
   assert(distance(rgb(a,mid,3),lightBg)<=2&&distance(rgb(b,mid,3),darkBg)<=2,'transparent stage follows independent page background');
   let n=0,matched=0,example=null;
   for(let y=2;y<h-2;y++)for(let x=2;x<w-2;x++){
     // Saturation excludes the neutral shell and stage. Demand substantial CSS
     // effect and a stable neighborhood to omit antialiased boundary mixtures.
     if(Math.hypot((x-w/2)/w,(y-h/2)/h)>.45)continue;
     const light=rgb(a,x,y);
     if(Math.max(...light)-Math.min(...light)<42||distance(light,rgb(c,x,y))<32)continue;
     if([[1,0],[-1,0],[0,1],[0,-1]].some(([u,v])=>distance(light,rgb(a,x+u,y+v))>12))continue;
     n++;const dark=rgb(b,x,y),css=rgb(c,x,y);
     if(distance(dark,css)<=4){matched++;if(!example||distance(light,dark)>distance(example.light,example.dark))example={x,y,light,dark,css};}
   }
   console.log(label,{field:await stage.getAttribute('data-ray-field'),time,n,matched,example,corner:[rgb(a,1,1),rgb(b,1,1)]});
   assert(n>=100&&matched/n>.94,label+': data pixels must match the browser CSS reference');
   await theme('light');
 };
 const chapter=async id=>{await p.locator('[data-stage="'+id+'"]').evaluate(e=>e.dispatchEvent(new MouseEvent('click',{bubbles:true})));return p.locator('[data-detail="'+id+'"]');};
 const initial=await chapter('initial');await initial.scrollIntoViewIfNeeded();await inspect(initial.locator('[data-ray-field]'),'Method initial point rays');
 const output=await chapter('output'),deck=output.locator('[data-media-deck]');
 await deck.scrollIntoViewIfNeeded();
 await deck.getByRole('button',{name:'Resume automatic playback'}).click();
 await p.waitForFunction(()=>document.querySelector('[data-media-deck=output] video')?.currentTime>.1);
 await deck.getByRole('button',{name:'Pause automatic playback'}).click();
 await deck.locator('video').evaluate(v=>new Promise(r=>{v.addEventListener('seeked',r,{once:true});v.currentTime=.5;}));
 await inspect(deck.locator('[data-front=true] [data-ray-field]'),'Method spherical video');
 const explorer=p.locator('#explorer');await explorer.scrollIntoViewIfNeeded();await inspect(explorer.locator('[data-panel=sphere] [data-ray-field]'),'Explorer point cloud');
}finally{await browser.close();}
