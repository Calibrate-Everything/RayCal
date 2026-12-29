import {defineConfig} from 'astro/config';
import react from '@astrojs/react';
import {project} from './src/lib/project.js';

export default defineConfig({
  site: project.site,
  base: process.env.RAYCAL_BASE_PATH || project.base,
  integrations: [react()],
  output: 'static',
  trailingSlash: 'always',
  devToolbar: {enabled: false},
});
