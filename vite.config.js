import { defineConfig } from 'vite';

export default defineConfig({
  root: '.',
  server: { port: 4173, strictPort: true },
  build: { outDir: 'dist', emptyOutDir: true, license: { fileName: 'licenses/npm.md' } }
});
