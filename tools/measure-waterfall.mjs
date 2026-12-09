// node tools/measure-waterfall.mjs [entry URL] [output JSON]
// CDP includes both documents of the public cross-origin JS redirect and range requests.
import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
const [url='https://ray-cal.github.io/',out='waterfall.json']=process.argv.slice(2);
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
const report={url,date:new Date().toISOString(),browser:browser.version(),runs:[]};
try{
 for(const [width,height] of [[1440,920],[390,844]]){
  const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,serviceWorkers:'block'});
  const page=await ctx.newPage(),cdp=await ctx.newCDPSession(page);
  const network={offline:false,downloadThroughput:1250000,uploadThroughput:625000,latency:55};
  await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
  await cdp.send('Network.emulateNetworkConditions',network);
  const rows=[],pending=new Map(),errors=[],phases={};let phase='arrival',zero;
  cdp.on('Network.requestWillBeSent',e=>{
   if(!/^https?:/.test(e.request.url))return;
   zero??=e.timestamp;const row={phase,url:e.request.url,type:e.type,startMs:Math.round((e.timestamp-zero)*1000)};
   rows.push(row);pending.set(e.requestId,row);
  });
  cdp.on('Network.dataReceived',e=>{const r=pending.get(e.requestId);if(r)r.partialEncodedBytes=(r.partialEncodedBytes||0)+e.encodedDataLength;});
  cdp.on('Network.responseReceived',e=>{const r=pending.get(e.requestId);if(r)Object.assign(r,{status:e.response.status,ttfbMs:Math.round((e.timestamp-zero)*1000)-r.startMs,encoding:e.response.headers['content-encoding']||'identity'});});
  cdp.on('Network.loadingFinished',e=>{const r=pending.get(e.requestId);if(r)Object.assign(r,{endMs:Math.round((e.timestamp-zero)*1000),wireBytes:e.encodedDataLength});});
  cdp.on('Network.loadingFailed',e=>{const r=pending.get(e.requestId);if(r)r.failure=e.errorText;});
  await page.addInitScript(()=>new PerformanceObserver(l=>window.__lcp=l.getEntries().at(-1)?.startTime).observe({type:'largest-contentful-paint',buffered:true}));
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(url,{waitUntil:'commit',timeout:90000});
  await page.locator('[data-hero]').waitFor({timeout:90000});await page.waitForLoadState('load',{timeout:90000});await page.waitForTimeout(1500);
  phases.arrival=await page.evaluate(()=>{const n=performance.getEntriesByType('navigation')[0];return{finalURL:location.href,loadMs:Math.round(n.loadEventEnd),lcpMs:Math.round(window.__lcp),title:document.title};});
  phase='rail';await page.locator('#demos .clip').nth(1).evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await page.waitForTimeout(4500);
  phases.rail=await page.locator('#demos video[src]').evaluateAll(v=>v.map(x=>({file:x.currentSrc.split('/').pop(),playing:!x.paused,time:x.currentTime})));
  phase='chapter';await page.locator('[data-stage="input"]').evaluate(e=>{e.scrollIntoView({block:'center',behavior:'instant'});e.dispatchEvent(new MouseEvent('click',{bubbles:true}));});
  await page.locator('[data-detail="input"] [data-media-deck]').evaluate(e=>e.scrollIntoView({behavior:'instant',block:'center'}));await page.waitForTimeout(5500);
  phases.chapter=await page.locator('[data-detail="input"] video').evaluateAll(v=>v.map(x=>({file:x.currentSrc.split('/').pop(),playing:!x.paused,time:x.currentTime})));
  const docs=rows.filter(r=>r.type==='Document');
  phases.arrival.finalNavigationStartMs=docs.find(r=>r.url===phases.arrival.finalURL)?.startMs;
  const summary={};for(const key of Object.keys(phases)){const rr=rows.filter(r=>r.phase===key);summary[key]={requests:rr.length,completed:rr.filter(r=>r.wireBytes!=null).length,wireBytesIncludingPartial:rr.reduce((s,r)=>s+(r.wireBytes??r.partialEncodedBytes??0),0),completedWireBytes:rr.reduce((s,r)=>s+(r.wireBytes||0),0)};}
  report.runs.push({width,height,network,summary,phases,errors,rows});await writeFile(out,JSON.stringify(report,null,2)+'\n');console.log(width,phases,summary);await ctx.close();
 }
}finally{await browser.close();}
