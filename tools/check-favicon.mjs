// Render the SVG as a standalone document, as opposed to an <img> that
// inherits color-scheme from its embedding element.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import sharp from 'sharp';

const icon = new URL('../public/favicon.svg', import.meta.url).href;
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 64, height: 64 } });
  await page.goto(icon);
  for (const [scheme, ink, ray] of [
    ['light', 'rgb(23, 25, 30)', 'rgb(219, 160, 29)'],
    ['dark', 'rgb(244, 244, 241)', 'rgb(242, 196, 80)'],
  ]) {
    await page.emulateMedia({ colorScheme: scheme });
    assert.equal(await page.locator('#Ray').evaluate(e => getComputedStyle(e).stroke), ink);
    assert.equal(await page.locator('#outgoing-ray-behind path').evaluate(e => getComputedStyle(e).fill), ray);
    const frame = await page.screenshot({ omitBackground: true });
    const {data, info} = await sharp(frame).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    assert.equal(data[3], 0, 'corner should be transparent');
    const [r,g,b] = ink.match(/\d+/g).map(Number);
    let solidInk = 0;
    for (let i=0;i<data.length;i+=info.channels) {
      if (data[i]===r && data[i+1]===g && data[i+2]===b && data[i+3]===255) solidInk++;
    }
    assert.ok(solidInk > 20, 'expected actual theme-colored lettering');
    console.log(scheme, solidInk, 'opaque lettering pixels');
  }
} finally {
  await browser.close();
}
