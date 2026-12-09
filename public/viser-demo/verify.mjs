// Local HTTP only. Fail if the native player needs any remote resource or websocket.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
const server=http.createServer((req,res)=>{
  const name=req.url==='/'?'index.html':req.url.slice(1);
  if(!['index.html','capture.html','scene.html'].includes(name)){res.writeHead(404).end();return;}
  res.setHeader('Content-Type','text/html');
  res.end(fs.readFileSync(new URL(name,import.meta.url)));
});
await new Promise(done=>server.listen(0,'127.0.0.1',done));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
try {
  const p=await browser.newPage({viewport:{width:1100,height:800}}), failures=[];
  p.on('pageerror',e=>failures.push(String(e)));p.on('websocket',s=>failures.push(s.url()));
  await p.route(/^https?:\/\/(?!127\.0\.0\.1)/,r=>{failures.push(r.request().url());return r.abort()});
  await p.goto('http://127.0.0.1:'+server.address().port+'/');
  let f=p.frames().find(f=>f.url().endsWith('capture.html'));
  await f.waitForFunction(()=>window.__viserMutable?.nodeRefFromName['/Camera/Recovered ray surface']);
  await f.locator('button:has(svg.tabler-icon-player-pause-filled)').click();
  const time=f.locator('input[inputmode=decimal]'),pose=()=>f.evaluate(()=>window.__viserMutable.nodeRefFromName['/Camera'].position.toArray());
  await time.fill('2');await p.waitForTimeout(200);const first=await pose();
  await time.fill('9');await p.waitForTimeout(200);const second=await pose();assert.notDeepEqual(first,second);
  assert.equal(+await f.locator('[role=slider]').getAttribute('aria-valuenow'),9);
  await f.locator('button:has(svg.tabler-icon-player-play-filled)').click();await p.waitForTimeout(400);
  assert.ok(+await f.locator('[role=slider]').getAttribute('aria-valuenow')>9);
  await p.getByRole('button',{name:'Replica ray surface'}).click();
  await p.waitForFunction(()=>document.querySelector('iframe').contentWindow.__viserMutable?.nodeRefFromName['/Recovered sensor surface']);
  f=p.frames().find(f=>f.url().endsWith('scene.html'));
  const pos=()=>f.evaluate(()=>window.__viserMutable.camera.position.toArray());
  const start=await pos(),b=await f.locator('canvas').first().boundingBox(),cx=b.x+b.width*.48,cy=b.y+b.height*.53;
  await p.mouse.move(cx,cy);await p.mouse.down();await p.mouse.move(cx+90,cy+45,{steps:12});await p.mouse.up();await p.waitForTimeout(800);const end=await pos();assert.notDeepEqual(start,end);
  const zoom=()=>f.evaluate(()=>window.__viserMutable.cameraControl.distance);
  const z0=await zoom();await p.mouse.wheel(0,300);await p.waitForTimeout(800);const z1=await zoom();assert.ok(Math.abs(z0-z1)>.01);
  await f.getByRole('button',{name:'Show scene tree'}).filter({visible:true}).click();
  const eye=f.getByText('/Sample bearings',{exact:true}).locator('..').locator('svg[class*=eye]').first();
  await eye.click(); await f.waitForFunction(()=>window.__viserMutable.nodeRefFromName['/Sample bearings'].visible===false);
  assert.deepEqual(failures,[]);console.log(JSON.stringify({ok:true,seekSeconds:[2,9],cameraCenters:[first,second],orbitChanged:true,zoom:[z0,z1],bearingVisibility:false,unexpectedRequestsOrErrors:failures},null,2));
} finally {await browser.close();server.close()}
