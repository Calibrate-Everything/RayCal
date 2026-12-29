// Exercise the production WebGL transition and sample actual Chromium paint.
// Bright swatches force deterministic, genuine overlap (including above the
// nominal viewport) without pinning the test to the shader's current colors.
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, resolve, sep} from 'node:path';
import {chromium, webkit} from 'playwright';
import {project} from '../src/lib/project.js';

const root = resolve(process.argv[2] || 'dist');
const base = process.env.RAYCAL_BASE_PATH || project.base;
const mime = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.webp':'image/webp',
  '.svg':'image/svg+xml', '.woff2':'font/woff2', '.jpg':'image/jpeg', '.png':'image/png', '.txt':'text/plain'};
const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    assert(path.startsWith(base));
    const file = resolve(root, path.slice(base.length) + (path.endsWith('/') ? 'index.html' : ''));
    assert(file.startsWith(root + sep));
    const info = await stat(file);
    assert(info.isFile());
    res.writeHead(200, {'Content-Type':mime[extname(file)] || 'application/octet-stream'});
    const stream = createReadStream(file);
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch {
    res.writeHead(404).end();
  }
});

// Read real UI in its normal position, including pixels with no canvas
// behind them. Laplacian energy measures sharp edges in text/icons.
async function sharpness(page, boxes) {
  const png = await page.screenshot({scale:'css'});
  const energies = await page.evaluate(async ({data,boxes}) => {
    const img = new Image(); img.src='data:image/png;base64,'+data; await img.decode();
    const c=document.createElement('canvas'); c.width=img.width; c.height=img.height;
    const ctx=c.getContext('2d'); ctx.drawImage(img,0,0);
    return boxes.map(({x,y,width,height})=>{
      const {data:w}=ctx.getImageData(x,y,width,height);
      let sum=0;
      for(let j=1;j<height-1;j++)for(let i=1;i<width-1;i++){
        const k=4*(j*width+i);
        const d=4*w[k]-w[k-4]-w[k+4]-w[k-width*4]-w[k+width*4]; sum+=d*d;
      }
      return sum/(width*height);
    });
  }, {data:png.toString('base64'),boxes});
  return {energies,png};
}

async function pixels(page, points) {
  const png = await page.screenshot({scale:'css'});
  return page.evaluate(async ({png, points}) => {
    const pic = new Image();
    pic.src = 'data:image/png;base64,' + png;
    await pic.decode();
    const canvas = document.createElement('canvas');
    canvas.width = pic.naturalWidth;
    canvas.height = pic.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(pic, 0, 0);
    return points.map(([x, y]) => [...ctx.getImageData(Math.floor(x), Math.floor(y), 1, 1).data]);
  }, {png:png.toString('base64'), points});
}

