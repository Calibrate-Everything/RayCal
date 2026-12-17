// Build an isolated Astro site with the reusable source files and no project data.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium, webkit} from 'playwright';

const repo = fileURLToPath(new URL('../', import.meta.url));
const scratch = path.join(repo, 'test-results');
await mkdir(scratch, {recursive: true});
const root = await mkdtemp(path.join(scratch, 'base-shell-'));
const fixture = 'tools/fixtures/base-shell';
const prefix = '/shell-example/';
const mimeTypes = {'.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript'};
let server;
try {
  for (const item of [
    fixture,
    ...['SiteShellHead', 'SectionNav', 'Theme', 'ReadingProgress', 'BackToTop', 'SectionArrival']
      .map(name => 'src/components/' + name + '.astro'),
    'src/lib/site/theme.ts', 'src/lib/site/section-arrival.ts', 'src/styles/site-shell.css',
  ]) {
    const dest = path.join(root, item);
    await mkdir(path.dirname(dest), {recursive: true});
    await cp(path.join(repo, item), dest, {recursive: true});
  }
  execFileSync(process.execPath, [path.join(repo, 'node_modules/astro/bin/astro.mjs'),
    'build', '--config', fixture + '/astro.config.mjs'], {cwd: root, stdio: 'inherit'});
  const html = await readFile(path.join(root, 'dist/index.html'), 'utf8');
  assert.doesNotMatch(html, /RayCal|\.filmstrip|#explorer/i);

  server = createServer(async (req, res) => {
    const relative = req.url === prefix ? 'index.html'
      : new URL(req.url, 'http://localhost').pathname.startsWith(prefix + '_astro/')
        ? '_astro/' + path.basename(req.url)
        : '';
    const type = mimeTypes[path.extname(relative)];
    const contents = type && await readFile(path.join(root, 'dist', relative)).catch(() => null);
    if (!contents) res.writeHead(404).end();
    else res.writeHead(200, {'Content-Type': type}).end(contents);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + prefix;

  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      // Reload between two unseen groups. When scrolling up, the trailing
      // paragraph enters first; scrolling down, the heading enters first.
      for (const width of [390, 1200]) {
        const p = await browser.newPage({viewport: {width, height: 760}, reducedMotion: 'no-preference'});
        await p.addInitScript(() => {
          window.moves = [];
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, options) {
            if (options?.id === 'section-arrival') {
              window.moves.push([this.parentElement.id, this.tagName, parseFloat(frames[0].translate.split(' ')[1])]);
            }
            return animate.call(this, frames, options);
          };
        });
        await p.goto(url);
        await p.evaluate(() => document.querySelector('#journal').scrollIntoView({behavior:'instant'}));
        await p.waitForFunction(() => scrollY > innerHeight);
        const savedY = await p.evaluate(() => scrollY);
        await p.reload();
        // Headless WebKit may reset to the top on reload. Recreate late UA
        // position restoration in that case, not a smooth trip via all sections.
        await p.evaluate(top => {
          if (scrollY !== top) scrollTo({top, behavior:'instant'});
        }, savedY);
        await p.waitForFunction(() => scrollY > innerHeight, null, {timeout:4000});
        for (const [id, sign] of [['map', -1], ['references', 1]]) {
          await p.evaluate(({id, sign}) => {
            const node = document.querySelector('#' + id + (sign < 0 ? ' p' : ' h2'));
            const rect = node.getBoundingClientRect();
            scrollBy({top: rect.top + rect.height/2 - (sign < 0 ? 0 : innerHeight), behavior:'instant'});
          }, {id, sign});
          await p.waitForFunction(id => moves.some(m => m[0] === id), id, {timeout:4000});
          const group = await p.evaluate(id => moves.filter(m => m[0] === id), id);
          assert.deepEqual(group.map(m => m[1]), ['H2', 'P']);
          assert.equal(Math.sign(group[0][2]), sign);
          assert.equal(group[0][2], group[1][2]);
          console.log(engine.name(), width, id, group);
        }
        await p.close();
      }

      // The stored theme must affect the actual palette without a client bundle.
      const firstPaint = await browser.newPage({colorScheme: 'light'});
      await firstPaint.addInitScript(() => {
        localStorage.setItem('field-notes-theme', 'dark');
        localStorage.setItem('raycal-color-scheme', 'light');
      });
      await firstPaint.route(url, route => route.fulfill({
        contentType: 'text/html',
        body: html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,
          script => /^<script\b[^>]*data-theme-initializer\b/.test(script) ? script : ''),
      }));
      await firstPaint.goto(url);
      assert.equal(await firstPaint.locator('html').getAttribute('data-theme'), 'dark');
      assert.equal(await firstPaint.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(19, 37, 26)');
      assert.equal(await firstPaint.locator('#field-theme').getAttribute('aria-label'), 'Switch color theme');
      await firstPaint.close();

      for (const [width, motion] of [[1200, 'no-preference'], [390, 'reduce']]) {
        const reduced = motion === 'reduce';
        const page = await browser.newPage({viewport: {width, height: 760}, colorScheme: 'dark', reducedMotion: motion});
        const errors = [];
        page.on('pageerror', err => errors.push(err.message));
        await page.addInitScript(() => {
          window.arrivals = [];
          window.themeEvents = 0;
          document.addEventListener('field-notes-palette', () => window.themeEvents++);
          const animate = Element.prototype.animate;
          Element.prototype.animate = function (frames, options) {
            if (options?.id === 'section-arrival') window.arrivals.push(this.textContent.trim());
            return animate.call(this, frames, options);
          };
          const scrollTo = window.scrollTo;
          window.scrollTo = function (options, y) {
            if (typeof options === 'object') window.lastScrollBehavior = options.behavior;
            return scrollTo.call(this, options, y);
          };
        });
        await page.goto(url);
        const toggle = page.locator('#field-theme');
        const nav = page.getByRole('navigation', {name: 'Field notes sections'});
        const home = nav.getByRole('link', {name: 'Field Notes, back to top'});
        const menu = nav.getByRole('button', {name: 'Browse'});
        const back = page.getByRole('button', {name: 'Back to top', exact: true});
        const journal = nav.locator('a[href="#journal"]');
        const rootStyle = () => page.locator('html').evaluate(el => getComputedStyle(el).scrollBehavior);

        assert.equal(await rootStyle(), reduced ? 'auto' : 'smooth');
        assert.equal(await toggle.getAttribute('aria-label'), 'Switch to light mode');
        await page.emulateMedia({colorScheme: 'light'});
        await page.waitForFunction(() => document.querySelector('#field-theme').title === 'Switch to dark mode');
        await toggle.focus();
        await page.keyboard.press('Enter');
        await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark' && window.themeEvents >= 2);
        assert.equal(await page.evaluate(() => localStorage.getItem('field-notes-theme')), 'dark');
        await page.reload();
        assert.equal(await toggle.getAttribute('aria-label'), 'Switch to light mode');
        if (!reduced) await page.locator('#journal h2[data-arrival-pending]').waitFor();
        else assert.equal(await page.locator('#journal h2').getAttribute('data-arrival-pending'), null);
        assert.equal(await page.locator('h1').getAttribute('data-arrival-pending'), null);
        await back.waitFor({state: "hidden"});

        if (width < 920) {
          assert.equal(await menu.getAttribute('aria-controls'), 'field-links');
          assert.ok(!await journal.isVisible());
          await menu.click();
          assert.ok(await journal.isVisible());
          await page.keyboard.press('Escape');
          assert.equal(await menu.getAttribute('aria-expanded'), 'false');
          assert.ok(await menu.evaluate(el => el === document.activeElement));
          await menu.click();
          await page.locator('header').click({position: {x: 100, y: 250}});
          assert.ok(!await journal.isVisible());
          await menu.click();
        } else assert.ok(!await menu.isVisible());
        await journal.click();
        assert.equal(page.context().pages().length,1);
        await page.waitForFunction(() => location.hash === '#journal' && Math.abs(document.querySelector('#journal').getBoundingClientRect().top - document.querySelector('nav').getBoundingClientRect().bottom) < 2);
        await page.waitForFunction(() => document.querySelector('a[href="#journal"]').getAttribute('aria-current') === 'location');
        assert.equal(await nav.evaluate(el => Math.round(el.getBoundingClientRect().top)), 0);
        if (width < 920) assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        await page.waitForFunction(() => {
          const clip = document.querySelector('[data-reading-progress]').style.clipPath;
          return Number.parseFloat(clip.split(' ')[1]) < 100;
        });
        assert.ok(await back.isVisible());

        const journalArrivals = () => page.evaluate(() => window.arrivals.filter(s => /^(Journal|What we recorded)/.test(s)));
        if (!reduced) {
          await page.waitForFunction(() => window.arrivals.includes('What we recorded after the first rain.'));
          assert.deepEqual(await journalArrivals(), ['Journal', 'What we recorded after the first rain.']);
        } else assert.deepEqual(await journalArrivals(), []);

        await back.click();
        await page.waitForFunction(() => scrollY === 0 && !location.hash);
        assert.ok(await home.evaluate(el => el === document.activeElement));
        assert.equal(await page.evaluate(() => window.lastScrollBehavior), reduced ? 'instant' : 'smooth');
        await back.waitFor({state: "hidden"});

        // Revisiting a reading unit never replays it. Preference changes clear all
        // pending elements rather than leaving them dimmed.
        await page.evaluate(() => document.querySelector('#journal').scrollIntoView({behavior: 'instant'}));
        await page.waitForFunction(() => document.querySelector('a[href="#journal"]').getAttribute('aria-current') === 'location');
        assert.equal((await journalArrivals()).length, reduced ? 0 : 2);
        await page.emulateMedia({reducedMotion: 'reduce'});
        await page.waitForFunction(() => !document.querySelector('[data-arrival-pending]'));
        assert.deepEqual(errors, []);
        await page.close();
        console.log('PASS:', engine.name(), width, motion, 'first paint, theme, navigation, progress, back-to-top, one-shot arrival');
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(root, {recursive: true, force: true});
}
