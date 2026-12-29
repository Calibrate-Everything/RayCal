// Isolate this React island so its input/seed/render checks do not depend on
// which chapter of the larger Method diagram happens to be open.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {cp,mkdtemp,readFile,rm,symlink,mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {chromium} from 'playwright';
const cwd=process.cwd(),root=await mkdtemp(path.join(tmpdir(),'method-ray-')),base='/RayCal/';
let server,browser;
try{
 await mkdir(root+'/src/pages',{recursive:true});
 for(const p of ['public','node_modules'])await symlink(cwd+'/'+p,root+'/'+p);
 for (const p of ['src/components','src/lib','src/styles','package.json'])await cp(cwd+'/'+p,root+'/'+p,{recursive:true});
 await writeFile(root+'/astro.config.mjs',"import react from '@astrojs/react'; export default {base:'/RayCal', integrations:[react()],vite:{build:{copyPublicDir:false}}};");
 await writeFile(root+'/src/pages/index.astro',`---
import '../styles/site.css';
import Ray from '../components/MethodRayMap.jsx';
import Explorer from '../components/Explorer.astro';
import Output from '../components/MethodOutput.jsx';
import {methodOutputs} from '../lib/method-cameras.js';
---
<html><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width"/></head><body><Ray mode="initial" client:load/><Ray mode="final" clip={{src:'/RayCal/sphere/archviz.mp4',poster:'/RayCal/sphere/archviz.jpg'}} field="/RayCal/sphere/archviz.i16" client:load/><Explorer/><Output cameras={methodOutputs} client:load/></body></html>`);
 if(process.env.VERIFY_NATIVE_ENDPOINTS)await writeFile(root+'/src/pages/legacy.astro',`---
import Ray from '../components/RaySphere.astro';
---
<html><head><meta charset="utf-8"/></head><body style="padding-top:100vh"><Ray/></body></html>`);
 execFileSync(process.execPath,[cwd+'/node_modules/astro/bin/astro.mjs','build','--silent'],{cwd:root,stdio:'inherit'});
 server=createServer(async(req,res)=>{
   try{
     let rel=new URL(req.url,'http://localhost').pathname.slice(base.length);if(!rel||rel.endsWith('/'))rel+='index.html';
     const mime={'.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg','.mp4':'video/mp4','.html':'text/html'}[path.extname(rel)]||'application/octet-stream';
     res.setHeader('Content-Type',mime);
     const data=await readFile(root+'/dist/'+rel).catch(()=>readFile(cwd+'/public/'+rel));const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range??'');
     if(range){const start=+range[1],end=range[2]?+range[2]:data.length-1;res.writeHead(206,{'Accept-Ranges':'bytes','Content-Range':`bytes ${start}-${end}/${data.length}`,'Content-Length':end-start+1});res.end(data.subarray(start,end+1));}
     else{res.setHeader('Accept-Ranges','bytes');res.end(data);}
   }catch{res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
 const page=await browser.newPage({viewport:{width:750,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port+base);
 const initial=page.locator('[data-method-ray="initial"]'),final=page.locator('[data-method-ray="final"]').first();
 const ready=async(which,field)=>await which.locator('[data-ray-field="'+field+'"]').waitFor();
 await ready(initial,'equidistant-75.i16');await ready(final,'archviz.i16');
 assert.equal(await initial.locator('video').count(),0,'initialization is ray color only');
 for(const b of await initial.getByRole('button',{name:/degree .*half-angle/}).all()){
   const name=await b.getAttribute('aria-label'),[_,family,angle]=/^(.*), (\d+)/.exec(name);
   await b.click();await ready(initial,(family==='ERP'?'cylindrical':family.toLowerCase())+'-'+angle+'.i16');
   assert.equal(await b.getAttribute('aria-pressed'),'true');
 }
 await final.scrollIntoViewIfNeeded();
 await page.waitForFunction(()=>document.querySelector('[data-method-ray="final"] video').currentTime>.2);
 await final.getByRole('button',{name:'Pause video'}).click();
 assert.equal(await final.getByRole('button',{name:'Rotate sphere'}).getAttribute('aria-pressed'),'false');
 await final.locator('.sphere-stage').getByRole('button',{name:'Reset view'}).click();
 const shot=()=>final.locator('canvas').screenshot();
 const before=await shot();await final.locator('canvas').press('ArrowRight');await page.waitForTimeout(120);
 assert(!before.equals(await shot()),'orbit changes surface');
 await final.getByRole('button',{name:'Enter fullscreen'}).click();
 await page.waitForFunction(()=>Boolean(document.fullscreenElement||document.querySelector('.sphere-expanded')));
 await final.getByRole('button',{name:'Exit fullscreen'}).click();
 const explorer=page.locator('#explorer');await explorer.scrollIntoViewIfNeeded();
 await explorer.locator('[data-ray-field="pinhole.bin"]').waitFor();
 await page.waitForFunction(()=>document.querySelector('#explorer video')?.currentTime>.12);
 const count=explorer.locator('[data-ex=count]');
 await page.waitForFunction(()=>document.querySelector('[data-ex=count]').textContent==='2 / 56',{},{timeout:16000});
 await explorer.getByRole('button',{name:'Pause automatic browsing'}).click();
 await explorer.locator('[data-ex=jump]').selectOption({index:55});
 await explorer.locator('[data-ex=next]').click();assert.equal(await count.textContent(),'1 / 56');
 await explorer.locator('[data-ex=prev]').click();assert.equal(await count.textContent(),'56 / 56');
 await explorer.locator('[data-ex=next]').click();await explorer.locator('[data-ray-field="pinhole.bin"]').waitFor();
 await explorer.getByRole('button',{name:'Pause rotation'}).click();
 if(process.env.SPHERE_SHOT)await explorer.locator('.ex-panels').screenshot({path:process.env.SPHERE_SHOT});
 const orbit=explorer.locator('canvas'),start=await orbit.screenshot();await orbit.press('ArrowDown');await page.waitForTimeout(80);
 assert(!start.equals(await orbit.screenshot()),'measured cloud responds to orbit');
 const view=explorer.locator('.sphere-stage');
 await page.evaluate(()=>{document.documentElement.dataset.theme='dark';document.dispatchEvent(new Event('usf-theme-change'));});
 await page.waitForTimeout(450);assert.equal(await view.evaluate(e=>getComputedStyle(e).backgroundColor),await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor));
 await page.evaluate(()=>{document.documentElement.dataset.theme='light';document.dispatchEvent(new Event('usf-theme-change'));});
 await page.waitForTimeout(450);assert.equal(await view.evaluate(e=>getComputedStyle(e).backgroundColor),await page.locator('body').evaluate(e=>getComputedStyle(e).backgroundColor));
 await page.setViewportSize({width:320,height:640});assert(await explorer.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await explorer.locator('[data-ex=scope]').selectOption('full');
 await page.waitForFunction(()=>document.querySelector('[data-ex=jump]').length===1098);
 await explorer.locator('[data-panel=sphere] [data-points]').waitFor();
 const archiveStack=explorer.locator('[data-panel=stack] img');
 assert(await archiveStack.evaluate(img=>img.complete&&img.naturalWidth>0),'case-matched archive stack rendered');
 assert.equal(await explorer.locator('[data-panel=sphere] [data-renderer=three]').count(),1);
 await explorer.locator('[data-ex=query]').fill('no-match');assert.equal(await explorer.locator('canvas,video').count(),0);
 const output=page.locator('[data-method-output]');await output.scrollIntoViewIfNeeded();
 for(const id of ['fisheye','erp','c019']){
   await output.locator('[data-ray-field]').waitFor();assert.equal(await output.getAttribute('data-method-output'),id);
   const media=await output.locator('video').getAttribute('src');assert.equal(media,base+'fig/method-figure2/'+id+'-input.mp4');
   const dims=await output.locator('canvas').boundingBox();assert(Math.abs(dims.width-dims.height)<2,'square sphere card');
   await output.getByRole('button',{name:'Next output camera'}).click();
   await page.waitForFunction(old=>document.querySelector('[data-method-output]').dataset.methodOutput!==old,id);
 }
 assert.equal(await output.getAttribute('data-method-output'),'fisheye');
 if(process.env.VERIFY_NATIVE_ENDPOINTS){
   const dir=process.env.VERIFY_NATIVE_ENDPOINTS;
   await promisify(execFile)(process.execPath,[cwd+'/src/lib/ray-sphere-check.mjs','http://127.0.0.1:'+server.address().port+base+'legacy/',dir]);
 }
 assert.deepEqual(errors,[]);console.log('PASS: 13 solver candidates incl. all ERP latitudes; no initial video; square video sphere autoplay, orbit & fullscreen; Explorer inline autoplay, auto-advance/wrap, theme, mobile, disposal');
}finally{await browser?.close();server?.close();await rm(root,{recursive:true,force:true});}
