import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
for(const engine of [webkit,chromium]){
 const b=await engine.launch(engine===chromium?{args:['--enable-unsafe-swiftshader']}:{});
 try{const p=await b.newPage({viewport:{width:960,height:840},reducedMotion:'reduce'});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'&&/shader|program/i.test(m.text()))errors.push(m.text())});
 await p.addInitScript(()=>{
 const P=WebGL2RenderingContext.prototype, draw=P.drawArrays, locations=new WeakMap();
 P.drawArrays=function(mode,...args){if(mode===this.POINTS&&this.canvas.closest('[data-viewport=body]')){
 const pg=this.getParameter(this.CURRENT_PROGRAM);let l=locations.get(pg);
 if(!l){l=['inv','lagInv','modelViewMatrix'].map(n=>this.getUniformLocation(pg,n));locations.set(pg,l);}
 if(l.every(Boolean))window.dustMatrices=l.map(u=>Array.from(this.getUniform(pg,u)));
 }return draw.call(this,mode,...args);};
 });
 await p.goto(process.env.SITE_URL,{waitUntil:'domcontentloaded'});const a=p.locator('.atlas'),body=a.locator('[data-viewport=body]'),ctl=a.getByRole('switch',{name:'Auto cycle'});
 await body.scrollIntoViewIfNeeded();await p.waitForFunction(()=>window.dustMatrices);
 assert.equal(await ctl.getAttribute('aria-checked'),'false');
 await ctl.focus();await p.keyboard.press('Space');assert.equal(await ctl.getAttribute('aria-checked'),'true');
 await p.keyboard.press('Space');assert.equal(await ctl.getAttribute('aria-checked'),'false');await body.scrollIntoViewIfNeeded();
 const box=await body.boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.5;
 const snapshot=()=>p.evaluate(()=>window.dustMatrices);
 const before=await snapshot();await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+60,y-25,{steps:4});await p.mouse.up();
 await p.waitForFunction(old=>window.dustMatrices[0].some((v,i)=>Math.abs(v-old[i])>.05),before[0]);
 const after=await snapshot();assert.deepEqual(after[2],before[2],'dust transform must stay world-fixed under optical rotation');
 await p.waitForFunction(()=>window.dustMatrices[0].every((v,i)=>Math.abs(v-window.dustMatrices[1][i])<.015));
 if(process.env.ATLAS_SCREEN_DIR)await a.screenshot({path:process.env.ATLAS_SCREEN_DIR+'/'+engine.name()+'-world-dust.png'});
 assert.deepEqual(errors,[]);console.log(engine.name(),'world-fixed transform, rotated surface response, settling and keyboard switch PASS');
 }finally{await b.close();}
}
