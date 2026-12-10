import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium, devices, webkit} from 'playwright';

const url = process.env.SITE_URL || 'http://127.0.0.1:4377/RayCal/';
const save = async (page, name) => {
  if (!process.env.SHOTS) return;
  await mkdir(process.env.SHOTS, {recursive:true});
  await page.screenshot({path:join(process.env.SHOTS, 'lightbox-' + name + '.png')});
};
const modal = page => page.locator('#image-lightbox');
const control = (page, name) => modal(page).getByRole('button', {name, exact:true});
const zoom = async page => Number.parseInt(await modal(page).locator('[data-zoom=fit] span').textContent());
const transform = page => modal(page).locator('.image-lightbox-media').evaluate(el => el.style.transform);
async function ready(page) {
  await modal(page).waitFor();
  await page.waitForFunction(() => document.querySelector('#image-lightbox [data-zoom=in]')?.getAttribute('aria-disabled') === 'false');
}
async function enter(page) {
  await page.goto(url, {waitUntil:'domcontentloaded'});
  await page.locator('#results [data-lightbox-trigger]:visible').first().waitFor();
}

const browser = await chromium.launch({args:['--enable-unsafe-swiftshader']});
let safari;
try {
  const desktop = await browser.newPage({viewport:{width:1440,height:960}});
  await enter(desktop);
  const sample = desktop.locator('#results [data-lightbox-trigger]:visible').first();
  const paperLinks = desktop.locator('.org-marks a[href]');
  await sample.scrollIntoViewIfNeeded();
  await desktop.waitForFunction(img => img.complete && img.naturalWidth > 0, await sample.elementHandle());
  const highRes = new URL(await sample.getAttribute('data-lightbox-src'), desktop.url()).href;
  let releaseUpgrade;
  const upgrade = new Promise(resolve => {releaseUpgrade = resolve;});
  await desktop.route(highRes, async route => {
    await upgrade;
    await route.continue();
  }, {times:1});
  try {
    await sample.focus();
    await desktop.keyboard.press('Space');
    await ready(desktop);
    const snapshot = modal(desktop).locator('.image-lightbox-media canvas');
    await snapshot.waitFor();
    assert.equal(await snapshot.evaluate(el => el.width), await sample.evaluate(el => el.naturalWidth));
    assert.equal(await snapshot.evaluate(el => getComputedStyle(el).filter), await sample.evaluate(el => getComputedStyle(el).filter));
  } finally {
    releaseUpgrade();
  }
  assert.equal(await modal(desktop).getAttribute('aria-labelledby'), 'image-lightbox-title');
  assert.equal(await modal(desktop).locator('h2').textContent(), await sample.getAttribute('alt'));
  await desktop.waitForFunction(expected => {
    const img = document.querySelector('.image-lightbox-media img');
    return img?.currentSrc === expected && img.naturalWidth > 150;
  }, highRes);
  await desktop.waitForFunction(() => document.activeElement?.classList.contains('image-lightbox-close'));
  await desktop.keyboard.press('Shift+Tab');
  assert.ok(await control(desktop, 'Zoom in').evaluate(el => el === document.activeElement));
  await desktop.keyboard.press('Tab');
  assert.ok(await control(desktop, 'Close image viewer').evaluate(el => el === document.activeElement));
  await desktop.keyboard.press('+');
  await desktop.keyboard.press('+');
  await desktop.keyboard.press('+');
  await desktop.keyboard.press('+');
  await desktop.keyboard.press('+');
  assert.ok(await zoom(desktop) > 300);
  let position = await transform(desktop);
  await desktop.keyboard.press('ArrowRight');
  assert.notEqual(await transform(desktop), position);
  await control(desktop, 'Zoom out').click();
  assert.ok(await zoom(desktop) < 445);
  await control(desktop, 'Fit image').click();
  assert.equal(await zoom(desktop), 100);
  const stage = modal(desktop).locator('.image-lightbox-stage');
  await stage.hover();
  await desktop.mouse.wheel(0, -450);
  await desktop.waitForFunction(() => !document.querySelector('.image-lightbox-stage').hasAttribute('data-fit'));
  for (let i = 0; i < 3; i++) await control(desktop, 'Zoom in').click();
  const box = await stage.boundingBox();
  position = await transform(desktop);
  await desktop.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await desktop.mouse.down();
  await desktop.mouse.move(box.x + box.width / 2 - 90, box.y + box.height / 2 - 80, {steps:5});
  await desktop.mouse.up();
  assert.notEqual(await transform(desktop), position);
  await desktop.keyboard.press('0');
  await save(desktop, 'desktop');
  const modalBox = await modal(desktop).boundingBox();
  assert.ok(modalBox.y > 0 && modalBox.y + modalBox.height < 960, 'Modal stays in view on a scrolled page');
  await desktop.keyboard.press('Escape');
  await modal(desktop).waitFor({state:'hidden'});
  await desktop.waitForFunction(() => document.activeElement?.matches('#results [data-lightbox-trigger]'));
  assert.deepEqual(await desktop.locator('.brand-logo [data-lightbox-trigger], .org-marks [data-lightbox-trigger], .clip-play [data-lightbox-trigger], .ex-wipe [data-lightbox-trigger]').evaluateAll(els => els.map(el => el.outerHTML.slice(0, 320))), []);
  assert.ok(await paperLinks.count() > 0);
  // Check a retracking frame has its scientific overlays at the matching scale.
  await desktop.locator('.rf-map [data-stage=retracking]').click();
  const annotated = desktop.locator('.rt-pic:has([data-lightbox-overlay]) [data-lightbox-trigger]:visible').first();
  await annotated.click();
  await ready(desktop);
  const overlay = modal(desktop).locator('.image-lightbox-media [data-lightbox-overlay]');
  assert.equal(await overlay.locator('circle').count(), 2);
  assert.deepEqual(await overlay.boundingBox(), await modal(desktop).locator('.image-lightbox-media img').boundingBox());
  await save(desktop, 'method');
  await desktop.mouse.click(1, 1);
  await modal(desktop).waitFor({state:'hidden'});

  await desktop.locator('.ex-panels').scrollIntoViewIfNeeded();
  await desktop.waitForFunction(() => !document.querySelector('[data-ex=split]').disabled);
  assert.ok((await desktop.locator('[data-best-paper] a').getAttribute('href')).startsWith('https://'));
  const links = desktop.locator('.ex-map-link[href]');
  assert.equal(await links.count(), 2);
  const before = desktop.url();
  await links.last().focus();
  await desktop.keyboard.press('Enter');
  await ready(desktop);
  assert.match(await modal(desktop).locator('h2').textContent(), /^RayCal angular error/);
  assert.equal(desktop.url(), before);
  const count = desktop.locator('[data-ex=count]');
  const current = await count.textContent();
  assert.ok(await desktop.locator('#explorer video').evaluate(el => el.paused));
  // Freeze clock and scene during a period exceeding the usual still interval.
  const frozen = await desktop.locator('[data-ex=clock]').evaluate(el => el.style.getPropertyValue('--elapsed'));
  await new Promise(resolve => setTimeout(resolve, 8200));
  assert.equal(await count.textContent(), current);
  assert.equal(await desktop.locator('[data-ex=clock]').evaluate(el => el.style.getPropertyValue('--elapsed')), frozen);
  await control(desktop, 'Close image viewer').click();
  await desktop.waitForFunction(() => document.activeElement?.matches('.ex-map-link'));
  await desktop.waitForFunction(() => {
    const v = document.querySelector('#explorer video');
    return v && !v.paused;
  });

  await desktop.locator('[data-ex=auto]').click();
  const support = desktop.locator('[data-panel=support] .ex-visual [data-lightbox-trigger]');
  await support.click();
  await ready(desktop);
  assert.match(await modal(desktop).locator('h2').textContent(), /Effective Support/);
  await save(desktop, 'explorer');
  // Filters are inert to the reader in a native modal, but a case may be
  // replaced programmatically while the original opener is disconnected.
  await desktop.locator('[data-ex=jump]').evaluate(el => {
    el.selectedIndex = (el.selectedIndex + 1) % el.options.length;
    el.dispatchEvent(new Event('change'));
  });
  await desktop.keyboard.press('Escape');
  await desktop.waitForFunction(() => document.activeElement?.matches('[data-panel=support] [data-lightbox-trigger]'));
  await support.click();
  await ready(desktop);
  const search = desktop.locator('[data-ex=query]');
  await search.evaluate(el => {
    el.value = 'no-matching-lightbox-focus-fixture';
    el.dispatchEvent(new Event('input'));
  });
  await desktop.keyboard.press('Escape');
  await desktop.waitForFunction(() => document.activeElement?.matches('[data-ex=jump]'));
  await search.fill('');
  await desktop.locator('[data-ex=scope]').selectOption('full');
  await desktop.waitForFunction(() => document.querySelector('[data-ex=jump]').options.length > 56);
  // This published archive strip has a non-opaque effective-support domain.
  await search.fill('TA SeasonalForestWinterNight/Data_easy/P000');
  await desktop.locator('[data-ex=jump]').selectOption({label:'Distortion: Fisheye, tangential, high — TA SeasonalForestWinterNight/Data_easy/P000'});
  const archive = desktop.locator('[data-panel=support] .ex-visual svg[data-lightbox-trigger]');
  await archive.waitFor();
  await archive.click();
  await ready(desktop);
  const masks = await modal(desktop).locator('.image-lightbox-media mask').evaluateAll(els => els.map(el => el.id));
  // Require every cloned reference to point to a definition inside the modal,
  // not the source. Builds without the optional domains manifest omit masks.
  const refs = await modal(desktop).locator('.image-lightbox-media [mask]').evaluateAll(els =>
    els.map(el => el.getAttribute('mask')));
  if (await desktop.locator('#explorer').getAttribute('data-domains') === 'yes') {
    assert.equal(masks.length, 1);
  }
  assert.ok(masks.every(id => id.startsWith('lightbox-')));
  assert.deepEqual(refs, masks.map(id => 'url(#' + id + ')'));
  await desktop.keyboard.press('Escape');

  const phone = await browser.newPage({...devices['iPhone 13'], reducedMotion:'reduce'});
  await enter(phone);
  await phone.locator('#results [data-lightbox-trigger]:visible').first().tap();
  await ready(phone);
  await save(phone, 'mobile-fit');
  await control(phone, 'Zoom in').tap();
  assert.equal(await zoom(phone), 135);
  await control(phone, 'Fit image').tap();
  const touch = await phone.context().newCDPSession(phone);
  const frame = await modal(phone).locator('.image-lightbox-stage').boundingBox();
  const cx = Math.round(frame.x + frame.width / 2), cy = Math.round(frame.y + frame.height / 2);
  const fingers = offset => [{x:cx - offset,y:cy,id:0},{x:cx + offset,y:cy,id:1}];
  await touch.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:fingers(28)});
  for (const offset of [40, 52, 66, 82]) {
    await touch.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:fingers(offset)});
  }
  await touch.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
  assert.ok(await zoom(phone) > 200, 'Pinching apart should enlarge the image');
  await save(phone, 'mobile-zoom');
  await control(phone, 'Zoom out').tap();
  assert.ok(await zoom(phone) < 290);
  await control(phone, 'Close image viewer').tap();
  await modal(phone).waitFor({state:'hidden'});

  safari = await webkit.launch();
  const safariPhone = await safari.newPage({...devices['iPhone 13'], reducedMotion:'reduce'});
  await enter(safariPhone);
  await safariPhone.locator('#results [data-lightbox-trigger]:visible').first().tap();
  await ready(safariPhone);
  await control(safariPhone, 'Zoom in').tap();
  assert.equal(await zoom(safariPhone), 135);
  await control(safariPhone, 'Close image viewer').tap();
  await modal(safariPhone).waitFor({state:'hidden'});
  console.log('Image lightbox: Chromium keyboard, focus, mouse wheel/drag, backdrop, touch pinch, Explorer archive/link/auto-pause; mobile WebKit tap and zoom.');
} finally {
  await browser.close();
  await safari?.close();
}
