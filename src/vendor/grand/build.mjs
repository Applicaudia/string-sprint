// Rebuilds the committed worklet bundle after editing the vendored worklet
// closure. The binaries under public/grand/ are committed upstream artifacts
// (see sha256.txt) — never regenerated here.
//
// Run: node src/vendor/grand/build.mjs
import { build } from 'esbuild';

await build({
  entryPoints: ['src/vendor/grand/src/audio/worklet.mjs'],
  bundle: true,
  format: 'esm',
  outfile: 'public/grand/grand-worklet.bundle.js',
  // AudioWorklet thread: no DOM. esbuild keeps it platform-free already.
  platform: 'browser',
  target: 'es2022',
  minify: false,
  logLevel: 'info',
});
