import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import dts from 'vite-plugin-dts';

export default defineConfig({
  plugins: [
    dts({
      insertTypesEntry: true,
      rollupTypes: true,
      tsconfigPath: './tsconfig.json',
    }),
  ],
  build: {
    lib: {
      entry: resolve(__dirname, 'src/index.ts'),
      name: 'ProjectGraph',
      formats: ['es'],
      fileName: () => 'project-graph.js',
    },
    target: 'es2020',
    sourcemap: true,
    minify: 'esbuild',
    rollupOptions: {
      // Bundle Three.js into the standalone drop-in ESM build so CDN / vanilla HTML
      // embeds work with a single <script type="module"> tag.
      // To externalize Three.js for bundler-only npm usage, add: external: ['three']
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
