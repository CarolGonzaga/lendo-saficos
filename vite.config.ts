import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { editorialFontStylesheet } from './src/features/blog/editorial-fonts.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'editorial-fonts',
      transformIndexHtml: () => [{
        tag: 'link',
        attrs: { rel: 'stylesheet', href: editorialFontStylesheet },
        injectTo: 'head',
      }],
    },
  ],
  build: {
    assetsDir: 'site-assets',
  },
});
