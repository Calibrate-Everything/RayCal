// Build an independent Astro page with the real component, not a copy of its markup.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {cp, mkdir, mkdtemp, readFile, rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {createPublication} from '../src/lib/publication.js';
import {project} from './fixtures/paper-intro/project.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const publication = createPublication(project);
const title = 'Tide Notes: Recording Coastal Changes';
assert.equal(publication.pageURL, 'https://example.org/research/tides/');
assert.equal(publication.title, title);
assert.equal(publication.shareImage, undefined);
const [pageEntity, article] = publication.graph['@graph'];
assert.equal(pageEntity.mainEntity['@id'], article['@id']);
assert.equal(article.description, project.description);
assert.deepEqual(article.author.map(author => author.name), ['Éva North', 'Sam West']);
assert.doesNotMatch(JSON.stringify(publication.graph), /RayCal|affiliation|North \(editor\)/);
assert.equal(new Set(publication.bib.split('\n').slice(1,-1).map(row=>row.indexOf('='))).size,1);
assert.match(publication.bibDisplay, /North, Éva and West, Sam/);
assert.match(publication.bib, /North, \{\\'E\}va and West, Sam/);
assert.match(publication.bib, /\{\{Tide Notes\}: Recording Coastal Changes\}/);

const scratch = path.join(root,'test-results');
await mkdir(scratch, {recursive:true});
const fixture = await mkdtemp(path.join(scratch,'paper-intro-'));
let server, browser;
try {
  for (const [src, dest] of [
    ['src/components/PaperIntro.astro','src/components/PaperIntro.astro'],
    ['src/lib/publication.js','src/lib/publication.js'],
    ['tools/fixtures/paper-intro/project.js','src/lib/project.js'],
    ['src/styles/site.css','src/styles/site.css'],
    ['src/styles/image-theme.css','src/styles/image-theme.css'],
    ['src/styles/hero.css','src/styles/hero.css'],
    ['tools/fixtures/paper-intro/index.astro','src/pages/index.astro'],
    ['astro.config.mjs','astro.config.mjs'],
  ]) {
    await mkdir(path.dirname(path.join(fixture,dest)), {recursive:true});
    await cp(path.join(root,src), path.join(fixture,dest));
  }
  const base = '/fixture/';
  execFileSync(process.execPath, [path.join(root,'node_modules/astro/bin/astro.mjs'), 'build'], {
    cwd:fixture, env:{...process.env, RAYCAL_BASE_PATH:base}, stdio:'inherit',
  });

  const html = await readFile(path.join(fixture,'dist/index.html'),'utf8');
  assert.doesNotMatch(html, /RayCal|cmu-seal|brand-logo|<video\b/);
  server = createServer(async (req,res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === base) {
      res.writeHead(200, {'Content-Type':'text/html'}).end(html);
    } else if (pathname.startsWith(base+'_astro/') && path.extname(pathname) === '.css') {
      const css = await readFile(path.join(fixture,'dist/_astro',path.basename(pathname))).catch(() => null);
      css ? res.writeHead(200, {'Content-Type':'text/css'}).end(css) : res.writeHead(404).end();
    } else {
      res.writeHead(404).end();
    }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  browser = await chromium.launch();
  const page = await browser.newPage({reducedMotion:'reduce'});
  const responseErrors = [];
  page.on('response',response => {if (!response.ok()) responseErrors.push(response.url())});
  for (const width of [320,1200]) {
    await page.setViewportSize({width,height:800});
    await page.goto('http://127.0.0.1:'+server.address().port+base);
    const header = page.locator('header#paper');
    const heading = header.getByRole('heading', {name:title, exact:true, level:1});
    assert.ok(await heading.isVisible());
    assert.equal(await heading.innerText(), title);
    assert.equal(await header.locator('.author-row').count(),1);
    assert.deepEqual(await header.locator('.author-row > span').allTextContents(),['Éva North (editor)1','Sam West']);
    assert.equal(await header.getByRole('link', {name:'Éva North (editor)'}).getAttribute('href'),'https://example.org/eva');
    assert.equal(await header.getByRole('link', {name:'Paper', exact:true}).getAttribute('href'),'https://example.org/article');
    assert.match(await header.locator('.affils').innerText(), /Coastal Lab/);
    assert.equal(await header.locator('.org-marks, .contribution-note, .subtitle-lines, img, video').count(),0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.deepEqual(responseErrors, []);
  console.log('PASS: isolated two-author PaperIntro, optional content, plain title at 320/1200px, and publication derivation.');
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  await rm(fixture, {recursive:true,force:true});
}
