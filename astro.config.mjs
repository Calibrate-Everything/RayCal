import {defineConfig} from 'astro/config';
import react from '@astrojs/react';

export default defineConfig({
  site: 'https://calibrate-everything.github.io',
  base: process.env.RAYCAL_BASE_PATH || '/RayCal/',
  integrations: [react()],
  output: 'static',
  trailingSlash: 'always',
  devToolbar: {enabled: false},
});
