import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 5317, strictPort: true },
  build: { chunkSizeWarningLimit: 2500, assetsInlineLimit: 8192 },
});
