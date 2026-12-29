// A physically fixed viewing ray and a material point tracked on screen are different.
import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {resolve} from 'node:path';import {chromium} from 'playwright';import assert from 'node:assert/strict';
const root=resolve(import.meta.dirname,'..');const srv=createServer(async(req,res)=>{let path=req.url.split('?')[0];try{res.setHeader('Content-Type',path==='/'?'text/html':'application/javascript');
res.end(path==='/'?'<style>body{margin:0}.z{display:flex}.v{width:420px;height:420px}</style><div class=z><div class=v data-viewport=map></div><div class=v data-viewport=capture></div></div><script type=importmap>{"imports":{"three":"/node_modules/three/build/three.module.js"}}</script>':await readFile(root+path))}catch{res.statusCode=404;res.end()}});
await new Promise(r=>srv.listen(0,'127.0.0.1',r));let b=await chromium.launch();try{let p=await b.newPage({viewport:{width:900,height:600}});await p.goto('http://127.0.0.1:'+srv.address().port);let result=await p.evaluate(async()=>{
const T=await import('three'),{installAtlasInteraction}=await import('/src/lib/ray-atlas/interaction.js'),{field}=await import('/src/lib/ray-atlas/surface.js');let f=await field('/',1),z=document.querySelector('.z'),vs=z.children;
let cam=new T.PerspectiveCamera(35,1,.1,20);cam.position.z=4;cam.lookAt(0,0,0);cam.updateMatrixWorld();let local=[];const control=installAtlasInteraction({zone:z,left:{el:vs[0],cam},right:{el:vs[1],cam},getField:()=>f,getCapture:()=>null,getPose:()=>f.group.quaternion,setPose:q=>f.group.quaternion.copy(q),onPick:()=>{},onClear:()=>{},onSphereMotion:d=>local.push(d.clone())});
const hover=(x,y)=>vs[0].dispatchEvent(new PointerEvent('pointermove',{bubbles:true,button:-1,buttons:0,pointerType:'mouse',clientX:x,clientY:y}));
const angularLength=()=>local.slice(1).reduce((s,d,i)=>s+d.angleTo(local[i]),0);hover(210,210);
for(let i=0;i<=60;i++){f.group.rotation.y=.25*i/60;control.refresh()}const still=angularLength();
local=[];const fixed=new T.Vector3(0,0,1);
for(let i=0;i<=60;i++){f.group.rotation.y=.25*i/60;let ndc=f.group.localToWorld(fixed.clone()).project(cam);hover((ndc.x+1)*210,(1-ndc.y)*210);control.refresh()}const tracking=angularLength();
local=[];for(let i=0;i<60;i++)control.refresh();const bothStill=angularLength();control.dispose();return {still,tracking,bothStill}});
console.log(result);assert(Math.abs(result.still-.25)<.003);assert(result.tracking<.02);assert(result.bothStill<.00001)
}finally{await b.close();srv.close()}