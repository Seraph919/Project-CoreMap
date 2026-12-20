import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist-demo',
    rollupOptions: { input: resolve(__dirname, 'demo/index.html') },
  },
});
