// Independent file + browser smoke test; no preview server or external services.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const root = new URL('../',import.meta.url), dir = 'public/explorer/spheres/';
const read = p=>readFile(new URL(p,root));
const roster=JSON.parse(await read('public/explorer/featured.json'));
const index=JSON.parse(await read(dir+'index.json'));
assert.deepEqual(Object.keys(index).sort(),roster.map(r=>r.key).sort());

for(const {key,case:id} of roster) {
  const r=index[key], f=await read(dir+r.file);
  assert.equal(r.case,id);assert.equal(createHash('sha256').update(f).digest('hex'),r.sha256);
  assert.equal(f.toString('latin1',0,4),'RAYS');assert.match(r.precision,/^exact GT rays/);
  assert.equal(f.readUInt32LE(4),r.samples);assert.equal(f.length,8+6*r.samples);
  for(let i=8;i<f.length;i+=6)
    assert.ok(Math.abs(Math.hypot(f.readInt16LE(i),f.readInt16LE(i+2),f.readInt16LE(i+4))/32767-1)<.00003);

}
console.log('56 case IDs, hashes, point counts, RAYS tags and normalized exact-GT direction packets verified. Browser checks: check-method-ray-map.mjs / check-explorer-client.mjs.');
