// Run against an isolated Astro build/preview: SITE_URL=http://127.0.0.1:4321/RayCal/ node tools/check-atlas-observer.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = process.env.SITE_URL;
if (!url) throw Error('Set SITE_URL to the RayCal preview URL');
const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
const diff = (a,b) => Math.max(...a.map((v,i)=>Math.abs(v-b[i])));
const max = (a,b) => assert(diff(a,b)<1e-6, 'unexpected change in rendered matrix');
const snapshot = page => page.evaluate(() => window.snapshotAtlasObserver());
const center = async locator => {
  const box = await locator.boundingBox();
  return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)};
};
const waitView = (page,old) => page.waitForFunction(old => {
  const view = window.snapshotAtlasObserver().views.map;
  return view && view.some((v,i)=>Math.abs(v-old[i])>.01);
},old);
const waitPose = (page,old) => page.waitForFunction(old =>
  window.atlasObserverGL.pose.some((v,i)=>Math.abs(v-old[i])>1e-5),old);

async function setup(options) {
  const page = await browser.newPage(options);
  const errors = [];
  page.on('pageerror',error=>errors.push(error));
  await page.addInitScript(() => {
    const state = window.atlasObserverGL = {views:{},zoom:{},mapModelView:null,pose:null,sensor:null};
    window.snapshotAtlasObserver = () => {
      const copy = structuredClone(state);
      const {mapModelView:m,pose:p} = copy;
      // The globe shaders use modelViewMatrix, not viewMatrix. Their local
      // transform is the same rigid optical pose as the capture shader.
      // Remove it on the right: view = modelView × inverse(pose).
      if (m && p) copy.views.map = [0,1,2].flatMap(c =>
        [0,1,2,3].map(r=>m[r]*p[c]+m[r+4]*p[c+3]+m[r+8]*p[c+6]));
      return copy;
    };
    const proto = WebGL2RenderingContext.prototype;
    const get = proto.getUniformLocation, m3 = proto.uniformMatrix3fv, m4 = proto.uniformMatrix4fv;
    const watches = new WeakMap(), projectionProgram = new WeakMap(), projections = new WeakMap();
    const contexts = new WeakMap();
    // Three can cache a projection upload across many draws. Sample the
    // cached scene projection at the draw, not only when its uniform changes.
    const ctx = gl => {
      if (!contexts.has(gl)) contexts.set(gl,{});
      return contexts.get(gl);
    };
    const use = proto.useProgram, bind = proto.bindFramebuffer;
    proto.useProgram = function(program) {
      ctx(this).program = program;
      return use.call(this,program);
    };
    proto.bindFramebuffer = function(target,fb) {
      if (target !== this.READ_FRAMEBUFFER) ctx(this).framebuffer = fb;
      return bind.call(this,target,fb);
    };
    for (const method of ['drawElements','drawArrays']) {
      const original = proto[method];
      proto[method] = function(...args) {
        const {program,framebuffer} = ctx(this), sample = projections.get(program);
        if (sample && framebuffer && this.canvas.closest('.atlas')?.dataset.phase === 'transition') {
          const range = window.atlasTransitionZoom?.[sample.pane];
          if (range) {range.count++;range.min=Math.min(range.min,sample.z);range.max=Math.max(range.max,sample.z);}
        }
        return original.apply(this,args);
      };
    }
    proto.getUniformLocation = function(program,name) {
      const location = get.call(this,program,name);
      if (location && ['pose','viewMatrix','modelViewMatrix','projectionMatrix'].includes(name)) watches.set(location,name);
      if (location && name === 'projectionMatrix') projectionProgram.set(location,program);
      return location;
    };
    proto.uniformMatrix3fv = function(location,transpose,value,...rest) {
      if (watches.get(location)==='pose' && this.canvas.closest('[data-viewport="capture"]')) {
        state.pose = [...value];
      }
      return m3.call(this,location,transpose,value,...rest);
    };
    proto.uniformMatrix4fv = function(location,transpose,value,...rest) {
      const uniform = watches.get(location);
      if (uniform) {
        const pane = this.canvas.closest('[data-viewport]')?.dataset.viewport;
        if (pane && uniform === 'projectionMatrix') {
          const nominal=this.canvas.parentElement.clientHeight;
          if (nominal) {
            state.zoom[pane] = value[5] * parseFloat(this.canvas.style.height) /
              nominal * Math.tan(35 * Math.PI / 360);
            projections.set(projectionProgram.get(location),{pane,z:state.zoom[pane]});
          }
        } else if (pane === 'capture' && uniform === 'modelViewMatrix') state.sensor = [...value];
        else if (pane === 'map' && uniform === 'modelViewMatrix') state.mapModelView = [...value];
        else if (pane === 'body' && uniform === 'viewMatrix') state.views.body = [...value].slice(0,12);
      }
      return m4.call(this,location,transpose,value,...rest);
    };
  });
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const atlas = page.locator('#ray-map .atlas');
  const pane = name => atlas.locator('[data-viewport="'+name+'"]');
  await pane('map').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=> {
    const {views,pose,sensor} = window.snapshotAtlasObserver();
    return views.map && views.body && pose && sensor;
  }).catch(async error => {
    throw new Error(JSON.stringify({
      readout:await atlas.locator('[data-readout]').textContent(),
      state:await snapshot(page),
      errors:errors.map(String),
    }),{cause:error});
  });
  return {page,atlas,pane,errors};
}

