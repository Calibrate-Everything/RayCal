// Serve a built Astro page under its real project base, without exposing it on the LAN.
// Pass a dist directory; POSTER_PNG=/tmp/opt.png also captures the native joint reconstruction.
import { chromium } from 'playwright';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
const dir=path.resolve(process.argv[2]||'dist'),base='/RayCal/';
const server=createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    assert(url.pathname.startsWith(base));
    const name=path.resolve(dir,decodeURIComponent(url.pathname.slice(base.length)) || 'index.html');
    assert(name.startsWith(dir+path.sep));
    const bytes=await readFile(name);
    const mime={'.js':'text/javascript','.html':'text/html','.webp':'image/webp','.css':'text/css','.json':'application/json'};
    res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream'}).end(bytes);
  } catch {res.writeHead(404).end();}
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
  const page=await browser.newPage({viewport:{width:1000,height:780}}),requests=[],external=[];
  page.on('request',r=>requests.push(r.url()));
  page.on('websocket',s=>external.push(s.url()));
  await page.route(/^https?:\/\//,r=>{
    if(new URL(r.request().url()).origin===origin)return r.continue();
    external.push(r.request().url());return r.abort();
  });
  await page.goto(origin+base);const lab=page.locator('[data-opt-lab]');

  assert(!requests.some(u=>u.endsWith('/optimization.html')));
  await page.locator('[data-stage=state]').click({position:{x:8,y:8}});await lab.locator('[data-seek]').waitFor({timeout:35000});
  const frame=page.frames().find(f=>f.url().endsWith('optimization.html'));
  const rows=JSON.parse(await readFile(new URL('../src/lib/optimization-states.json',import.meta.url)));
  const sample=async()=>frame.evaluate(()=>{
    const read=(name,index)=>{
      const node=window.__viserMutable.nodeRefFromName[name];
      let v;
      node.traverse(o=>{
        const p=o.geometry?.attributes?.position;
        if(p){const n=index===null?Math.floor(p.count/2):index;const x=node.position.clone().fromBufferAttribute(p,n);v=(name==='/Ray map'?x.applyQuaternion(node.quaternion).add(node.position):x).toArray()}
      });return v;
    };
    return {ray:read('/Ray map',null),center:read('/Camera centers',4),landmark:read('/3D landmarks',0)};
  });
  // Float32 upload: absolute 1e-5 near the scene, relative 1e-5 for landmarks near infinity.
  const near=(v,e)=>Math.abs(v-e)<1e-5*Math.max(1,Math.abs(e));
  async function check(n){
    const expected=rows[n], deadline=Date.now()+4500;
    let got;
    while(Date.now()<deadline){
      got=await sample();
      if(Object.keys(expected.probes).every(k=>got[k]?.every((v,i)=>near(v,expected.probes[k][i]))))break;
      await page.waitForTimeout(100);
    }
    for(const k of Object.keys(expected.probes))assert(got[k]?.every((v,i)=>near(v,expected.probes[k][i])),JSON.stringify({n,k,got,expected}));
    assert.equal(await lab.locator('[data-count]').textContent(),expected.landmarks.toLocaleString('en-US'));
  }
  async function step(n){
    await lab.locator('[data-seek]').fill(String(n));
    await lab.locator('[data-outcome]').getByText('State '+(n+1)+' / '+rows.length,{exact:true}).waitFor();
    await check(n);
  }
  await check(0);await step(1);await lab.locator('[data-next]').click();await check(2);
  const bg=()=>frame.locator('canvas').first().evaluate(el=>{
    for(let p=el;p;p=p.parentElement){const c=getComputedStyle(p).backgroundColor;if(!['transparent','rgba(0, 0, 0, 0)'].includes(c))return c}
  });
  const last=rows.length-1,mid=Math.floor(last/2);
  await step(last);
  for(const theme of ['dark','light']){
    await page.evaluate(t=>{document.documentElement.dataset.theme=t;document.dispatchEvent(new Event('usf-theme-change'))},theme);
    await frame.waitForFunction(t=>document.documentElement.dataset.mantineColorScheme===t,theme);
    assert.equal(await bg(),undefined,'The Viser canvas and its wrappers must all be transparent.');
    // Even transparent CSS boxes can acquire an opaque UA backdrop when the
    // containing iframe and its document disagree about the color scheme.
    const shot=await lab.locator('.opt-stage').screenshot();
    const blended=await page.evaluate(async png=>{
      const img=new Image();img.src='data:image/png;base64,'+png;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
      const {data}=ctx.getImageData(0,0,img.width,img.height);
      const rgb=getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
      let matches=0;for(let i=0;i<data.length;i+=4)if(rgb.every((n,j)=>n===data[i+j]))matches++;
      return matches/(img.width*img.height);
    },shot.toString('base64'));
    assert(blended>.4,'Expected page background behind the geometry, measured '+blended);
    if(process.env.POSTER_PNG)await frame.locator('canvas').first().screenshot({path:process.env.POSTER_PNG.replace('.png','-'+theme+'.png'),style:'.mantine-Notification-root{visibility:hidden!important}'});
  }
  await step(mid);await step(last);await step(0);
  // Golden membership and endpoint values from archive active[state] & observed[frame].
  const capture=lab.locator('[data-capture]'),obs=lab.locator('[data-observations]');
  await obs.check();
  for(const [state,f,count,end] of [[0,0,46,[-.15055901,.53217107,.43730953]],[95,29,856,[1.47070253,.46694562,1.26017189]]]){
    await lab.locator('[data-seek]').fill(String(state));await capture.fill(String(f));
    await frame.waitForFunction(({count,end})=>{
      const v=window.__viserMutable,node=v.nodeRefFromName['/Observations'];let match=false;
      node?.traverse(o=>{const a=o.geometry?.attributes;if(a?.instanceStart){
        const start=a.instanceStart,p=a.instanceEnd,last=p.count-1,rig=v.nodeRefFromName['/Ray map'].position;
        match=node.visible && p.count===count && Math.hypot(start.getX(0)-rig.x,start.getY(0)-rig.y,start.getZ(0)-rig.z)<1e-5 &&
          [p.getX(last),p.getY(last),p.getZ(last)].every((v,i)=>Math.abs(v-end[i])<1e-5);
      }});return match;
    },{count,end});
  }
  await obs.uncheck();await frame.waitForFunction(()=>!window.__viserMutable.nodeRefFromName['/Observations'].visible);
  await capture.fill('10');await lab.locator('[data-seek]').fill('10');
  for(const [clock,moving,fixed] of [['state','[data-seek]','[data-capture]'],['capture','[data-capture]','[data-seek]']]){
    const frozen=await lab.locator(fixed).inputValue(),initial=await lab.locator(moving).inputValue();
    const play=lab.locator('[data-play='+clock+']');await play.click();
    await page.waitForFunction(({s,v})=>document.querySelector(s).value!==v,{s:moving,v:initial});
    await play.click();assert.equal(await lab.locator(fixed).inputValue(),frozen);
  }
  const pos=()=>frame.evaluate(()=>window.__viserMutable.camera.position.toArray());
  await lab.locator('iframe').scrollIntoViewIfNeeded();
  await page.evaluate(()=>window.scrollBy({top:-40,behavior:'instant'}));
  const start=await pos(),box=await frame.locator('canvas').first().boundingBox();
  await page.mouse.move(box.x+box.width*.6,box.y+box.height*.55);await page.mouse.down();
  await page.mouse.move(box.x+box.width*.7,box.y+box.height*.63,{steps:12});await page.mouse.up();await page.waitForTimeout(450);
  assert.notDeepEqual(await pos(),start);
  assert.deepEqual(external,[]);console.log('PASS: 3 geometry layers match source at 0, 1, 2, '+mid+', '+last+' and rewind; native light/dark viewport, orbit, offline loading, independent clocks, and measured observation edges.');
}finally{await browser.close();server.close();}
