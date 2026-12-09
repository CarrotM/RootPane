import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  define: {
    // prettier/standalone and its plugins probe `process.env` — polyfill for the browser bundle
    'process.env.NODE_ENV': JSON.stringify('production'),
    'process.env.PRETTIER_DEBUG': 'false',
    global: 'globalThis'
  },
  server: { port: 5183, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 4000
  }
});