async function desktop() {
  const {page,atlas,pane,errors} = await setup({viewport:{width:1140,height:850}});
  const play = atlas.locator('[data-play]');
  await play.evaluate(el=>el.click()); // pause without scrolling away from the grab point
  await page.waitForSelector('.atlas[data-auto=false][data-phase=steady]');
  const capture = await center(pane('capture'));
  let before = await snapshot(page);
  await page.mouse.move(capture.x,capture.y);
  await page.mouse.down({button:'right'});
  await page.mouse.move(capture.x+39,capture.y-13,{steps:3});
  await page.mouse.up({button:'right'});
  assert.equal(await pane('capture').evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{
    bubbles:true,cancelable:true,deltaY:30,
  }))),false,'capture wheel controls zoom');
  await page.waitForFunction(z=>window.atlasObserverGL.zoom.capture<z-.02,before.zoom.capture);
  await page.waitForTimeout(80);
  max((await snapshot(page)).views.map,before.views.map);
  const p = await center(pane('map'));
  await page.mouse.move(p.x,p.y);
  before = await snapshot(page);
  await page.mouse.down({button:'right'});
  let after = await snapshot(page);
  max(after.views.map,before.views.map); // no snap on down
  await page.mouse.move(p.x+54,p.y-20,{steps:5});
  await waitView(page,before.views.map);
  after = await snapshot(page);
  assert(diff(after.views.map,before.views.map)>.1);
  max(after.views.map,after.views.body);
  max(after.pose,before.pose);
  max(after.sensor,before.sensor);
  await page.mouse.up({button:'right'});
  await page.waitForTimeout(2150);
  let current = await snapshot(page);
  max(current.pose,before.pose); // Pause does not implicitly resume
  max(current.views.map,after.views.map);

  await page.mouse.wheel(0,-95);
  await page.waitForFunction(z=>window.atlasObserverGL.zoom.map>z+.08,before.zoom.map);
  const zoomed = await snapshot(page);
  max(zoomed.views.map,after.views.map);
  max(zoomed.pose,before.pose);
  assert(Math.abs(zoomed.zoom.map-zoomed.zoom.body)<1e-5);
  assert(Math.abs(zoomed.zoom.capture-zoomed.zoom.map)<1e-5);
  const body = await center(pane('body'));
  await page.mouse.move(body.x,body.y);
  await page.mouse.wheel(0,45);
  await page.waitForFunction(z=>window.atlasObserverGL.zoom.map<z-.04,zoomed.zoom.map);
  const expected = (await snapshot(page)).zoom;
  assert(Math.abs(expected.map-expected.body)<1e-5);
  assert(Math.abs(expected.capture-expected.map)<1e-5);

  await page.evaluate(()=>{
    window.atlasTransitionZoom=Object.fromEntries(['map','body','capture'].map(p=>[p,{count:0,min:Infinity,max:-Infinity}]));
  });
  await atlas.locator('.dot').nth(1).click();
  await page.waitForSelector('.atlas[data-current="1"][data-phase=steady]');
  const transitionZoom = await page.evaluate(()=> {
    const samples = window.atlasTransitionZoom;
    delete window.atlasTransitionZoom;
    return samples;
  });
  for (const panel of ['map','body','capture']) {
    const {count,min,max} = transitionZoom[panel];
    assert(count>4,'expected scene draws during crossfade: '+panel);
    assert(Math.abs(min-expected[panel])<1e-5 && Math.abs(max-expected[panel])<1e-5,
      'unexpected zoom during crossfade: '+panel+' '+JSON.stringify({min,max,expected:expected[panel]}));
  }
  await page.setViewportSize({width:920,height:810});
  await pane('body').scrollIntoViewIfNeeded();
  await page.waitForTimeout(150);
  current = await snapshot(page);
  max(current.views.map,after.views.map);
  max(current.views.body,after.views.body);
  max(current.pose,before.pose);
  for (const panel of ['map','body','capture']) assert(Math.abs(current.zoom[panel]-expected[panel])<1e-5);

  // Auto must hold the last rendered capture throughout inspection and dwell.
  await play.evaluate(el=>el.click());
  await page.waitForFunction(()=>+document.querySelector('.atlas').dataset.progress>=5);
  const q = await center(pane('body'));
  await page.mouse.move(q.x,q.y);
  await page.mouse.down({button:'right'});
  const held = await snapshot(page);
  const progress = await atlas.getAttribute('data-progress');
  await page.mouse.move(q.x-31,q.y+15,{steps:4});
  await waitView(page,held.views.map);
  await page.waitForTimeout(275);
  const afterDrag = await snapshot(page);
  max(afterDrag.pose,held.pose);
  assert.equal(await atlas.getAttribute('data-progress'),progress);
  await page.mouse.up({button:'right'});
  const released = Date.now();
  await page.waitForTimeout(1200);
  max((await snapshot(page)).pose,held.pose);
  assert.equal(await atlas.getAttribute('data-progress'),progress);
  await waitPose(page,held.pose);
  const resumedAfter = Date.now()-released;
  assert(resumedAfter>=1900 && resumedAfter<3500,'auto resumed after '+resumedAfter+' ms');
  max((await snapshot(page)).views.map,afterDrag.views.map);
  // An in-flight family change must finish even while the observer is held.
  await play.evaluate(el=>el.click());
  await atlas.locator('.dot').nth(2).evaluate(el=>el.click());
  await page.waitForSelector('.atlas[data-phase=transition]');
  await page.mouse.move(q.x,q.y);
  await page.mouse.down({button:'right'});
  await page.mouse.move(q.x+27,q.y-16,{steps:3});
  await page.waitForSelector('.atlas[data-current="2"][data-phase=steady]',{timeout:3500});
  assert.equal(await atlas.locator('[data-family]').evaluate(el=>el.style.filter),'');
  await page.mouse.up({button:'right'});
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS desktop: right-drag and wheel zoom synchronize viewers, capture input not hijacked, family/resize persistence, uninterrupted crossfade, Pause and Auto dwell ('+resumedAfter+' ms)');
}

