import assert from 'node:assert/strict';
import {makeGrid,buildModels,responseMetrics} from '../src/lib/ray-influence-math.js';

const points=makeGrid(21,21), models=buildModels(points,160);
// Golden values from the source HTML demo at off-centre sample 106.
const reference={
  individual_ray_identity:[882,1,0],
  independent_controls_6x6:[72,88,.07634161645332335],
  cubic_bspline_6x6:[72,179,.11220399101931078],
  cubic_bspline_12x12:[288,61,.03229258760584414],
  polynomial_d7:[72,441,.35889282349058205],
  spherical_harmonic_l5:[72,436,.17053901476647662],
  radial_parametric_proxy:[7,441,1.178358216118623],
  hybrid_parametric_bspline:[79,441,1.1654507131865772],
};
assert.deepEqual(Object.keys(models),Object.keys(reference));
for(const [key,[count,affected,mean]] of Object.entries(reference)){
  const m=models[key],d=[.019,-.008],r=responseMetrics(m,points,106,d,160);
  assert.equal(m.parameterCount,count);assert.equal(Math.round(r.affectedRayFraction*441),affected);
  assert.ok(Math.abs(r.meanCollateralDegrees-mean)<2e-6,key+' collateral');
  assert.ok(r.response[106].every((v,i)=>Math.abs(v-d[i])<2e-10),key+' selected displacement');
  assert.equal(responseMetrics(m,points,106,[0,0],160).affectedRayFraction,0);
}
console.log('All eight reference models: capacities, affected counts, collateral motion, requested tangent and zero nudge passed.');

if(process.env.SITE_URL){
  const {chromium}=await import('playwright'),browser=await chromium.launch();
  try {
    for(const mobile of [false,true]){
      const page=await browser.newPage({viewport:{width:mobile?360:1280,height:800},hasTouch:mobile,isMobile:mobile,
        colorScheme:'light',reducedMotion:'reduce'});
      await page.goto(process.env.SITE_URL,{waitUntil:'domcontentloaded'});
      const stage=page.locator('[data-stage="ray"]');
      if(await stage.count()) {await stage.focus(); await stage.press('Enter');}
      const root=page.locator('[data-ray-influence]'), canvas=root.locator('canvas'), 
        ui=k=>root.locator('[data-ri='+k+']');
      await canvas.scrollIntoViewIfNeeded();
      await root.locator('select:not(:disabled)').waitFor();
      assert.equal(await ui('model').locator('option').count(),8);
      assert.equal(await ui('point').innerText(),'(0.0, 0.0)');
      assert.ok((await canvas.boundingBox()).width>180);
      const width=await root.evaluate(el=>el.scrollWidth-el.clientWidth);assert.ok(width<=1,'layout overflow: '+width);
      const bounds=await canvas.boundingBox();assert.ok(Math.abs(bounds.width-bounds.height)<1);
      if(!mobile){const info=await root.locator('.ri-inspect').boundingBox();assert.ok(info.x+info.width<=bounds.x+1)}
      const palette=await canvas.evaluate(c=>{
        const ctx=c.getContext('2d'),center=Math.floor(c.width/2),pixels=ctx.getImageData(0,0,c.width,c.height).data;
        const selected=Array.from(ctx.getImageData(center,center,1,1).data);
        let orange=false;for(let i=0;i<pixels.length;i+=4)if(pixels[i]===210&&pixels[i+1]===106&&pixels[i+2]===0){orange=true;break}
        return {selected,orange};
      });
      assert.deepEqual(palette,{selected:[10,132,214,255],orange:true});
      for(const key of Object.keys(reference)) {
        await ui('model').selectOption(key);
        assert.equal(await ui('parameters').innerText(),String(reference[key][0]));
      }
      await ui('model').selectOption('individual_ray_identity');
      await canvas.press('ArrowRight');assert.equal(await ui('point').innerText(),'(0.1, 0.0)');
      const readAngle=()=>root.locator('[data-vectors=selected]').evaluate(el=>{
        const [x,y,X,Y]=el.getAttribute('d').match(/-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/gi).slice(0,4).map(Number);
        return Math.atan2(y-Y,X-x)*180/Math.PI;
      });
      assert.ok(Math.abs(await readAngle()-30)<.001);
      const initial=await ui('selected').innerText();await canvas.press('Shift+ArrowUp');
      assert.notEqual(await ui('selected').innerText(),initial);assert.equal(await ui('affected').innerText(),'1 / 441');
      await canvas.scrollIntoViewIfNeeded();
      await canvas.click({trial:true});
      const b=await canvas.boundingBox(), x=b.x+b.width*.3, y=b.y+b.height*.4;
      if(mobile){
        const cdp=await page.context().newCDPSession(page);
        for(const [type,dx] of [['touchStart',0],['touchMove',30],['touchEnd',0]])
          await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]});
      } else {
        await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+30,y,{steps:4});await page.mouse.up();
      }
      assert.notEqual(await ui('point').innerText(),'(0.1, 0.0)');
      assert.ok(parseFloat(await ui('selected').innerText())>2);
      await ui('reset').click();assert.equal(await ui('point').innerText(),'(0.0, 0.0)');
      assert.equal(await ui('selected').innerText(),initial);assert.ok(Math.abs(await readAngle()-30)<.001);
      const pixel=()=>canvas.evaluate(el=>Array.from(el.getContext('2d').getImageData(0,0,1,1).data));
      assert.deepEqual(await pixel(),[246,247,249,255]);
      await page.emulateMedia({colorScheme:'dark'});
      await page.waitForFunction(()=>document.querySelector('[data-ray-influence] canvas').getContext('2d').getImageData(0,0,1,1).data[0]===5);
      assert.deepEqual(await pixel(),[5,6,8,255]);
      await page.locator('#scheme').click();
      assert.deepEqual(await pixel(),[246,247,249,255]);
      await page.close();console.log('Browser interaction, theme pixels and layout passed:',mobile?'360px touch':'1280px mouse');
    }
  } finally { await browser.close(); }
}
