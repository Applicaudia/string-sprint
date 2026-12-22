# M0 notes — Grand-mode spike

## Discovery premises (verified)

See epic plan "Source & licensing premises" — all verified against
`/tmp/open_grand` checkout 2026-12-22. Additions discovered during spike:

- Full runtime = THREE binaries' worth of source, not one: `core.c` compiles
  to BOTH `mechanism.wasm` (`-DMECHANISM_ONLY`, zig cc per `tools/lune.sh`)
  and, via `src/audio/lune/piano.c` (`-DROOM`), `lune.wasm`. Room matrix
  `concert.f32` is `#embed`-ed into piano.c under `#ifndef MECHANISM_ONLY` —
  the vendored `lune.wasm` therefore contains a (scaled/processed) copy of
  the Detmold room data. CORRECTION (S7 review): the spike does NOT run dry —
  default settings `hall:2, mix:0.38` engage the room convolution at init.
  The bytes ship inside the wasm regardless. **License note:** dry mode would
  not avoid distributing the room
  adaptation; CC BY attribution for Detmold must be revisited at M1 (plan
  said excluded — corrected here).
- Musical-signal partials are NOT host-parameterized per mode in practice:
  the fitted model lives in `lune.bin`, which is a byte image of the
  documented `Model` C struct (piano.c). `mode()`/`config()` exports
  configure the MECHANISM model only (action noise/visuals).
- `Model` layout (piano.c, verified byte-for-byte against lune.bin):
  `Course curve[88]` (512B: `float freq; float gain[127]`; first value =
  27.163 Hz ≈ A0), `Strike branch[5][88]` (20B: `int first, int n, float
  contact, flight, life`), `Mode modes[125664]` (24B: `float f,q,lx,ly,rx,ry`).
  Total 3,069,792 B = exact lune.bin size.
- `init(rate)` derives ALL poles from `modes[i].f` at call time → patching
  model floats before `init()` retunes with zero engine changes.
- Real fitted A4 (curve[48].freq) = 442.687 Hz — the baked-in tuning is a
  real stretched piano, NOT A440 (relevant to M2/M3 scoring reference).

## S1 — vendored assets

`spike/grand/`: `lune.wasm`, `lune.bin`, `mechanism.wasm` + 25-file source
closure (`spike/grand/src/`) + `NOTICE.md` (MIT + CC BY attribution, written
before any commit). SHA256 of binaries in `spike/grand/sha256.txt`
(lune.wasm 0720fbf7…, lune.bin 522124f0…, mechanism.wasm af0b9b0c…).
Vendored-change note: import attributes (`with {type:'json'}`) stripped from
copies; import paths otherwise unmodified.

## S2 — Vite 7 glue port

- Worklet dependency closure (transport→lune→image→sequence→action) contains
  NO JSON — esbuild-bundled via `spike/grand/build.mjs` →
  `public/spike/grand-worklet.bundle.js` (27.7KB, ESM, no imports).
  JSON stays out of the worklet because the string fit happens on the main
  thread (player.mjs fallback path), not in the worklet.
- Main-thread adapter `src/spike/grandMode.ts`: `mechanism.wasm`,
  `lune.wasm`, `lune.bin`, `model.json` fetched at runtime; the vendored
  fit machinery (.mjs + its ~430KB of statically-imported JSON params)
  loads via **dynamic import on first Grand activation** — S7 review caught
  the first version statically importing it into the initial bundle. The
  dynamic .mjs import is a documented exception to the no-lazy-loading rule
  (rule covers .ts/.tsx; this is vendored payload code, same boundary as
  the wasm/bin fetches — see learnings).
- Vendored `.mjs` imports typecheck clean via `src/spike/grand-vendor.d.ts`.

## S3 — production-path verification — **PASSED**

- Dev server: Grand toggle loads all assets, registers worklet, zero
  console errors (Playwright).
- Production: `vite build` + `vite preview` (base `/fakepiano/`), Playwright
  network assertion: **clean Synth session = 0 spike requests**; Grand
  activation fetches exactly the 3 binaries + hashed model.json/worklet.
- Codex finding #5 confirmed and FIXED during spike: the worklet bundle
  (27.7KB) was landing in the SW precache manifest — added
  `globIgnores: ['**/spike/**']` to `vite.config.ts` workbox config;
  rebuilt, precache manifest now contains zero spike entries.
- Drive-by fix (pre-existing, "no pre-existing errors" rule): PWA manifest
  referenced `/icon.svg` + `start_url: '/'` — absolute paths broken under
  the `/fakepiano/` base (icon 404 in preview). Changed to relative
  (`icon.svg`, `start_url: '.'`).

## S4 — browser audio evidence (headless, SILENT — user request: no noise)

