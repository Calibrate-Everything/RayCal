// Trace resolved static and literal dynamic imports, including re-exports.
// Shared browser behaviors may use other shared modules, never scientific
// adapters or project content. Only playback may pull in the HLS engine.
import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {build} from 'esbuild';

const folders = ['src/lib/site/', 'src/lib/interactive-figure/'];
const media = ['src/lib/clip-playback.ts', 'src/lib/clip-posters.ts', 'src/lib/media-manifest.ts'];
const entries = [...media];
for (const dir of folders) {
  for (const file of await readdir(dir)) if (/\.[jt]s$/.test(file)) entries.push(dir + file);
}
for (const entry of entries) {
  const {metafile} = await build({entryPoints:[entry], bundle:true, write:false,
    platform:'browser', format:'esm', packages:'external', metafile:true, logLevel:'silent'});
  for (const [file, {imports}] of Object.entries(metafile.inputs)) {
    assert(folders.some(dir => file.startsWith(dir)) || media.includes(file),
      entry + ' depends on a project or undeclared module: ' + file);
    for (const dep of imports.filter(dep => dep.external))
      assert(entry === media[0] && dep.path === 'hls.js',
        entry + ' unexpectedly requires ' + dep.path);
  }
}
console.log('Checked shared import boundaries for ' + entries.length + ' browser modules.');
