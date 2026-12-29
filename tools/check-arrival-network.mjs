// Usage: SITE_URL=http://localhost:4321/RayCal/ node tools/check-arrival-network.mjs
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url=process.env.SITE_URL || 'http://localhost:4321/RayCal/';
const browser=await chromium.launch();
try {
  for(const [width,height] of [[390,844],[1440,920]]){
    const page=await browser.newPage({viewport:{width,height}});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.emulateNetworkConditions',{
      offline:false,downloadThroughput:1250000,uploadThroughput:625000,latency:55,
    });
    const requests=[];
    page.on('request',r=>requests.push(new URL(r.url()).pathname));
    await page.addInitScript(()=>{
      new PerformanceObserver(list=>window.arrivalLcp=list.getEntries().at(-1)?.startTime)
        .observe({type:'largest-contentful-paint',buffered:true});
    });
    await page.goto(url,{waitUntil:'networkidle',timeout:90000});
    const stats=await page.evaluate(()=>{
      const [nav]=performance.getEntriesByType('navigation');
      const transfers=[nav,...performance.getEntriesByType('resource')].map(e=>[e.transferSize,new URL(e.name).pathname]);
      return {bytes:transfers.reduce((sum,[n])=>sum+n,0),loadMs:Math.round(nav.loadEventEnd),
        lcpMs:Math.round(window.arrivalLcp),largest:transfers.sort((a,b)=>b[0]-a[0]).slice(0,5)};
    });
    console.log({width,requests:requests.length,...stats});
    assert.deepEqual(requests.filter(p=>/\/fig\/method-figure2\/|\/fig\/legend\/wheel\.webp$|\/_astro\/MethodRayMap\.|\.mp4$/.test(p)),[],
      'Hidden method chapters, Explorer legend and video should not be requested on arrival');
    assert(!requests.some(p=>/\/(?:noto-sans-latin[^/]*\.woff2|raycal-video-\d+\.webp|optimization-states[^/]*\.js|sphere-150\.webp)$/.test(p)),
      'Offscreen diagram font, overview poster, optimization state and result row previews must wait');
    assert(!requests.some(p=>/\/(?:results\.json|citation\.bib|llms\.txt|cover\/raycal-share\.jpg)$/.test(p)),
      'Discovery downloads and link-preview images must not compete with the hero');
    const posters=await page.locator('.rail .slide .clip-play img[data-src]').evaluateAll(imgs=>
      imgs.map(img=>new URL(img.dataset.src,document.baseURI).pathname.replace(/-\d+\.webp$/,'')));
    assert(!requests.some(path=>posters.some(stem=>path.startsWith(stem+'-')&&path.endsWith('.webp'))),
      'Distant carousel posters should not compete with the hero');
    const poster=page.locator('#demos .slide .clip-play img').nth(1);
    await poster.scrollIntoViewIfNeeded();
    await page.waitForFunction(el=>el.complete&&el.naturalWidth>0,await poster.elementHandle());
    const legend=page.locator('.ex-wheel img');
    await legend.scrollIntoViewIfNeeded();
    await page.waitForFunction(el=>el.complete&&el.naturalWidth>0,await legend.elementHandle());
    await page.close();
  }
}finally{await browser.close();}
