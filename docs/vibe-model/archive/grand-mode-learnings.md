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

## M3 learnings (consolidated 2026-12-22, milestone closed via PR #12)

- **Framing checks must classify bytes, not range-check them**: the first
  MIDI guard `status > 127` rejected every real message (status bytes carry
  the high bit by definition — 0x90=144). Byte-class checks: status ≥ 0x80,
  data bytes < 0x80. Handlers that take RAW byte arrays put framing under
  test; wrappers that pre-parse hide exactly this class of bug.
- **Programmatic playback must never acquire physical-held ownership**: any
  `playNote` under an ∞ Sustain regime becomes un-killable if it sets
  "held". M3's fix is the `{ physical }` opt-in — jog wheels, basslines,
  game targets stay programmatic; pointer/keyboard/MIDI are physical.
  Default = programmatic so future callers fail safe.
- **Shared-input resources need last-owner semantics**: two controllers can
  hold the same note/pedal; release only when the LAST owner lets go, and
  write shared flags only on aggregate TRANSITIONS (duplicate writes re-
  trigger state).
- **Sweep-take isolation = skip store writes, keep bookkeeping** — then
  reconcile at take end (store subscription on the phase transition).
  Skipping bookkeeping too latches stale ownership; skipping reconciliation
  loses events that never repeat (a steady pedal sends nothing).
- **Multi-touch + keyboard both need per-source release tracking**: a
  single `pressedMidiRef` lets one finger's pointerup cut another's note;
  per-pointer Map + keyboardHeldRef released on blur covers cancelled and
  lost-release paths. jsdom has no `PointerEvent` — branch on `e.type`,
  never `instanceof`.
- **Inverted build assertions beat name-greps** (TD-UI-050 exit): asserting
  "every precached chunk is statically referenced in index.html" catches
  renamed/escaped dynamic chunks regardless of filename — but must fail
  closed when the manifest parses to zero entries.
- **Gate-review hygiene that paid off twice**: run reviewers on the SETTLED
  tree (two reviews caught the other's in-flight edits), re-run gates after
  any concurrent fix round, and verify reviewer claims against code — one
  delta-review risk was moot (sweep start runs stopAll; no residue).

## M4 learnings (measurement + gate lift, 2026-12-22)

- **Playwright's `chromium` is the 32kHz HEADLESS SHELL even with
  `headless: false`** — audio measurements need `channel: 'chrome'` (real
  Chrome, real device rate). A system output device can itself sit at 32k
  (observed mid-run) — "48k check" really means "engine runs clean at the
  device's rate", and the engine is rate-generic (verified 32k AND 48k).
- **A pre-gesture `initSynth()` caches a promise that NEVER settles**:
  Chrome doesn't settle an `AudioContext.resume()` made without user
  activation, and the module-level promise cache then poisons every later
  call — even after the context reaches `running` via another path. Test/
  measurement harnesses on gesture-gated pages: either guarantee activation
  BEFORE the first init call (CDP `Input.dispatchTouchEvent` counts as user
  activation; adb shell taps do NOT reliably), or call `engine.init()` +
  `store.initAudio()` directly.
- **CDP `Runtime.evaluate` with `awaitPromise` HANGS if the awaited
  promise raced away a never-settling `.then` chain** — structure
  harnesses as one promise with an explicit `finish()` resolve + a
  watchdog `setTimeout`, never `Promise.race([work.then(...), guard])`.
- **bun `console.log` is block-buffered** — long-running scripts must log
  progress to stderr or their stdout dies with a timeout kill.
- **Android Chrome exposes only page-level CDP sockets**
  (`/devtools/page/<id>`), not the browser-level one — Playwright
  `connectOverCDP` fails; drive raw page sockets instead. `adb reverse`
  + http://localhost gives a secure context on-device (AudioWorklet
  without certs).
- **Piano tones decay under the pedal** — a chord-dropout harness must
  re-strike periodically and flag only dips below ~1% of the RUNNING peak,
  or the natural decay tail reads as 130+ "dropouts".
- **Gate-lift contract (D16 final)**: probe-fail (SIMD/AudioWorklet/
  secure-context) hides the Grand option; payload load-FAIL keeps it
  (M1 retry contract — transient fetch errors never hide a feature).
