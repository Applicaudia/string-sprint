// SPIKE build script (disposable — M1 replaces with a real build story).
// Bundles the vendored open_grand AudioWorklet + its dependency closure into
// one self-contained module file. The worklet closure contains no JSON
// (the string fit runs on the main thread); the large runtime assets
// (lune.wasm, lune.bin, mechanism.wasm) are NOT in the bundle — the main
// thread fetches them. Outputs land in public/spike/ (gitignored).
//
// Run: npm run spike:grand:build
import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('public/spike', { recursive: true });

await build({
  entryPoints: ['spike/grand/src/audio/worklet.mjs'],
  bundle: true,
  format: 'esm',
  outfile: 'public/spike/grand-worklet.bundle.js',
  // AudioWorklet thread: no DOM. esbuild keeps it platform-free already.
  platform: 'browser',
  target: 'es2022',
  minify: false,
  logLevel: 'info',
});

for (const f of ['mechanism.wasm', 'lune.wasm', 'lune.bin']) {
  copyFileSync(`spike/grand/${f}`, `public/spike/${f}`);
}
console.log('spike assets copied to public/spike/');
