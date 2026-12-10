// Build only the generic components: no RayCal CSS, project data, or player.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rm, writeFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {dirname, extname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, webkit} from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const scratch = join(root, 'test-results');
await mkdir(scratch, {recursive: true});
const fixture = await mkdtemp(join(scratch, 'loop-content-rail-'));
const base = '/trail/';
const mime = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css'};
let server, browser;

async function centered(root, index) {
  const track = root.locator('[data-loop-rail-track]');
  await root.page().waitForFunction(([root, track, index]) => {
    const cards = track.querySelectorAll(':scope > [data-loop-rail-card]');
    const {left, right} = cards[index].getBoundingClientRect(), t = track.getBoundingClientRect();
    const active = [...root.querySelectorAll('.dot')].findIndex(button => button.hasAttribute('aria-current'));
    return active === index && Math.abs((left + right - t.left - t.right) / 2) <= 1;
  }, [await root.elementHandle(), await track.elementHandle(), index], {timeout: 5000});
}

try {
  for (const [source, dest] of [
    ['src/components/LoopContentCard.astro'],
    ['src/components/LoopContentRail.astro'],
    ['src/components/LoopContentRailExample.astro'],
    ['src/lib/site/loop-content-rail.ts'],
    ['tools/fixtures/loop-content-rail/index.astro', 'src/pages/index.astro'],
  ]) {
    const target = join(fixture, dest || source);
    await mkdir(dirname(target), {recursive: true});
    await cp(join(root, source), target);
  }
  await writeFile(join(fixture, 'astro.config.mjs'), `export default {base:${JSON.stringify(base)},devToolbar:{enabled:false}}`);
  execFileSync(process.execPath, [join(root, 'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd: fixture, stdio: 'inherit',
  });
  const dist = join(fixture, 'dist');
  const html = await readFile(join(dist, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /<video\b|data-clip-|\.filmstrip/);
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    try {
      if (!path.startsWith(base)) throw Error('outside fixture');
      const file = join(dist, path === base ? 'index.html' : path.slice(base.length));
      const body = await readFile(file);
      res.writeHead(200, {'Content-Type': mime[extname(file)]}).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + base;
  for (const engine of [chromium, webkit]) {
    browser = await engine.launch();
    const page = await browser.newPage({viewport: {width: 1200, height: 800}, reducedMotion: 'reduce'});
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => {
      const scrollTo = Element.prototype.scrollTo;
      window.railScrolls = [];
      Element.prototype.scrollTo = function (options) {
        if (this.matches('[data-loop-rail-track]')) window.railScrolls.push(options.behavior);
        return scrollTo.call(this, options);
      };
    });
    await page.goto(url);
    const loop = page.getByRole('region', {name: 'Coastal trail stops'});
    const track = loop.getByRole('group', {name: 'Coastal trail stops slides'});
    const cards = track.locator('[data-loop-rail-card]');
    assert.equal(await cards.count(), 3);
    assert.equal(await track.getByRole('link').count(), 3);
    assert.equal(await track.getByRole('article', {name: '3 of 3: Dunes'}).count(), 1);
    await centered(loop, 0);
    assert.ok(await track.locator('.rail-guard').count() >= 6);
    assert.equal(await track.locator('.rail-guard:not([inert]), .rail-guard:not([aria-hidden=true]), .rail-guard a, .rail-guard [id]').count(), 0);
    assert.ok(await track.locator('.rail-guard .trail-note').count() >= 6);

    await track.focus();
    await page.keyboard.press('ArrowLeft'); await centered(loop, 2);
    assert.ok(await track.evaluate(el => el === document.activeElement));
    await page.keyboard.press('ArrowRight'); await centered(loop, 0);
    await page.keyboard.press('ArrowLeft'); await centered(loop, 2);

    // The track still precedes the runway: Tab reaches the first real link,
    // never a duplicated action. Focusing the next real link centers its card.
    // On macOS WebKit, Option+Tab includes links in the keyboard tab order.
    const tab = engine === webkit && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(tab); await centered(loop, 0);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Read harbor notes');
    await page.keyboard.press(tab); await centered(loop, 1);
    await page.keyboard.press('Enter');
    assert.equal(new URL(page.url()).hash, '#wetland-notes');
    assert.equal(await page.evaluate(() => window.railScrolls.includes('smooth')), false);

    const finite = page.getByRole('region', {name: 'Trail itinerary'});
    assert.ok(await finite.getByRole('button', {name: 'Previous Trail itinerary'}).isDisabled());
    await finite.getByRole('group', {name: 'Trail itinerary slides'}).focus();
    await page.keyboard.press('End'); await centered(finite, 2);
    assert.ok(await finite.getByRole('button', {name: 'Next Trail itinerary'}).isDisabled());
    assert.equal(await finite.locator('.rail-guard').count(), 0);
    const single = page.getByRole('region', {name: 'Trail start'});
    assert.equal(await single.locator('button:disabled').count(), 2);
    assert.equal(await single.locator('.rail-guard').count(), 0);

    await page.emulateMedia({reducedMotion: 'no-preference'});
    await track.focus();
    await page.keyboard.press('Home'); await centered(loop, 0);
    assert.equal(await page.evaluate(() => window.railScrolls.includes('smooth')), true);
    await page.setViewportSize({width: 390, height: 844});
    await centered(loop, 0);
    await page.keyboard.press('ArrowLeft'); await centered(loop, 2);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.deepEqual(errors, []);
    console.log(engine.name() + ': static mirrors, accessible names, wrap and focus, links, motion, resize and finite rails');
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(fixture, {recursive: true, force: true});
}
