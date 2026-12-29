// npm ci; install Google Chrome. SITE_URL overrides the public redirect for previews.
// AUDIT_JSON=/tmp/raycal.json node tools/check-live-console.mjs
import { chromium } from 'playwright';
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const start = process.env.SITE_URL || 'https://ray-cal.github.io/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const cdp = await page.context().newCDPSession(page);
const report = { start, time: new Date().toISOString(), browser: await cdp.send('Browser.getVersion'),
  navigations: [], interactions: [], log: [], console: [], exceptions: [], failures: [], cancellations: [], http: [] };
const frameUrls = new Map(), contexts = new Map(), requests = new Map();
let step = 'navigation';
cdp.on('Page.frameNavigated', ({frame}) => {
  frameUrls.set(frame.id,frame.url);
  report.navigations.push({step,url:frame.url,parent:frame.parentId});
});
cdp.on('Runtime.executionContextCreated', ({context}) => contexts.set(context.id,context.auxData?.frameId));
cdp.on('Runtime.consoleAPICalled', ({type,args,stackTrace,executionContextId}) => {
  const values = args.map(x => String(x.value ?? x.description ?? x.type).slice(0,900));
  report.console.push({step,type,text:values.join(' '),url:frameUrls.get(contexts.get(executionContextId)),
    source:stackTrace?.callFrames[0]?.url?.slice(0,300)});
});
cdp.on('Runtime.exceptionThrown', ({exceptionDetails:e}) => report.exceptions.push({step,text:e.exception?.description||e.text,url:e.url}));
cdp.on('Log.entryAdded', ({entry:e}) => report.log.push({step,source:e.source,level:e.level,text:e.text,url:e.url?.slice(0,300)}));
cdp.on('Network.requestWillBeSent', e=>requests.set(e.requestId,e.request.url));
cdp.on('Network.loadingFailed', e=>(e.canceled ? report.cancellations : report.failures).push({step,url:requests.get(e.requestId),text:e.errorText}));
cdp.on('Network.responseReceived', ({response:r})=>{if(r.status>=400)report.http.push({step,status:r.status,url:r.url})});
page.setDefaultTimeout(35000);
async function run(name,fn) {
  step=name;console.error(name);
  try { await fn();report.interactions.push({name,passed:true}); }
  catch(e) { report.interactions.push({name,passed:false,error:String(e).slice(0,1600)}); }
}
try {
  await Promise.all(['Page','Runtime','Network','Log'].map(d=>cdp.send(d+'.enable')));
  await page.goto(start,{waitUntil:'commit'});
  await page.locator('#scheme').waitFor();
  await page.waitForLoadState('domcontentloaded');
  report.finalUrl = page.url();
  if(!process.env.SITE_URL)assert.equal(report.finalUrl,'https://calibrate-everything.github.io/RayCal/');
  await run('theme',async()=>{
    await page.locator('#scheme').click();
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  });
  await run('clip rail',async()=>{
    const rail=page.locator('#demos .filmstrip');
    await rail.locator('.dot').nth(2).click();
    await page.waitForFunction(()=>document.querySelectorAll('#demos .dot')[2].getAttribute('aria-current')==='true');
  });
  const stages=await page.locator('[data-stage]').evaluateAll(els=>els.map(el=>el.dataset.stage));
  assert(stages.includes('state'));
  for(const id of stages)await run('method '+id,async()=>{
    const trigger=page.locator('[data-stage="'+id+'"]'),panel=page.locator('[data-detail="'+id+'"]');
    await trigger.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await trigger.focus();await trigger.press('Enter');
    await panel.waitFor();await panel.scrollIntoViewIfNeeded();
    if(id==='state'){
      const seek=panel.locator('[data-seek]');await seek.fill('32',{timeout:120000});
      assert.match(await panel.locator('[data-outcome]').innerText(),/State 33/);
      const f=await panel.locator('iframe').elementHandle(),frame=await f.contentFrame();
      assert(await frame.locator('canvas').first().isVisible());report.viewerUrl=frame.url();
      await panel.locator('[data-observations]').check();await panel.locator('[data-capture]').fill('4');
    } else if(id==='initial'){
      await panel.locator('canvas').first().waitFor();
    }
    await page.waitForTimeout(250);
  });
  await run('results chart',async()=>{
    const tab=page.locator('#quant-tab-motion');await tab.click();assert.equal(await tab.getAttribute('aria-selected'),'true');
  });
  await run('explorer',async()=>{
    const scope=page.locator('[data-ex="scope"]'),jump=page.locator('[data-ex="jump"]');
    await scope.focus();
    await page.waitForFunction(()=>document.querySelector('[data-ex=jump]').length>0);
    await scope.selectOption('full');
    await page.waitForFunction(()=>document.querySelector('[data-ex="jump"]').length>1000);
    await jump.selectOption({index:2});await page.locator('[data-ex="scope"]').selectOption('featured');
    await page.locator('#explorer canvas').first().waitFor();
    await page.locator('[data-ex="split"]').press('ArrowRight');
  });
  await page.waitForTimeout(3500);
  report.frames=page.frames().map(f=>f.url());
} catch(e) {report.fatal=String(e);}
finally {await browser.close();}
const warnings=[...report.log.filter(x=>['warning','error'].includes(x.level)),...report.console.filter(x=>['warning','error','assert'].includes(x.type))];
const summary={finalUrl:report.finalUrl,browser:report.browser.product,interactions:report.interactions,
  frames:report.frames,warnings,exceptions:report.exceptions,failures:report.failures,http:report.http,canceled:report.cancellations.length,fatal:report.fatal};
if(process.env.AUDIT_JSON)await writeFile(process.env.AUDIT_JSON,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify(summary,null,2));
if(report.fatal||report.interactions.some(x=>!x.passed)||warnings.length||report.exceptions.length||report.failures.length||report.http.length)process.exitCode=1;
