import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://allin2088.com',
  output: 'static',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
});
