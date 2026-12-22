// Build-time precache assertion (plan R8; TD-UI-050 exit).
//
// Invariant: every precached assets/*.js chunk must be statically referenced
// by dist/index.html (script / modulepreload). Static app chunks always are;
// DYNAMICALLY-IMPORTED chunks never are — so ANY Grand vendor chunk landing
// in the precache fails here regardless of its filename. This catches the
// failure mode a name-grep cannot: a renamed/new grand chunk that escaped
// the globIgnores patterns would otherwise precache silently and break
// R8 ("clean Synth session downloads zero Grand bytes").
import { readFileSync } from 'node:fs';

const sw = readFileSync('dist/sw.js', 'utf8');
const start = sw.indexOf('precacheAndRoute([');
const end = sw.indexOf('}],{}),', start);
if (start < 0 || end < 0) {
  console.error('FAIL: could not locate the precacheAndRoute manifest in dist/sw.js');
  process.exit(1);
}
const manifest = sw.slice(start, end);
const urls = [...manifest.matchAll(/url:"([^"]+)"/g)].map((m) => m[1]);
// Fail closed: a serialization change that defeats the url regex must not
// silently produce an empty (passing) offender list (Codex re-review LOW 9).
if (urls.length === 0) {
  console.error('FAIL: parsed 0 entries from the precacheAndRoute manifest — extraction regex no longer matches the emitted sw.js');
  process.exit(1);
}

const index = readFileSync('dist/index.html', 'utf8');
// Refs carry the deploy base ("/fakepiano/assets/...") — normalize to the
// manifest's relative "assets/..." form.
const staticRefs = new Set(
  [...index.matchAll(/(?:src|href)="([^"]*assets\/[^"]+)"/g)].map((m) =>
    m[1].slice(m[1].indexOf('assets/')),
  ),
);

// The SW bootstrap itself is precached by design and never in index.html.
const ALLOWED = new Set(['registerSW.js', 'manifest.webmanifest', 'index.html', 'icon.svg']);
const offenders = urls.filter(
  (u) => !ALLOWED.has(u) && !staticRefs.has(u) && !u.endsWith('.css') && !u.endsWith('.html'),
);
if (offenders.length > 0) {
  console.error('FAIL: precached JS chunks not statically referenced in index.html');
  console.error('  (dynamic chunks must never precache — see plan R8):');
  for (const u of offenders) console.error('  ' + u);
  process.exit(1);
}
console.log(`precache check OK: ${urls.length} entries, all statically referenced (0 Grand/dynamic chunks)`);
