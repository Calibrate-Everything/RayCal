// Run against a built preview: SITE_URL=http://localhost:4321/RayCal/ node tools/check-baseline-links.mjs
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { baselinePapers } from '../src/lib/baseline-papers.js';

const url = process.env.SITE_URL || 'http://localhost:4321/RayCal/';
const browser = await chromium.launch();
try {
  // Crawl rendered text, including chart tabs that are initially hidden.
  const staticPage = await browser.newPage({javaScriptEnabled:false});
  await staticPage.goto(url, {waitUntil:'domcontentloaded'});
  const stats = staticPage.locator('.result-highlights > div');
  assert.deepEqual(await stats.evaluateAll(els=>els.map(el=>el.firstElementChild.textContent)), ['11×','7.5×','0.02°','0.07°']);
  const hits = await staticPage.evaluate(entries=>{
    const papers=new Map(entries), walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    const names=new RegExp('\\b('+[...papers.keys()].join('|')+')\\b','g');
    let count=0;
    while(walker.nextNode()) {
      const n=walker.currentNode;
      if(n.parentElement.closest('script,style')) continue;
      for(const [name] of n.textContent.matchAll(names)) {
        if(n.parentElement.closest('a')?.href!==papers.get(name)) throw Error('Unlinked or incorrect paper: '+n.textContent);
        count++;
      }
    }
    return count;
  }, [...baselinePapers]);
  assert.ok(hits>=21); // 3 highlights + 17 quantitative bars + initial explorer caption.
  await staticPage.close();

  const page = await browser.newPage({reducedMotion:'reduce'});
  await page.goto(url,{waitUntil:'domcontentloaded'});
  const scope=page.locator('[data-ex="scope"]'), jump=page.locator('[data-ex="jump"]');
  await scope.scrollIntoViewIfNeeded();
  for(const [collection,path] of [['featured','explorer/featured.json'],['full','media/results/meta.json']]) {
    const records = await (await page.request.get(new URL(path,url).href)).json();
    const rows=collection==='featured'?records:records.flatMap(g=>g.rows);
    await scope.selectOption(collection);
    await page.waitForFunction(n=>document.querySelector('[data-ex="jump"]').length===n,rows.length);
    const seen=new Set();
    for(const [i,row] of rows.entries()) {
      const method=row.best?.[0];
      if(!method || seen.has(method)) continue;
      assert.ok(baselinePapers.has(method),'Missing publication: '+method);
      seen.add(method);
      await jump.selectOption(String(i));
      const caption=page.locator('[data-best-paper] a');
      assert.equal(await caption.textContent(),method);
      assert.equal(await caption.getAttribute('href'),baselinePapers.get(method));
      const media=page.locator('[data-panel="base"] .ex-map-link');
      const href=await media.getAttribute('href');
      if(href) assert.equal(new URL(href,url).origin,new URL(url).origin); // media still opens locally
    }
    console.log(collection+': '+rows.length+' records, '+seen.size+' distinct winning methods verified');
  }
  console.log(hits+' server-rendered method mentions linked; hero order verified.');
} finally { await browser.close(); }
