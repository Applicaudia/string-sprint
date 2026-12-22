# Grand-mode epic — learnings ledger

- open_grand engine is host-parameterized: per-note/per-partial frequencies are
  pushed from JS via `config()`/`mode()` exports of core.c — cents offsets do
  NOT need engine changes, only parameter transformation. (core.c:437/521/709)
- License is split: code MIT; fitted params CC BY 4.0 (bitKlavier derivative).
  NOTICE attribution must ship WITH the data files. Room matrix (concert.f32,
  Detmold) excluded from epic — hall only.
- lune.bin (3MB) is opaque fitted data, not regenerable from the open_grand
  repo. Treat as vendored asset; record SHA256 when vendoring.
- open_grand glue uses ESM import attributes (`with {type:'json'}`); repo
  actually uses **Vite ^7.1.5** (CLAUDE.md said Vite 6 — stale). Plain JSON
  imports must be checked for bundle inlining; verify network timing, not
  just parse success.
- PWA precache glob (`vite.config.ts:13`) = `**/*.{js,css,html,ico,png,svg}`
  — excludes `.wasm/.bin/.json`. Grand assets are neither precached nor
  offline-available by default; a separate Grand JS chunk WOULD be precached.
  Offline decision deferred to M3.
- Apple clang may lack wasm32 backend; if core.c rebuild needed later, use the
  parent repo's pinned emscripten docker, then verify instantiation in app.

## Spike discoveries (M0, 2026-12-22)

- **lune.bin IS the Model struct**: byte image of piano.c `Model`
  (Course curve[88] @512B, Strike branch[5][88] @20B, Mode modes[125664]
  @24B = 3,069,792B exact). Cents retune = JS float patch (freqs) before
  `init(rate)` — VERIFIED +25.2¢ vs +25 target. No wasm rebuild needed.
- `init()` re-derives poles AND calls `reset()` (clears voices) → live
  mid-sustain retune needs re-strike or M2 design around it.
- Real fit is a stretched piano: curve[48].freq = 442.687 Hz (not 440).
  Tuning-game scoring reference must be decided consciously (M2).
- Two wasm binaries, both from core.c builds: mechanism.wasm
  (-DMECHANISM_ONLY) + lune.wasm (lune/piano.c -DROOM, embeds Detmold room
  bytes even for dry mode → CC BY scope correction at M1).
- Lune HIT event value = HAMMER SPEED (calibrated via blows table), not
  MIDI velocity — velocity(speed, blows) conversion sits in Lune.event.
- worklet render() output = static float[2*128], interleaved stereo, n≤128
  per call.
- Verification pattern that worked: instantiate lune.wasm in plain Node
  ({env:Math}) for offline DSP probes — no browser needed.
- Headless Chromium picks 32kHz sample rate; engine runs fine but 48k check
  still open.
- **Dry-mode correction:** spike default settings (hall:2, mix:0.38) ENGAGE
  the Detmold room convolution baked into lune.wasm. True dry needs a
  `-DROOM`-less rebuild or explicit room-off settings — M1 decision.
- **Documented lazy-loading exception:** the vendored open_grand fit
  machinery (.mjs + ~430KB fitted JSON) loads via dynamic import on first
  Grand activation. The repo rule bans lazy .ts/.tsx in production; this is
  vendored payload code behind the same user-initiated activation boundary
  as the wasm/bin fetches. M1's real engine seam should keep or formally
  re-decide this boundary.
- **Spike safety invariant:** Grand node output always passes through a
  gain-0 gate; audible output requires explicit unmuteForEarCheck(). Never
  wire the spike node directly to the destination (caused a real speaker-
  feedback incident on 2026-12-22 when per-test disconnects didn't survive
  page reloads).

## Codex plan review (2026-12-22, gpt-6.1-terra) — findings incorporated

Blocker fixed: M1 loading boundary made explicit (static adapter module,
runtime-fetch assets, production network check). Majors fixed: attribution
moved to S1; Vite version corrected; PWA offline decision added to M3; cents
probe extended to live retune (GO criterion); S5 thresholds made measurable;
M1 lifecycle + capability-gate criteria added. Minor: mode-switch settings
semantics (profiles, sustain, active game) assigned to M3 decision; velocity
mapping acceptance deferred/decided in M3.
