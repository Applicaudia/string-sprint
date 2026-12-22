import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Grand engine revision (Codex M3-6): content hash of the unversioned
// runtime binaries. Fetched URLs carry ?v=<revision> so a re-vendored engine
// gets fresh runtime-cache entries instead of silently serving a stale blob
// under a stable filename; unchanged engine = unchanged URLs = cache hits.
const grandRevision = (() => {
  const hash = createHash('sha256');
  for (const f of ['lune.bin', 'lune.wasm', 'mechanism.wasm', 'grand-worklet.bundle.js']) {
    try {
      hash.update(readFileSync(resolve(import.meta.dirname, `public/grand/${f}`)));
    } catch {
      hash.update(`missing:${f}`);
    }
  }
  return hash.digest('hex').slice(0, 12);
})();

// `--mode lan` serves HTTPS so LAN devices get a secure context — required
// for AudioWorklet (the Grand spike). Accept the self-signed cert warning.
export default defineConfig(({ mode }) => ({
  define: {
    __GRAND_ASSET_REVISION__: JSON.stringify(grandRevision),
  },
  base: '/fakepiano/',
  plugins: [
    react(),
    mode === 'lan' && basicSsl(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // Grand payload must not precache — fetched on first Grand activation
        // only (epic: docs/archive/plans/plan-for-grand-mode.md, R8). Structural rule: ALL
        // Grand-owned output lives either under grand/ (public runtime assets,
        // copied from public/grand/ verbatim) or in chunks emitted from
        // src/vendor/grand/ (Rollup names dynamic chunks after the module
        // filename, whatever the source directory).
        globIgnores: [
          'grand/**',
          '**/vendor/**',
          '**/voicing-*.js',
          '**/image-*.js',
          '**/scale-*.js',
          '**/sequence-*.js',
          '**/action-*.js',
          '**/worklet-*.js',
        ],
        // Grand assets are runtime-cached, not precached (plan R8/D12):
        // CacheFirst makes Grand work offline after first activation.
        // Hashed vendor chunks are inherently version-safe; the unversioned
        // binaries are upstream-frozen artifacts (validateBranchTable is the
        // drift backstop) and 30-day expiration lets app updates propagate.
        runtimeCaching: [
          {
            urlPattern: /\/grand\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'grand-assets',
              expiration: { maxEntries: 12, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Grand-owned hashed vendor chunks + the hashed model.json asset
            urlPattern: /\/assets\/(voicing|image|scale|sequence|action|model)-[^.]+\.(js|json)$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'grand-vendor',
              expiration: { maxEntries: 24, maxAgeSeconds: 30 * 24 * 60 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Fake Piano Tone Generator',
        short_name: 'FakePiano',
        description: 'Inharmonic piano tone generator for testing strobe tuners (specifically, StroboPro).',
        theme_color: '#1a1a2e',
        background_color: '#1a1a2e',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '.',
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
          {
            src: 'icon.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
          },
          {
            src: 'icon.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
          },
        ],
        categories: ['music', 'utilities'],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, './src'),
    },
  },
  server: {
    port: 3001,
    host: true,
    https: mode === 'lan' ? {} : undefined,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
}));
