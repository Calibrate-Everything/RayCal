// Capture the built hero offline. The page itself never loads capture CSS or browser code.
import { chromium } from 'playwright';
import { resolve, sep } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { publication } from '../src/lib/publication.js';

const root = resolve(process.argv[2] || 'dist');
const { pageURL, shareImage, paper } = publication;
const { width, height } = shareImage;
const site = new URL(pageURL);
const output = resolve(root, shareImage.src);
assert(output.startsWith(root + sep) && output.endsWith('.jpg'));
const source = await readFile(resolve(root, 'index.html'), 'utf8');
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width, height }, colorScheme: 'dark', reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  page.setDefaultTimeout(12000);
  // Resolve the canonical page from dist, never the previous production deployment.
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href === pageURL) {
      return route.fulfill({ contentType: 'text/html', body: source,
        headers: { 'Content-Security-Policy': "script-src 'none'; frame-src 'none'; media-src 'none'" } });
    }
    if (url.origin !== site.origin || !url.pathname.startsWith(site.pathname)
        || !['stylesheet', 'image', 'font'].includes(request.resourceType())) return route.abort();
    const file = resolve(root, decodeURIComponent(url.pathname.slice(site.pathname.length)));
    if (!file.startsWith(root + sep) || file === output) return route.abort();
    await route.fulfill({ path: file }).catch(() => route.abort());
  });
  await page.goto(pageURL, { waitUntil: 'domcontentloaded' });
  const stage = page.locator('[data-hero]');
  await stage.waitFor({ state: 'attached' });
  // Use the same static poster, logo, qualifiers and paper subtitle as the homepage.
  // Suppress scrolling chrome and expose all claims at once for the small card.
  const result = await stage.evaluate(async (hero, subtitle) => {
    const heading = document.querySelector('.paper-subtitle .subtitle-mobile');
    if (!heading || heading.textContent.trim() !== subtitle) throw new Error('Missing paper subtitle');
    hero.querySelector('.opening-deck').textContent = subtitle;
    document.body.replaceChildren(hero);
    const style = document.createElement('style');
    style.textContent = `
      body { margin:0; padding:0 }
      .opening .opening-scene { height:100vh; min-height:0 }
      .opening .opening-copy {
        display:flex; flex-direction:column; align-items:center; justify-content:center;
        width:100%; max-width:none; padding:0;
      }
      .opening-brand .brand-logo-opening { --logo-width:224px }
      .opening-copy .opening-deck {
        order:1; margin:12px 0 30px; max-width:900px;
        font:600 44px/1.12 var(--sans); letter-spacing:-.035em; text-wrap:balance;
      }
      .opening:not([data-scrub]) .opening-claims {
        display:flex; justify-content:center; align-items:center; order:2; gap:0;
        color:#8cddff; font:600 22px/1.2 var(--sans); letter-spacing:.01em;
      }
      .opening-claims span:not(:last-child)::after {
        content:'·'; color:rgb(255 255 255 / 70%); margin:0 15px;
      }
    `;
    document.head.appendChild(style);
    const logo = hero.querySelector('.opening-brand img');
    const poster = hero.querySelector('.opening-poster');
    await Promise.all([logo.decode(), poster.decode(), document.fonts.ready]);
    const claims = [...hero.querySelectorAll('.opening-claims span')];
    const content = [logo, hero.querySelector('.opening-deck'), ...claims];
    return { claims: claims.map(e => e.textContent), ready: content.every(e => {
      const b = e.getBoundingClientRect();
      return b.width > 0 && b.height > 0 && b.left >= 30 && b.top >= 20 &&
        b.right <= innerWidth - 30 && b.bottom <= innerHeight - 20 &&
        getComputedStyle(e).visibility === 'visible' && +getComputedStyle(e).opacity > 0;
    }) };
  }, paper.subtitle);
  assert(result.ready && result.claims.length > 0, 'Share card has hidden or clipped content');
  const jpg = await page.screenshot({ type: 'jpeg', quality: 92, animations: 'disabled' });
  assert(jpg.length > 10000 && jpg.length < 5_000_000, 'Unexpected JPEG size');
  await writeFile(output, jpg);
  console.log('Captured', shareImage.src, width, height, jpg.length, result.claims);
} finally {
  await browser.close();
}
