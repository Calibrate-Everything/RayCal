import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, webkit } from 'playwright';

const url = process.env.SITE_URL || 'http://localhost:8769/RayCal/';
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, {recursive: true});

function readGeometry() {
  const root = document.querySelector('[data-hero]');
  const {top, width, height, bottom} = root.getBoundingClientRect();
  const nav = document.querySelector('.section-nav').getBoundingClientRect().height;
  const paper = document.querySelector('#paper').getBoundingClientRect().top;
  const art = root.querySelector('.opening-art').getBoundingClientRect();
  const copy = root.querySelector('.opening-copy');
  const gap = Math.max(10, Math.min(width * .038, height * .032, 34));
  const span = Math.max(1, height - copy.offsetHeight - 2 * gap);
  return {start: scrollY + top - nav, span, height, nav, paper, bottom,
    artTop: art.top, artBottom: art.bottom, copyBottom: copy.getBoundingClientRect().bottom,
    opacity: +getComputedStyle(copy).opacity};
}

async function exercise(browser, engine, width, height, aspect) {
  const page = await browser.newPage({viewport:{width,height}, colorScheme:'light',
    deviceScaleFactor:width < 500 ? 2 : 1, hasTouch:width < 900});
  try {
    const requests = [];
    page.on('request', r => requests.push(r.url()));
    const video = page.locator('.opening-scrub');
    await page.goto(url);
    await page.locator('[data-hero][data-scrub]').waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.opening-poster,.opening-brand img')].map(img => img.decode()));
      const video = document.querySelector('.opening-scrub');
      if (video.requestVideoFrameCallback) {
        video.requestVideoFrameCallback(function frame(_, {mediaTime}) {
          video.dataset.testMediaTime = mediaTime;
          video.requestVideoFrameCallback(frame);
        });
      }
    });
    const shot = name => shots && page.screenshot({path:`${shots}/${engine}-${width}x${height}-${name}.png`});
    await shot('arrival');
    assert.equal(await video.getAttribute('src'), null);
    assert.equal(requests.filter(u => u.includes('/scroll-sphere-')).length, 0);
    assert.ok((await page.locator('.opening-poster').evaluate(img => img.currentSrc)).endsWith(`hero-first-${aspect}.webp`));
    const initial = await page.evaluate(readGeometry);
    async function move(wanted) {
      const offset = Math.round(wanted);
      await page.evaluate(top => scrollTo({top,behavior:'instant'}), initial.start + offset);
      await page.waitForFunction(({start,offset}) => {
        const distance = scrollY - start;
        const drift = parseFloat(document.querySelector('[data-hero]').style.getPropertyValue('--hero-drift'));
        return Math.abs(distance - offset) < 4 && Math.abs(drift - distance / 2) < .5;
      }, {start:initial.start,offset});
      const g = await page.evaluate(readGeometry);
      const drift = (initial.bottom - g.bottom) / 2;
      assert.ok(Math.abs(g.artTop - (initial.artTop - drift)) < 1.5, JSON.stringify({offset, g, initial}));
      assert.ok(Math.abs(g.bottom - g.paper) < 1, 'paper touches clipped art in document flow');
      assert.ok(g.artTop <= g.nav + 1 && g.artBottom >= g.paper - 1, 'no exposed stage background');
      return g;
    }
    await move(6); // first wheel/touch pixels, not just at the old pin release
    await move(150);
    const travel = initial.height + initial.nav;
    async function sample(px) {
      const g = await move(px);
      const t = (Math.round(Math.min(1, 1 - g.bottom / travel) * 148) + .5) / 30;
      await page.waitForFunction(t => {
        const v = document.querySelector('.opening-scrub');
        return !v.seeking && v.readyState >= 2 && v.hasAttribute('data-drawn') && Math.abs(v.currentTime - t) < .01;
      }, t, {timeout:12000});
      const raw = await video.evaluate(async v => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        const c = document.createElement('canvas');
        c.width=64; c.height=36;
        c.getContext('2d').drawImage(v,0,0,64,36);
        return Array.from(c.getContext('2d').getImageData(0,0,64,36).data);
      });
      return {g,raw};
    }
    const samples = [];
    for (const p of [.12,.16,.70,.16,.12,.86,1]) {
      const {g,raw} = await sample(Math.round(initial.span * p));
      samples.push(raw);
      if (p === .70) await shot('mid-scroll');
      if (p === .86) {
        assert.ok(g.opacity === 1 && g.copyBottom < g.paper);
        await shot('handoff');
      }
      if (p === 1) {
        assert.ok(g.opacity === 1 && g.copyBottom < g.paper && g.paper > g.nav);
        await shot('title-arrives');
      }
    }
    const final = page.locator('.opening-claims .current');
    assert.equal(await final.textContent(),'Unconstrained Motion');
    const pushed = await move(initial.height - 4);
    assert.equal(pushed.opacity,1);
    assert.equal(await final.evaluate(el=>getComputedStyle(el).opacity),'1');
    assert.ok(pushed.copyBottom > pushed.paper,'paper clips the final claim instead of fading it');
    const pixelError = (a,b) => samples[a].reduce((sum,p,i) => sum + Math.abs(p - samples[b][i]),0) / samples[a].length;
    assert.ok(pixelError(0,1) > 2 && pixelError(1,2) > 2, 'frames change with scroll');
    // WebKit can round a few decoded pixel channels differently on reverse seeks.
    assert.ok(pixelError(3,1) < .2 && pixelError(4,0) < .2, 'reverse scrubs return to the same frames');
    // Only the glass nav can still see the hero. Confirm changes in decoded
    // pixels, not just the nominal timeline, and retrace the same frame.
    const tail = [];
    for (const fraction of [.85,.2,.85]) {
      const {g,raw} = await sample(Math.round(travel - fraction * initial.nav));
      assert.ok(g.bottom > 0 && g.bottom < g.nav);
      tail.push(samples.push(raw) - 1);
      if (tail.length === 1) await shot('under-nav');
    }
    assert.ok(pixelError(tail[0], tail[1]) > .2, 'video advances under translucent navigation');
    assert.ok(pixelError(tail[0], tail[2]) < .2, 'reverse seek under navigation');
    console.log(engine, width, 'nav-only frame delta', pixelError(tail[0],tail[1]).toFixed(2));
    const videoRequests = requests.filter(u => u.includes('/scroll-sphere-'));
    assert.equal(videoRequests.length, 1);
    assert.ok(videoRequests[0].endsWith(`scroll-sphere-${aspect}.mp4`));
    assert.deepEqual(await video.evaluate(v => [v.videoWidth, v.videoHeight]), [aspect === 'wide' ? 1920 : 960, 1080]);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(() => !document.querySelector('[data-hero]').hasAttribute('data-scrub'));
    assert.equal((await page.evaluate(readGeometry)).opacity, 1);
    assert.equal(await video.getAttribute('src'), null);
    console.log(`${engine} ${width}×${height}: half-speed, contiguous handoff, ${aspect} native decode, reversible seeks and reduced motion`);
  } finally { await page.close(); }
}