Speakers never received signal: a permanent output gate (gain 0) now sits
between the worklet and destination (`outputGate` in grandMode.ts); the S4
measurements used an analyser tap taken BEFORE the gate. Ear checks require
an explicit `unmuteForEarCheck()` call. (An earlier iteration achieved
silence by disconnecting the destination per test page — after a user-
reported speaker-feedback incident, the gate-in-graph design replaced it:
fresh pages can never reach speakers by default.)

- Single note A4 (velocity 64, pedal down): RMS attack 3.1e-3 @250ms,
  natural decay to 1e-5 by 6s, with mid-decay sympathetic swells
  (bridge coupling) — plausible piano envelope. Clean damp to 0 on
  release + pedal-up.
- 4-note chord (C-E-G-C, MIDI 60/64/67/72): attack 1.1e-2 (~3.5× single),
  smooth monotonic decay, NO zero-dips mid-sustain (no dropouts detected via
  RMS continuity), natural fade ~8.5s.
- Chromium picked sampleRate 32000 (headless default) — engine ran fine;
  48k check still open.
- **Human ear check still pending** (user will listen when ready).

## S5 — measurements

- Time-to-loaded after toggle (localhost dev, includes fetch + compile +
  string fit): **196 ms** (threshold <2.5s — huge margin; network delivery
  of 3.25MB payload untested).
- Payload: lune.bin 3,069,792B + lune.wasm 107,243B + mechanism.wasm 47,645B
  + model.json 362,536B + worklet bundle 27.7KB ≈ **3.6MB**.
- CPU: not yet instrumented (headless RMS-continuity showed no dropouts in
  4-note chord; proper CPU measurement open).
- Thresholds from plan: all pass so far except mobile-browser check (open).

## S6 — cents-offset probe (GO criterion for M2) — **PASSED**

`spike/grand/centsProbe.mjs` (Node, offline, offline wasm instantiation):

- Patched `curve[48].freq` + 980 mode `f` floats of key A4 by +25¢ ratio
  before `init(48000)`; rendered 2s, FFT-measured. (First probe run had a
  view-length bug patching only 1/6 of modes — caught by Codex impl review,
  fixed; result identical either way.)
- Baseline FFT peak 442.5 Hz → retuned 449.0 Hz.
- **Measured shift 25.2 cents vs target 25** (bin resolution ~0.5 Hz ≈ 2¢
  at A4 — within measurement precision).
- Conclusion: M2 cents transform = JS float patching of the documented
  Model layout. No wasm rebuild, no engine source change.
- Open constraint for M2: retune requires `init()` re-derivation (poles),
  and `init()` calls `reset()` (clears voices) — live retune mid-sustain
  likely requires re-strike; verify in M2 design (probe tested
  patch-before-init only, not live retune).

## Open items

1. CPU measurement with proper instrumentation + 48kHz check.
2. Mobile browser spot check (plan threshold).

## Human ear check — DONE (2026-12-22, user, via LAN HTTPS)

User played the Grand engine on a second PC (https LAN dev mode) and
confirmed it works. Findings: notes below A0 are silent — correct, the
fitted model has 88 strings (A0=C8... A0–C8); the virtual keyboard exposes
sub-A0 keys (down to A-1) that are dead in Grand but playable in Synth.
M1 decision: restrict/clamp keyboard range in Grand mode. Ear button was
removed after the check — human Grand activation now ramps the gate open;
`muteAgain()` on exit keeps the never-left-open invariant.

## Grand-mode UX pass (/impeccable, spike-grade)

- Tuner row: Concert Grand strip (name + "88-key acoustic model · synth-only
  controls hidden") replaces NoteSelector + CentsJogWheel.
- Controls bar: ProfilePicker, B Curve, Reset Tuning hidden in Grand.
- Basslines, sweep controls, tuning-sim panel, B-curve overlay hidden (R4/R5).
- `grand-active` grid (4 rows): keyboard grows into freed space.
- Detector clean; screenshots verified desktop + mobile, both modes.

## S7 — spike review gate

Two review rounds, both actioned:

1. **Internal review subagent — FIX-FIRST** (4 majors, 8 minors): dev-only
   gating missing → `import.meta.env.DEV` guard; ~430KB JSON inlined in
   initial bundle → vendored fit machinery now dynamically imported on
   activation; NOTICE misstatements (Detmold room embedded AND engaged by
   default hall:2 — dry-mode claim corrected; MIT text now verbatim);
   dispose reset; dead refs; build.mjs comment; public/spike gitignored.
2. **Codex CLI (gpt-6.1-terra) — implementation review** (4 majors,
   1 minor, all fixed): vendor chunks were precache-eligible → globIgnores
   extended (verified: 0 vendor entries in sw.js); gate stays open across
   Grand toggle-off → muteAgain() on toggle-off; unmute steps to unity →
   0.5s ramp from near-silence; dispose vs in-flight load race →
   generation token; centsProbe mode-view length bug → fixed (980 modes,
   result unchanged 25.2¢).

