import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const proxy = { '/api': process.env.API_URL ?? 'http://localhost:3000' };

/** Adds Mock Service Worker's script to the demo build. No other build contains it. */
const mockServiceWorker: Plugin = {
  name: 'mock-service-worker',
  generateBundle() {
    const path = createRequire(import.meta.url).resolve('msw/mockServiceWorker.js');
    this.emitFile({ type: 'asset', fileName: 'mockServiceWorker.js', source: readFileSync(path) });
  },
};

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'demo' && mockServiceWorker],
  // The demo is served from a sub-path on GitHub Pages; relative URLs work wherever it is hosted.
  base: mode === 'demo' ? './' : '/',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  resolve: {
    // The shared CSV parser uses Node's Buffer; csv-parse ships a browser build that bundles it.
    alias: [{ find: /^csv-parse\/sync$/, replacement: 'csv-parse/browser/esm/sync' }],
  },
  // The API runs on its own port; the browser sees one origin. The e2e tests set API_URL.
  server: { port: 5173, proxy },
  preview: { proxy },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
}));
