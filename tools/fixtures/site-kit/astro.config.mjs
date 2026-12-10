import {defineConfig} from 'astro/config';
export default defineConfig({
  srcDir:'./tools/fixtures/site-kit/src', publicDir:process.env.DEMO_MEDIA_ROOT,
  base:'/', devToolbar:{enabled:false},
});
