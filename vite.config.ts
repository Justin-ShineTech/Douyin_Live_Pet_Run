import { defineConfig } from 'vite';
export default defineConfig({
  publicDir: 'assets/original/runtime',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 1800 }
});