await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = process.env.ATLAS_REVIEW_URL || 'http://127.0.0.1:' + server.address().port + base;
const useWebKit = process.env.ATLAS_ENGINE === 'webkit';
let browser;
try {
  browser = await (useWebKit ? webkit : chromium).launch(useWebKit ? {} : {args:['--enable-unsafe-swiftshader']});
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      viewport: mobile ? {width:390, height:844} : {width:1280, height:900},
      deviceScaleFactor:1, colorScheme:'light', isMobile:mobile, hasTouch:mobile,
    });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      // Freeze the blank page before loading any WebGL work. Reading Date.now()
      // from a busy page and later pausing at that value + 2s races the GPU.
      // This virtual hour precedes navigation; it is not a real-time wait.
      await page.clock.install({time:new Date('2025-01-01T00:00:00Z')});
      await page.clock.pauseAt(new Date('2025-01-01T01:00:00Z'));
      await page.goto(url + '#ray-map', {waitUntil:'domcontentloaded'});
      const atlas = page.locator('.atlas');
      const stage = atlas.locator('.atlas-stage');
      const map = stage.locator('[data-viewport=map]');
      const lanes = stage.locator('canvas[data-ray-atlas-overdraw]');
      await atlas.waitFor();
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      // Visit the actual overlap targets before sampling them. A deep link
      // can skip the video entirely, leaving it hidden pending first entry.
      for (const unit of [page.locator('#video .clip'), atlas.locator('header'), stage]) {
        await unit.evaluate(el => el.scrollIntoView({behavior:'instant', block:'center'}));
        if (unit === stage) await page.waitForSelector('.atlas[data-ready=true]', {timeout:45_000});
        // IntersectionObserver runs in the browser; the stage also needs a
        // virtual rAF to draw its first frame. Bound this by real runner time.
        const deadline = performance.now() + 15_000;
        do {
          await page.clock.runFor(34);
          if (await unit.evaluate(el => !el.closest('[data-arrival-pending]'))) break;
          assert(performance.now() < deadline, 'Entrance still pending: ' + unit);
        } while (true);
      }
      await page.waitForSelector('.atlas[data-ready=true][data-phase=steady]', {timeout:45_000});
      await stage.evaluate(el => {
        el.scrollIntoView({behavior:'instant', block:'center'});
        // Keep an independent, translated stacking context on the stage,
        // as can happen when a transition starts during section arrival.
        for (const animation of document.getAnimations()) if (animation.id === 'section-arrival') animation.finish();
        el.style.translate = '0 11px';
        el.style.opacity = '.97';
      });
      const play = stage.locator('[data-play]');
      await play.evaluate(el => {if (el.getAttribute('aria-checked')==='true') el.click()});
      // Use the real overscan intersection, including the second row on
      // phones. Only test backgrounds are opaque; do not move either lane.
      async function bodyInFront(){
        const body=stage.locator('[data-viewport=body] canvas'), capture=stage.locator('[data-viewport=capture] canvas');
        const [a,b]=await Promise.all([body.boundingBox(),capture.boundingBox()]);
        const x=(Math.max(a.x,b.x,0)+Math.min(a.x+a.width,b.x+b.width,page.viewportSize().width))/2;
        const y=(Math.max(a.y,b.y,0)+Math.min(a.y+a.height,b.y+b.height,page.viewportSize().height))/2;
        assert([a,b].every(r=>x>r.x&&x<r.x+r.width&&y>r.y&&y<r.y+r.height));
        const colors=await page.addStyleTag({content:'.atlas-stage [data-viewport=body] canvas{background:#eb0aca !important}.atlas-stage [data-viewport=capture] canvas{background:#2aee10 !important}'});
        const points=[[x,y],[x+2,y],[x,y+2]];
        const both=await pixels(page,points);
        const hide=await page.addStyleTag({content:'.atlas-stage [data-viewport=capture] canvas{visibility:hidden}'});
        const bodyOnly=await pixels(page,points);
        await hide.evaluate(el=>el.remove());
        const hideBody=await page.addStyleTag({content:'.atlas-stage [data-viewport=body] canvas{visibility:hidden}'});
        const captureOnly=await pixels(page,points);
        await hideBody.evaluate(el=>el.remove());await colors.evaluate(el=>el.remove());
        assert.deepEqual(both,bodyOnly,'camera paints in front of capture');
        assert.notDeepEqual(both,captureOnly,'negative control exposes the capture');
      }
      const dot = atlas.getByRole('button', {name:'Show 2: Fisheye'});
      const current = Number(await atlas.getAttribute('data-current'));
      const target = current === 1 ? 2 : 1;
      const change = atlas.locator('.dot').nth(target);
      const originalCanvases = await page.locator('canvas').evaluateAll(cs=>{window.__atlasCanvasBaseline=new Set(cs);return cs.length});
      await page.clock.fastForward(2000);
      await change.evaluate(el => el.click());
      await page.clock.fastForward(240);
      assert.equal(await atlas.getAttribute('data-phase'), 'transition');
      assert.equal(await lanes.count(), 3);
      assert.equal(await stage.locator('canvas:popover-open').count(), 3);
      await atlas.locator('header').evaluate(el=>window.scrollBy({top:el.getBoundingClientRect().top-85,behavior:'instant'}));
      await page.clock.fastForward(240);
      await page.clock.runFor(34);

      const boxes = await page.evaluate(()=>['[data-section-home]','.atlas h2','.atlas .paging'].map(sel=>{
        const r=document.querySelector(sel).getBoundingClientRect();
        const x=Math.max(0,Math.ceil(r.left)), y=Math.max(0,Math.ceil(r.top));
        return {x,y,width:Math.floor(Math.min(innerWidth,r.right))-x,height:Math.floor(Math.min(innerHeight,r.bottom))-y};
      }));
      assert(boxes.every(b=>b.width>10&&b.height>6),JSON.stringify(boxes));
      assert.equal(await page.locator('canvas').evaluateAll(cs=>cs.filter(c=>window.__atlasCanvasBaseline.has(c)).length),originalCanvases);
      assert.equal(await page.locator('canvas').count(),originalCanvases,'no extra decorative canvas during defocus');
      assert.equal(await page.locator('canvas:popover-open').count(),3,'only original WebGL surfaces are promoted');
      const on=await sharpness(page,boxes);
      const disable=await page.addStyleTag({content:'html,body,#ray-map,.atlas,[data-atlas-intro],[data-atlas-intro] *,[data-section-home],[data-section-nav] {filter:none !important}'});
      const off=await sharpness(page,boxes);
      await disable.evaluate(el=>el.remove());
      console.log('UI edge energy (during transition / unfiltered reference)',on.energies,off.energies);
      for(let i=0;i<boxes.length;i++)assert(off.energies[i]>80 && on.energies[i]>=off.energies[i]*.9,'section heading, selector and nav must stay sharp: region '+i);
      if(process.env.ATLAS_SCREEN_DIR) {
        const {writeFile,mkdir}=await import('node:fs/promises'), dir=process.env.ATLAS_SCREEN_DIR;
        await mkdir(dir,{recursive:true});
        const prefix=dir+'/'+(useWebKit?'webkit':'chromium')+'-'+(mobile?'phone':'desktop');
        await writeFile(prefix+'-on.png',on.png);await writeFile(prefix+'-off.png',off.png);
      }
      await stage.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.clock.runFor(34);
      const locationError = async () => lanes.evaluateAll(canvases => Math.max(...canvases.map(canvas => {
        const box = canvas.getBoundingClientRect(), host = canvas.parentElement.getBoundingClientRect();
        return Math.max(Math.abs(box.left - host.left - parseFloat(canvas.style.left)),
          Math.abs(box.top - host.top - parseFloat(canvas.style.top)));
      })));
      assert(await locationError() < 1, 'promoted bitmap follows its translated host');
      await page.evaluate(() => scrollBy({top:24, behavior:'instant'}));
      await page.clock.runFor(34);
      assert(await locationError() < 1, 'promoted bitmap follows page scrolling');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0,
        'promoted overscan does not create horizontal scrolling');

      // Confirm real WebGL pixels survive the promotion before adding the
      // deterministic overlap swatches. Compare the same frozen frame.
      const capture = stage.locator('[data-viewport=capture]');
      const captureBox = await capture.boundingBox();
      const scenePoints = [.4,.5,.6].flatMap(u => [.4,.5,.6].map(v =>
        [captureBox.x + u * captureBox.width, captureBox.y + v * captureBox.height]));
      assert(scenePoints.every(([x,y]) => x > 0 && x < page.viewportSize().width &&
        y > 0 && y < page.viewportSize().height), 'capture probe is in the viewport');
      const scene = await pixels(page, scenePoints);
      const hideCanvas = await page.addStyleTag({content:'.atlas-stage canvas {visibility:hidden}'});
      const blank = await pixels(page, scenePoints);
      await hideCanvas.evaluate(el => el.remove());
      assert(scene.some((p,i) => p.slice(0,3).some((v,c) => Math.abs(v - blank[i][c]) > 9)),
        'top layer retains real optical color/alpha');
      const navMenu = page.locator('[data-section-menu]');
      if (mobile) {
        await navMenu.tap();
        assert.equal(await navMenu.getAttribute('aria-expanded'), 'true');
        await page.keyboard.press('Escape');
        assert.equal(await navMenu.getAttribute('aria-expanded'), 'false');
      }
      // The expanded mobile menu intentionally paints an opaque panel, so
      // test the sticky home link without the dropdown masking other probes.
      const navLink = page.locator(mobile ? '[data-section-home]' : '[data-section-links] a[href="#ray-map"]');
      const crossingUI = [atlas.locator('header'), dot, page.locator('#video .clip'), navLink];
      // Probe one real stacking context at a time. Moving all four whole
      // sections while measuring them made mobile scroll anchoring, clipping
      // and translated ancestors interfere with the negative control.
      // Geometry and real bitmap alpha were independently verified above.
      const green=([r,g,b,a])=>r<55&&g>220&&b<105&&a===255;
      const testStyle=await page.addStyleTag({content:`
        html,body{overflow-anchor:none!important;scroll-behavior:auto!important}
        #ray-map [data-atlas-intro],#video{position:relative;z-index:10}
        .atlas-stage canvas[data-ray-atlas-overdraw]:popover-open{
          position:fixed!important;inset:0!important;margin:0!important;
          translate:none!important;width:100vw!important;height:100dvh!important;
          background-color:#ef10a4!important
        }
        [data-paint-probe]{position:absolute;display:block;top:50%;left:50%;width:16px;height:16px;
          transform:translate(-50%,-50%);background:#00ff39;pointer-events:none;z-index:9999}
      `});
      for(const locator of crossingUI){
        // Do not scroll away and stop the running exhibit. Align only this
        // particular component with the visible, above-stage test point.
        const point=[Math.floor(page.viewportSize().width/2),Math.floor(page.viewportSize().height*.40)];
        const original=await locator.evaluate((el,[x,y])=>{
          const saved=el.getAttribute('style');
          if(getComputedStyle(el).position==='static')el.style.position='relative';
          const chip=document.createElement('span');chip.dataset.paintProbe='';el.append(chip);
          const rect=chip.getBoundingClientRect();
          el.style.setProperty('translate', (x-rect.x-rect.width/2)+'px '+(y-rect.y-rect.height/2)+'px','important');
          return saved;
        },point);
        // Mobile screenshot coordinates can differ from DOM client rects
        // after focus scroll. Locate the unique contiguous sentinel in the
        // screenshot, then sample exactly the same screenshot pixel in front.
        await lanes.evaluateAll(cs=>cs.forEach(c=>{c.hidePopover();c.removeAttribute('popover')}));
        const {data,info}=await sharp(await page.screenshot({scale:'css'})).removeAlpha().raw().toBuffer({resolveWithObject:true});
        const isChip=(x,y)=>{const j=(y*info.width+x)*3;return green([data[j],data[j+1],data[j+2],255])};
        let center;
        for(let y=5;!center&&y<info.height-5;y++)for(let x=5;x<info.width-5;x++){
          if(isChip(x,y)&&isChip(x-4,y)&&isChip(x+4,y)&&isChip(x,y-4)&&isChip(x,y+4)){center=[x,y];break;}
        }
        assert(center,'uncovered UI sentinel must be visible: '+await locator.evaluate(el=>el.tagName));
        await page.clock.runFor(17);
        assert.equal(await stage.locator('canvas:popover-open').count(),3);
        const [front]=await pixels(page,[center]);
        assert(!green(front),'promoted canvas must cover '+await locator.getAttribute('class')+': '+front);
        if(locator===navLink)assert(await navLink.evaluate(el=>{const r=el.querySelector('[data-paint-probe]').getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}),'optical overlay must not intercept navigation');
        await locator.evaluate((el,saved)=>{el.querySelector('[data-paint-probe]').remove();if(saved===null)el.removeAttribute('style');else el.setAttribute('style',saved)},original);
      }
      await testStyle.evaluate(el=>el.remove());
      await page.clock.runFor(34);
      const dialog = page.locator('#image-lightbox');
      await dialog.evaluate(el => el.showModal());
      await page.clock.runFor(34);
      assert.equal(await stage.locator('canvas:popover-open').count(), 0, 'native modal keeps priority');
      await dialog.getByRole('button', {name:'Close image viewer'}).click();
      await page.clock.runFor(34);
      assert.equal(await stage.locator('canvas:popover-open').count(), 3, 'still-active effect resumes when modal closes');
      // The renderer caps dt at .4s. Advance in several hops instead of
      // rendering every intervening frame in software on CI.
      const finish = async () => { for (let i = 0; i < 5; i++) await page.clock.fastForward(400); };
      await finish();
      assert.equal(await atlas.getAttribute('data-phase'), 'steady');
      assert.equal(await stage.locator('canvas[popover]').count(), 0,
        'steady frames no longer occupy the top layer');
      assert(await locationError() < 1, 'ordinary canvas position returns unchanged');

      if (mobile) {
        // A genuine touch event still reaches the original rail and moves it.
        const next = (target + 1) % 4;
        await atlas.locator('.dot').nth(next).tap();
        assert.equal(await atlas.locator('.dot').nth(next).getAttribute('aria-current'), 'true');
        await finish();
      }
      // An orbit, repeated wheel inspection, or optical drag may hold the
      // pose, but never hold the aperture open. Finish before pointerup.
      for (const gesture of (mobile ? ['left','right'] : ['right','wheel','left'])) {
        const n=(Number(await atlas.getAttribute('data-current'))+1)%4;
        await atlas.locator('.dot').nth(n).evaluate(el=>el.click());
        await page.clock.fastForward(250);await page.clock.fastForward(350);
        assert.equal(await atlas.getAttribute('data-phase'),'transition');
        const body=await stage.locator('[data-viewport=body]').boundingBox();
        const x=body.x+body.width/2,y=body.y+body.height/2;
        await page.mouse.move(x,y);
        if(gesture!=='wheel')await page.mouse.down({button:gesture});
        for(let i=0;i<4;i++){
          if(gesture==='wheel')await page.mouse.wheel(0,-18);
          else await page.mouse.move(x+5*(i+1),y+2*i);
          await page.clock.fastForward(350);
        }
        assert.equal(await atlas.getAttribute('data-phase'),'steady',gesture+' must not stall the transition');
        assert.equal(Number(await atlas.getAttribute('data-current')),n);
        assert.equal(await atlas.locator('[data-family]').evaluate(el=>el.style.filter),'');
        if(gesture!=='wheel')await page.mouse.up({button:gesture});
      }
      await stage.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.clock.runFor(34);
      await bodyInFront();
      await atlas.locator('.dot').nth((Number(await atlas.getAttribute('data-current'))+1)%4).evaluate(el=>el.click());
      await page.clock.fastForward(250);await page.clock.fastForward(350);
      assert.equal(await atlas.getAttribute('data-phase'),'transition');
      await bodyInFront();
      await finish();
      await stage.locator('[data-credits]').click();
      await page.waitForURL('**/ray-atlas/credits.txt');
      assert.deepEqual(errors, []);
      console.log(`PASS ${mobile ? 'mobile' : 'desktop'}: production transition pixel order, transparency, modal/nav/links and overlay release`);
    } finally {
      await page.close();
    }
  }
} finally {
  await browser?.close();
  await new Promise(ok => server.close(ok));
}
