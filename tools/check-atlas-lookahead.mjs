import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';

const base=process.env.SITE_URL || 'http://127.0.0.1:8769/RayCal/';
for (const [engine,width] of [[webkit,390],[webkit,1200],[chromium,1200]]) {
  const browser=await engine.launch(engine===chromium ? {args:['--enable-unsafe-swiftshader']} : {});
  try {
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width<600,isMobile:width<600});
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    page.on('console',m=>{if(/Skipping Ray Atlas|shader error/i.test(m.text()))errors.push(m.text())});
    await page.addInitScript(()=>{
      window.work={};
      for(const name of ['compileShader','bufferData','texSubImage2D']){
        const gl=WebGL2RenderingContext.prototype,draw=gl[name];
        gl[name]=function(...args){
          if(this.canvas.closest?.('.atlas[data-phase=transition]')) work[name]=(work[name]||0)+1;
          return draw.apply(this,args);
        };
      }
    });
    await page.goto(base+'#ray-map',{waitUntil:'domcontentloaded'});
    const atlas=page.locator('.atlas');
    await atlas.locator('[data-play][aria-checked=true]').click();
    const dots=atlas.locator('.dot'), n=await dots.count();
    assert.ok(n>1);
    for(let i=0;i<n;i++){
      const next=(i+1)%n;
      await page.waitForSelector('.atlas[data-prepared="'+next+'"]',{timeout:12000});
      await page.evaluate(()=>{window.work={};window.t0=performance.now()});
      if(width<600) await dots.nth(next).tap();else await dots.nth(next).click();
      await page.waitForSelector('.atlas[data-phase=transition]');
      await page.waitForSelector('.atlas[data-current="'+next+'"][data-phase=steady]');
      const stats=await page.evaluate(()=>[window.work,performance.getEntriesByType('resource')
        .filter(r=>r.startTime>=t0 && r.name.includes('/ray-atlas/')).map(r=>r.name)]);
      assert.deepEqual(stats,[{},[]]);
      console.log(engine.name(),width,i,'→',next,'no cold uploads, shader compiles or new Atlas requests');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
