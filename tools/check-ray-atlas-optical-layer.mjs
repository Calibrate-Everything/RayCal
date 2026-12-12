// Exercise the production WebGL transition and sample actual Chromium paint.
// Bright swatches force deterministic, genuine overlap (including above the
// nominal viewport) without pinning the test to the shader's current colors.
import assert from 'node:assert/strict';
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
      await page.clock.install();
      await page.goto(url + '#ray-map', {waitUntil:'domcontentloaded'});
      const atlas = page.locator('.atlas');
      const stage = atlas.locator('.atlas-stage');
      const map = stage.locator('[data-viewport=map]');
      const lanes = stage.locator('canvas[data-ray-atlas-overdraw]');
      await atlas.waitFor();
      await page.waitForSelector('.atlas[data-ready=true][data-phase=steady]', {timeout:45_000});
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready.then(() => {}));
      await stage.evaluate(el => {
        el.scrollIntoView({behavior:'instant', block:'center'});
        // Keep an independent, translated stacking context on the stage,
        // as can happen when a transition starts during section arrival.
        for (const animation of document.getAnimations()) if (animation.id === 'section-arrival') animation.finish();
        el.style.translate = '0 11px';
        el.style.opacity = '.97';
      });
      const play = stage.locator('[data-play]');
      await play.evaluate(el => {if (el.textContent.includes('Pause')) el.click()});
      const dot = atlas.getByRole('button', {name:'Show 2: Fisheye'});
      const current = Number(await atlas.getAttribute('data-current'));
      const target = current === 1 ? 2 : 1;
      const change = atlas.locator('.dot').nth(target);
      const now = await page.evaluate(() => Date.now());
      await page.clock.pauseAt(now + 2000);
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
      // At the same frozen optical frame, remove only the foreground pass.
      // Probe the actual arrow glyphs and progress marks, not the rail box.
      const marks=await atlas.locator('.paging button').evaluateAll(bs=>bs.filter(b=>b.getBoundingClientRect().width).map(b=>{
        let r;
        if(b.matches('.dot'))r=b.querySelector('span').getBoundingClientRect();
        else {const range=document.createRange();range.selectNodeContents(b);r=range.getBoundingClientRect();}
        return {label:b.getAttribute('aria-label'),x:Math.ceil(r.left),y:Math.ceil(r.top),w:Math.max(1,Math.floor(r.width)),h:Math.max(1,Math.floor(r.height))};
      }));
      const peaks=marks.map(()=>0);
      for(let step=0;step<5;step++){
        const painted=await page.screenshot({scale:'css'});
        const hide=await page.addStyleTag({content:'.atlas-aperture-spill{visibility:hidden!important}'});
        const raw=await page.screenshot({scale:'css'});
        await hide.evaluate(el=>el.remove());
        const delta=await page.evaluate(async ({marks,a,b})=>{
          async function read(v){
            const im=new Image(); im.src='data:image/png;base64,'+v;await im.decode();
            const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
            const ctx=c.getContext('2d');ctx.drawImage(im,0,0);return ctx;
          }
          const [on,off]=await Promise.all([read(a),read(b)]);
          return marks.map(({x,y,w,h})=>{
            const p=on.getImageData(x,y,w,h).data,q=off.getImageData(x,y,w,h).data;let count=0;
            for(let i=0;i<p.length;i+=4)if(Math.max(...[0,1,2].map(k=>Math.abs(p[i+k]-q[i+k])))>=7)count++;
            return count;
          });
        },{marks,a:painted.toString('base64'),b:raw.toString('base64')});
        delta.forEach((v,i)=>peaks[i]=Math.max(peaks[i],v));
        if(process.env.ATLAS_SCREEN_DIR&&step===2){
          const {writeFile}=await import('node:fs/promises');
          const prefix=process.env.ATLAS_SCREEN_DIR+'/'+(useWebKit?'webkit':'chromium')+'-'+(mobile?'phone':'desktop');
          await writeFile(prefix+'-front.png',painted); await writeFile(prefix+'-without-spill.png',raw);
        }
        if(step<4)await page.clock.fastForward(80);
      }
      console.log('real foreground pixels over switching controls',peaks);
      assert(peaks.every(v=>v>=4),'missing optical foreground over native switching UI: '+JSON.stringify(marks.map((m,i)=>[m.label,peaks[i]])));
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
      // Freeze arrival offsets on the UI fixtures and isolate the video chip:
      // the large clip itself would otherwise cover other probes on phones.
      const overlay = await page.addStyleTag({
        content:`
          /* Isolate the underlying three optical bitmaps for their separate depth test. */
          .atlas-aperture-spill {visibility:hidden !important}
          #ray-map [data-atlas-intro], #video {position:relative; z-index:10}
          #ray-map [data-atlas-intro] {opacity:1 !important; translate:none !important}
          #video .clip {opacity:1 !important; clip-path:circle(13px at center)}
          .atlas-stage canvas[data-ray-atlas-overdraw] {background:#ef10a4 !important}
        `,
      });
      const canvasBox = await lanes.first().boundingBox(), mapBox = await map.boundingBox();
      assert(canvasBox && mapBox && canvasBox.y < mapBox.y - 20);
      const x = Math.max(24, Math.floor(mapBox.x + mapBox.width * .42));
      const points = crossingUI.map((_, i) => [x + i * 32, Math.max(24, Math.floor(mapBox.y - 28))]);
      assert(points.every(([x,y]) => x > canvasBox.x && x < canvasBox.x + canvasBox.width &&
        y > canvasBox.y && y < mapBox.y), 'every probe is inside the above-stage overscan');
      for (const [i, locator] of crossingUI.entries()) {
        await locator.evaluate((el, [x,y]) => {
          if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
          const b = el.getBoundingClientRect();
          el.style.setProperty('translate', (x - b.left - b.width / 2) + 'px ' + (y - b.top - b.height / 2) + 'px', 'important');
          const chip = document.createElement('span');
          Object.assign(chip.style, {
            position:'absolute', inset:'calc(50% - 9px) auto auto calc(50% - 9px)',
            display:'block', width:'18px', height:'18px', zIndex:9000, background:'#00ff39',
            pointerEvents:'none', opacity:1,
          });
          chip.dataset.paintProbe = '';
          el.append(chip);
        }, points[i]);
      }
      // Descendants are independently ordered (containment/opacity/sticky
      // stacking contexts). Test the two real overlay states, not computed z.
      const clear = await lanes.evaluateAll(canvases => {
        const boxes = canvases.map(canvas => canvas.getBoundingClientRect());
        return [10, innerHeight - 10].flatMap(y => [3, innerWidth - 3].map(x => [x,y])).find(([x,y]) =>
          boxes.every(b => x < b.left - 1 || x > b.right + 1 || y < b.top - 1 || y > b.bottom + 1));
      });
      assert(clear, 'there is a visible point outside the promoted canvas bounds');
      const probePoints = () => Promise.all(crossingUI.map(locator => locator.evaluate(el => {
        const rect = el.querySelector('[data-paint-probe]').getBoundingClientRect();
        return [rect.left + rect.width / 2, rect.top + rect.height / 2];
      })));
      const painted = await probePoints();
      const frontBox = await lanes.first().boundingBox();
      const nominal = await map.boundingBox();
      assert(painted.every(([x,y]) => x > frontBox.x && x < frontBox.x + frontBox.width &&
        y > frontBox.y && y < nominal.y), 'swatches really overlap the painted overscan above the stage');
      const inFront = await pixels(page, [...painted, clear]);
      // Negative control: return the very same bitmap and geometry to its
      // normal stacking context, where the sentinel UI paints over it.
      await lanes.evaluateAll(canvases => canvases.forEach(canvas => {
        canvas.hidePopover();
        canvas.removeAttribute('popover');
      }));
      // The selectors above use the original responsive layout, so ask for
      // the actual chip coordinates again after a top-layer relayout.
      const behind = await pixels(page, [...await probePoints(), clear]);
      const green = ([r,g,b,a]) => r < 55 && g > 220 && b < 105 && a === 255;
      assert(behind.slice(0,4).every(green), 'negative control: all four UI surfaces paint their swatches: ' + JSON.stringify(behind));
      assert(inFront.slice(0,4).every(p => !green(p)), 'effect paints above heading, rail, nearby clip, and sticky nav: ' + JSON.stringify(inFront));
      assert.deepEqual(inFront[4], behind[4], 'top-layer backdrop does not tint pixels outside the canvases');
      await overlay.evaluate(el => el.remove());
      await page.clock.runFor(34);
      assert.equal(await stage.locator('canvas:popover-open').count(), 3);
      // The visible paint order must not reorder pointer dispatch.
      assert(await navLink.evaluate((el, [x,y]) => el.contains(document.elementFromPoint(x,y)), painted[3]),
        'a sticky navigation link under the effect remains hit-testable');
      // Restore surrounding geometry before testing native modal and clicks.
      for (const locator of crossingUI) await locator.evaluate(el => {
        el.querySelector('[data-paint-probe]').remove();
        el.style.removeProperty('translate');
      });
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