async function mobile() {
  const {page,pane,atlas,errors} = await setup({
    viewport:{width:390,height:844},hasTouch:true,isMobile:true,reducedMotion:'reduce',
  });
  const session = await page.context().newCDPSession(page);
  const touch = (type,...touchPoints) => session.send('Input.dispatchTouchEvent',{type,touchPoints});
  const point = (id,x,y) => ({id,x,y});
  const p = await center(pane('map'));
  const b = await center(pane('body'));
  const before = await snapshot(page);
  const a = point(1,p.x,p.y), c = point(2,b.x,b.y);
  await touch('touchStart',a);
  await touch('touchStart',a,c); // cross-panel fingers use one shared observer
  max((await snapshot(page)).views.map,before.views.map);
  await touch('touchMove',point(1,a.x+4,a.y-20),point(2,c.x+42,c.y-20));
  await waitView(page,before.views.map);
  const after = await snapshot(page);
  max(after.views.map,after.views.body);
  max(after.pose,before.pose);
  max(after.sensor,before.sensor);
  assert(after.zoom.map>before.zoom.map+.08,'pinch must zoom with centroid orbit');
  assert(Math.abs(after.zoom.body-after.zoom.map)<1e-5);
  assert(Math.abs(after.zoom.capture-after.zoom.map)<1e-5);
  await touch('touchEnd',point(2,c.x+42,c.y-20));
  await touch('touchMove',point(2,c.x+45,c.y+10));
  await touch('touchEnd');
  await page.waitForTimeout(120);
  const released = await snapshot(page);
  max(released.views.map,after.views.map);
  max(released.pose,before.pose);
  assert(Math.abs(released.zoom.map-after.zoom.map)<1e-5);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await atlas.locator('.dot').nth(1).evaluate(el=>el.click());
  await page.waitForSelector('.atlas[data-phase=transition]');
  await touch('touchStart',a);
  await touch('touchStart',a,c);
  await touch('touchMove',point(1,a.x-10,a.y),point(2,c.x+10,c.y));
  await page.waitForSelector('.atlas[data-current="1"][data-phase=steady]',{timeout:3500});
  await touch('touchEnd');
  const pinched=await snapshot(page);
  assert(pinched.zoom.map>released.zoom.map,'pinch during transition updates zoom');
  await page.waitForSelector('.atlas[data-current="1"][data-phase=steady]');
  max((await snapshot(page)).views.map,after.views.map);
  assert(Math.abs((await snapshot(page)).zoom.map-pinched.zoom.map)<1e-5);

  await touch('touchStart',point(3,p.x,p.y));
  await touch('touchMove',point(3,p.x+25,p.y+25));
  await touch('touchEnd');
  await waitPose(page,before.pose);
  max((await snapshot(page)).views.map,after.views.map);
  const sensor = await center(pane('capture'));
  const original = await snapshot(page);
  const s1 = point(4,sensor.x-23,sensor.y), s2 = point(5,sensor.x+23,sensor.y);
  await touch('touchStart',s1);
  await touch('touchStart',s1,s2);
  await touch('touchMove',point(4,sensor.x-46,sensor.y+20),point(5,sensor.x+52,sensor.y+20));
  await touch('touchEnd');
  await page.waitForTimeout(100);
  const unchanged = await snapshot(page);
  max(unchanged.views.map,original.views.map);
  max(unchanged.pose,original.pose);
  assert(unchanged.zoom.capture>original.zoom.capture);
  assert(Math.abs(unchanged.zoom.capture-unchanged.zoom.map)<1e-5);
  await page.touchscreen.tap(sensor.x,sensor.y);
  await page.waitForSelector('.atlas[data-pick-source=capture]');
  assert.equal(await atlas.locator('.atlas-world').evaluate(el=>getComputedStyle(el).touchAction),'auto');
  assert.equal(await atlas.locator('figcaption').first().evaluate(el=>getComputedStyle(el).touchAction),'auto');
  for (const name of ['map','body','capture']) {
    assert.equal(await pane(name).evaluate(el=>getComputedStyle(el).touchAction),'none');
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log('PASS mobile Chromium: two-finger orbit and pinch zoom, no snap or phantom drag on finger lift, single-finger drag/tap intact, touch CSS scoped to panels');
}

try {
  await desktop();
  await mobile();
} finally {
  await browser.close();
}
