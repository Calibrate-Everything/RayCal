import { defineConfig } from 'astro/config';

export default defineConfig({
  base: '/shell-example/',
  srcDir: './tools/fixtures/base-shell/src',
  publicDir: './tools/fixtures/base-shell/public',
  devToolbar: { enabled: false },
});
