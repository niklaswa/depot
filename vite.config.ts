import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Stamps the service worker with the build time, so every deploy replaces the stored app shell. */
const stampServiceWorker = (): Plugin => ({
  name: 'stamp-service-worker',
  apply: 'build',
  closeBundle() {
    const file = 'dist/sw.js';
    writeFileSync(file, readFileSync(file, 'utf8').replace('__BUILD__', String(Date.now())));
  },
});

export default defineConfig({
  plugins: [react(), stampServiceWorker()],
  build: { outDir: 'dist', chunkSizeWarningLimit: 1500 },
  server: { proxy: { '/api': 'http://localhost:8787' } },
});
