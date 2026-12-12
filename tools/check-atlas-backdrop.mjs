// Prove that the camera vignette samples a fixed cube face, not a UV overlay
// stuck to the observer or the optical rig. Read linear RGBA from actual WebGL.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root = new URL('../', import.meta.url);
const files = new Map([
  ['/backdrop.js','src/lib/ray-atlas/environment-backdrop.js'],
  ['/three.module.js','node_modules/three/build/three.module.js'],
  ['/three.core.js','node_modules/three/build/three.core.js'],
]);
const server=createServer(async(req,res)=>{
  const path=files.get(req.url);
  if(path){res.setHeader('Content-Type','text/javascript');res.end(await readFile(new URL(path,root)));return;}
  res.setHeader('Content-Type','text/html');res.end('<script type=importmap>{"imports":{"three":"/three.module.js"}}</script>');
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
let b;
try{
  b=await chromium.launch({args:['--enable-unsafe-swiftshader']});
  const p=await b.newPage();await p.goto('http://127.0.0.1:'+server.address().port);
  const result=await p.evaluate(async()=>{
    const T=await import('three'),{sceneBackdrop}=await import('/backdrop.js');
    const cube=new T.CubeTexture(['red','blue','yellow','orange','magenta','lime'].map(c=>{
      const canvas=document.createElement('canvas');canvas.width=canvas.height=4;const ctx=canvas.getContext('2d');ctx.fillStyle=c;ctx.fillRect(0,0,4,4);return canvas;
    }));
    cube.needsUpdate=true;cube.colorSpace=T.SRGBColorSpace;
    const r=new T.WebGLRenderer({alpha:true,preserveDrawingBuffer:true});r.setSize(240,240);r.setClearColor(0,0);
    const scene=new T.Scene();scene.add(sceneBackdrop(cube));
    const cam=new T.PerspectiveCamera(45,1,.1,40),gl=r.getContext();
    const pixel=(x,y)=>{const px=new Uint8Array(4);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px);return [...px]};
    const draw=z=>{cam.position.set(0,0,z);cam.lookAt(0,0,0);r.render(scene,cam);return pixel(120,120)};
    const front=draw(4),rim=pixel(3,3),back=draw(-4);
    const body=new T.Mesh(new T.BoxGeometry(),new T.MeshBasicMaterial({color:0xffffff}));scene.add(body);const solid=draw(4);r.dispose();return {front,back,rim,solid};
  });
  for(const px of [result.front,result.back])assert(px[3]>50 && px[3]<80);
  assert(result.front[1]>result.front[0]*1.8 && result.back[2]>result.back[1]*1.8);
  assert.equal(result.rim[3],0);assert(result.solid.every(c=>c>250));
  console.log('Real cube face changes with observer; center alpha',result.front[3],'/ 255; outside transparent, opaque model unaffected.');
}finally{await b?.close();server.close();}
