import assert from 'node:assert/strict';
import sharp from 'sharp';
import {chromium} from 'playwright';

// Test the built page's stylesheet and lightbox using controlled source pixels,
// and also inspect real project surfaces without relying on their exact assets.
const url = process.env.SITE_URL || 'http://127.0.0.1:4377/RayCal/';
const browser = await chromium.launch();
const png = size => sharp({
  create: {width:size, height:size, channels:3, background:'#303030'},
}).png().toBuffer();
const filter = locator => locator.evaluate(el => getComputedStyle(el).filter);
const inverted = value => /invert\(1\) hue-rotate\(180deg\)/.test(value);
const pixel = async locator => {
  const {data, info} = await sharp(await locator.screenshot()).removeAlpha().raw()
    .toBuffer({resolveWithObject:true});
  const offset = (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * 3;
  return [...data.subarray(offset, offset + 3)];
};

try {
  const page = await browser.newPage({
    colorScheme:'light', reducedMotion:'reduce', viewport:{width:1200,height:900},
  });
  const preview = new URL('image-tone-preview.png', url).href;
  const hd = new URL('image-tone-full.png', url).href;
  const previewBytes = await png(96);
  const hdBytes = await png(384);
  await page.route(preview, route => route.fulfill({contentType:'image/png',body:previewBytes}));
  await page.goto(url, {waitUntil:'domcontentloaded'});

  // Add images after the fully built page has loaded: no marker or init call on
  // either ordinary IMG. The only exception is on the preserved figure parent.
  await page.evaluate(({preview, hd}) => {
    const main = document.querySelector('main');
    const test = document.createElement('div');
    test.innerHTML = `
      <figure id="tone-default" style="position:relative;width:96px">
        <img src="${preview}" data-lightbox-src="${hd}?mode=default" width="96" height="96" alt="Adaptive image fixture" style="display:block">
        <svg viewBox="0 0 96 96" data-lightbox-overlay aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%">
          <circle cx="14" cy="14" r="9" fill="#f30"/>
        </svg>
      </figure>
      <figure id="tone-preserve" data-image-tone="preserve">
        <picture><img src="${preview}" data-lightbox-src="${hd}?mode=preserve" width="96" height="96" alt="Preserved image fixture"></picture>
      </figure>`;
    main.prepend(test);
    const outside = document.createElement('img');
    outside.id = 'tone-outside';
    outside.src = preview;
    outside.alt = '';
    outside.width = outside.height = 96;
    document.body.append(outside);
  }, {preview, hd});
  const adaptive = page.locator('#tone-default img');
  const preserved = page.locator('#tone-preserve img');
  const outside = page.locator('#tone-outside');
  const inlineOverlay = page.locator('#tone-default svg');
  const setTheme = name => page.evaluate(value => {document.documentElement.dataset.theme = value;}, name);
  await page.waitForFunction(() => [...document.querySelectorAll('#tone-default img,#tone-preserve img,#tone-outside')]
    .every(img => img.complete && img.naturalWidth === 96 && (img.id === 'tone-outside' || img.matches('[data-lightbox-trigger]'))));

  const expectTheme = async dark => {
    assert.equal(inverted(await filter(adaptive)), dark, 'unmarked IMG in main');
    assert.equal(inverted(await filter(outside)), dark, 'unmarked IMG outside main');
    assert.equal(await filter(preserved), 'none', 'opt-out is inherited through picture');
    assert.equal(await filter(inlineOverlay), 'none', 'annotations are not image surfaces');
  };
  await setTheme('device');
  await expectTheme(false);
  assert.deepEqual(await pixel(adaptive), [48,48,48]);
  await page.emulateMedia({colorScheme:'dark'});
  await expectTheme(true);
  assert.deepEqual(await pixel(adaptive), [207,207,207]);
  assert.deepEqual(await pixel(preserved), [48,48,48]);
  await setTheme('light');
  await expectTheme(false);
  await page.emulateMedia({colorScheme:'light'});
  await setTheme('dark');
  await expectTheme(true);

  // Real authored exceptions and non-IMG scientific rendering boundaries.
  for (const selector of ['.brand-logo-nav img','.opening-poster','.org-marks a:first-child img','.clip-play img','#explorer .ex-wheel svg','.rf-map']) {
    const treated = !/brand-logo|opening-poster|first-child|clip-play/.test(selector);
    assert.equal(inverted(await filter(page.locator(selector).first())), treated, selector);
  }
  assert.equal(await filter(page.locator('.brand-logo-nav img')), 'none');
  assert.equal(await filter(page.locator('video').first()), 'none');
  assert.equal(await filter(page.locator('.rf-map .rf-art')), 'none',
    'the outer framework SVG handles tone only once');

  async function inspectDialog(source, mode) {
    const imageUrl = hd + '?mode=' + mode;
    let release;
    const hold = new Promise(resolve => {release = resolve;});
    await page.route(imageUrl, async route => {
      await hold;
      await route.fulfill({contentType:'image/png',body:hdBytes});
    }, {times:1});
    const modal = page.locator('#image-lightbox');
    const snapshot = modal.locator('.image-lightbox-media canvas');
    const overlay = modal.locator('[data-lightbox-overlay]');
    const full = modal.locator('.image-lightbox-media img');
    await source.focus();
    await page.keyboard.press('Enter');
    try {
      await snapshot.waitFor();
      assert.equal(await filter(snapshot), await filter(source), 'preview matches the inline filter');
      await setTheme('light');
      assert.equal(await filter(snapshot), await filter(source), 'the preview follows a live theme change');
      assert.equal(inverted(await filter(snapshot)), false);
      assert.deepEqual(await pixel(snapshot), [48,48,48]);
    } finally {
      release();
    }
    await full.waitFor();
    assert.equal(await full.evaluate(img => img.naturalWidth), 384);
    assert.equal(await filter(full), await filter(source), 'HD image matches the inline filter');
    await setTheme('device');
    await page.emulateMedia({colorScheme:'dark'});
    const adapts = mode === 'default';
    assert.equal(inverted(await filter(full)), adapts);
    assert.equal(await filter(full), await filter(source), 'HD image follows device changes');
    assert.deepEqual(await pixel(full), adapts ? [207,207,207] : [48,48,48]);
    if (adapts) {
      assert.equal(await filter(overlay), 'none');
      assert.equal(await overlay.locator('circle').getAttribute('fill'), '#f30');
      assert.deepEqual(await overlay.boundingBox(), await full.boundingBox());
    }
    await page.keyboard.press('Escape');
    await modal.waitFor({state:'hidden'});
    await page.waitForFunction(selector => document.activeElement?.matches(selector),
      mode === 'default' ? '#tone-default img' : '#tone-preserve img');
  }
  await inspectDialog(adaptive, 'default');
  await inspectDialog(preserved, 'preserve');

  await page.emulateMedia({media:'print'});
  assert.equal(await filter(adaptive), 'none');
  assert.equal(await filter(outside), 'none');
  console.log('Image treatment: global/inherited theme, explicit preserve, preview/HD, overlay and print checks passed.');
} finally {
  await browser.close();
}
