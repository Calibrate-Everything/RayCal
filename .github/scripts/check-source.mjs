// npm ci installs both compilers through the pinned Astro/Vite toolchain.
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {transform as compileAstro} from '@astrojs/compiler';
import {transform as parse} from 'esbuild';

for (const filename of process.argv.slice(2)) {
  try {
    const source = await readFile(filename, 'utf8');
    const ext = extname(filename).slice(1);
    const options = {sourcefile: filename, logLevel: 'silent'};
    if (ext === 'astro') {
      const result = await compileAstro(source, {filename});
      for (const diagnostic of result.diagnostics) {
        if (diagnostic.severity === 1) throw new Error(diagnostic.text);
      }
      await parse(result.code, {...options, loader: 'ts'});
    } else {
      await parse(source, {...options, loader: ['cjs', 'mjs'].includes(ext) ? 'js' : ext});
    }
  } catch (error) {
    console.error(filename + ': ' + error.message);
    process.exitCode = 1;
  }
}
