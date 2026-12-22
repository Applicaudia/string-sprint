import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { VitePWA } from 'vite-plugin-pwa';
import { resolve } from 'path';

// `--mode lan` serves HTTPS so LAN devices get a secure context — required
// for AudioWorklet (the Grand spike). Accept the self-signed cert warning.
export default defineConfig(({ mode }) => ({
  base: '/fakepiano/',
  plugins: [
    react(),
    mode === 'lan' && basicSsl(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // Grand payload must not precache — fetched on first Grand activation
        // only (epic: docs/plan-for-grand-mode.md, R8). Structural rule: ALL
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
