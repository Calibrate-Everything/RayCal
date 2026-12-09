// Upgrade the frame timer in Viser 1.1.1's offline React Three Fiber bundle.
// Only run on a fresh export. Refuse unknown client versions; recording data,
// CSS, WASM decoder and offline packaging stay intact. Requires Node 24+.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { zstdCompressSync, zstdDecompressSync, constants } from 'node:zlib';

const file=process.argv[2];
const html=await readFile(file,'utf8');
const header=/data-p="([^"]+)" data-ss="(\d+)" data-cs="(\d+)"/;
const [,payload,ss,cs]=html.match(header);
const digits="!#$%()*+,-./0123456789:;=?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_abcdefghijklmnopqrstuvwxyz{|}~";
// Standalone Viser stores zstd bytes as big-endian base88 blocks.
function decode(s){
  const out=[];
  for(let i=0;i<s.length;i+=5){
    const g=s.slice(i,i+5);let v=0;
    for(const c of g){const digit=digits.indexOf(c);assert(digit!==-1);v=v*88+digit;}
    const bytes=Buffer.alloc(g.length-1);bytes.writeUIntBE(v,0,bytes.length);out.push(bytes);
  }
  return Buffer.concat(out);
}
function encode(bytes){
  const parts=[];
  for(let i=0;i<bytes.length;i+=4){
    const n=Math.min(4,bytes.length-i);let v=bytes.readUIntBE(i,n),block='';
    for(let j=0;j<n+1;j++){block=digits[v%88]+block;v=Math.floor(v/88);}
    parts.push(block);
  }
  return parts.join('');
}
const plain=zstdDecompressSync(decode(payload));assert.equal(plain.length,+ss+(+cs));
const client=plain.subarray(+ss);
assert.equal(createHash('sha256').update(client).digest('hex'),'a3f053106a01e149d3c6a6fedd1c705054199165e9a94c68b8791b0cdac092a1','Review updated Viser client before applying this adaptation');
const timer=(await readFile(new URL(import.meta.resolve('three/src/core/Timer.js')),'utf8')).replace('export { Timer };','');
const old='clock:new tc,';
assert.equal(client.toString().split(old).length,2);
// Fiber expects start/stop, writable elapsedTime for manual stepping, and a
// delta per frame. Camera-animation consumers read but must not advance time.
const adapter=`clock:new ((function(){${timer}
  return class {
    constructor(){this.start()}
    start(){this.timer=new Timer();this.elapsedTime=0;this.running=true}
    stop(){this.running=false}
    getDelta(){
      if(!this.running)return 0;
      this.timer.update();const delta=this.timer.getDelta();this.elapsedTime+=delta;return delta;
    }
    getElapsedTime(){return this.elapsedTime}
  }
})())(),`;
const updated=Buffer.from(client.toString().replace(old,()=>adapter));
const compressed=zstdCompressSync(Buffer.concat([plain.subarray(0,+ss),updated]),{
  params:{[constants.ZSTD_c_compressionLevel]:19}
});
const data=encode(compressed);
assert.deepEqual(decode(data),compressed);
await writeFile(file,html.replace(header,()=>`data-p="${data}" data-ss="${ss}" data-cs="${updated.length}"`));