const chromiumBrowser = await chromium.launch();
try {
  for (const [w,h,aspect] of [[320,568,'tall'],[390,844,'tall'],[844,390,'wide'],[768,1024,'tall'],[1440,900,'wide']]) {
    await exercise(chromiumBrowser, 'chromium', w, h, aspect);
  }
  const page = await chromiumBrowser.newPage({viewport:{width:390,height:844}});
  await page.addInitScript(() => {
    const connection = new EventTarget();
    Object.assign(connection, {effectiveType:'3g', saveData:false});
    Object.defineProperty(navigator, 'connection', {value:connection});
  });
  const requests = [];
  page.on('request', r => { if (r.url().includes('/scroll-sphere-')) requests.push(r.url()); });
  await page.goto(url + '#method');
  await page.waitForFunction(() => {
    const hero = document.querySelector('[data-hero]');
    const drift = parseFloat(hero.style.getPropertyValue('--hero-drift'));
    const travel = hero.offsetHeight + document.querySelector('.section-nav').offsetHeight;
    return scrollY > innerHeight && Math.abs(2 * drift - travel) < 1;
  });
  await page.waitForFunction(() => {
    const y = document.querySelector('#method').getBoundingClientRect().top;
    return y >= -1 && y < document.querySelector('.section-nav').offsetHeight + 3;
  }, null, {timeout:6000});
  assert.equal(requests.length, 0, 'deep-link visits should not download hero motion');
  await page.evaluate(() => scrollTo({top:30,behavior:'instant'}));
  await page.waitForFunction(() => document.querySelector('.opening-scrub').videoHeight === 540);
  assert.equal(requests.length, 1);
  assert.ok(requests[0].endsWith('scroll-sphere-tall-lite.mp4'));
  await page.setViewportSize({width:844,height:390});
  await page.waitForFunction(() => document.querySelector('.opening-scrub').videoHeight === 432);
  assert.equal(requests.length, 2);
  assert.ok(requests[1].endsWith('scroll-sphere-wide-lite.mp4'));
  await page.close();
  console.log('Deep anchor, low-bandwidth selection and re-selection after rotation verified');
} finally { await chromiumBrowser.close(); }

const safari = await webkit.launch();
try {
  for (const [w,h,aspect] of [[390,844,'tall'],[1440,900,'wide']]) {
    await exercise(safari, 'webkit', w, h, aspect);
  }
} finally { await safari.close(); }
