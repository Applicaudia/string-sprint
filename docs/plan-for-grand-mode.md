# Epic Plan: Grand Mode — open_grand physical-synthesis alternative engine

Branch: `feat/grand-mode`
Working files: `docs/vibe-model/grand-mode-handoff.md`, `grand-mode-learnings.md`, `grand-mode-m<N>-notes.md`

## Goal

Add a second, opt-in audio engine mode to fakepiano: **Grand mode**, driven by the
MIT-licensed open_grand physical synthesis core (`lune.wasm` + `lune.bin` + fitted
JSON parameters, source `core.c`). Existing oscillator-additive engine stays the
default (**Synth mode**) and keeps exclusive ownership of the features that need
arbitrary exact frequencies.

Product logic: fakepiano exists to simulate piano tuning realistically (tuning
game, B-curve exploration, tuner test recordings). A fitted real-concert-grand
modal engine is a large realism upgrade for playing and the tuning game; the
synthetic additive engine remains the analytically clean instrument for sweeps
and precise frequency control.

## Source & licensing premises (verified)

- Repo clone: `/tmp/open_grand` (github.com/o-zhu/open_grand, MIT). Shallow
  clone — reference only, never a build input path.
- Synthesis C source: `src/audio/core.c` (freestanding C23, SIMD; builds with
  `clang --target=wasm32 -nostdlib -msimd128`, see `tools/dsp.sh`).
- Host-parameterized API: `init(rate)` (core.c:437), `config(i,…,hertz,…)`
  (core.c:521), `mode(i,j,k,freq,…)` (core.c:709) — per-note and per-partial
  frequencies are fed from the host, so **cents offsets are achievable by
  transforming parameters at load time**.
- Runtime pair loaded by `player.mjs:26-27`: `lune.wasm` (107KB) + `lune.bin`
  (3MB opaque fitted blob). JSON params statically imported in
  `voicing.mjs:1-15` and `engine.mjs:3` (upper, shank, participation, duplex,
  phase, directivity, residues, model) ≈ 700KB.
- Dry-mode payload ≈ 4MB, lazy-loadable. Room matrix `concert.f32` (600KB,
  Detmold CC BY) is hall-only — **excluded** from this epic.
- **License split:** code MIT; fitted parameters are CC BY 4.0 derivatives of
  the bitKlavier Grand recordings — their `NOTICE.txt` attribution + change
  notice must ship alongside the data in this repo (Milestone 3).
- Trust caveat: `lune.bin` is an opaque binary of fitted parameters, not
  regenerable from the open_grand repo alone; treat as vendored data asset.
  All claims about sound quality are unverified until the spike measures them.

## Milestone progression (active checklist)

Coarse until each milestone starts; expand a milestone's section only when it
begins. Working files carry the detail.

- [ ] **M0 — Spike (this branch, dev-only)** — open_grand audio subset running
      in the fakepiano dev server behind a dev-only flag. No production
      integration. See checklist below.
- [ ] **M1 — Engine abstraction + production Grand mode** — `IAudioEngine`
      seam; Synth vs Grand selected by user setting. **Loading boundary
      (resolves Codex blocker #1):** engine adapter module loads statically
      (no dynamic `.ts/.tsx` import in production per repo rule); ALL large
      Grand assets (wasm, bin, JSON params) are runtime `fetch()`es on first
      activation, never statically bundled into the initial chunk — a
      production-build network check must prove a clean Synth session
      downloads zero Grand payload bytes (evidence in M1 notes). Lifecycle
      acceptance criteria: mode switch defines behavior for held notes,
      active tuning game, suspended audio, load failure (graceful fallback to
      Synth + retry for transient errors), and rapid repeated switches
      (stale-load cancellation). Capability gate is broader than SIMD:
      AudioWorklet + wasm instantiation + fetch success, gated in that order,
      unsupported → Grand mode hidden with Synth fully usable. User-visible
      attribution ships in this milestone.
- [ ] **M2 — Cents-offset + tuning-game compatibility in Grand mode** —
      per-mode frequency transform (cents ratio applied to `mode()`/`config()`
      params), cents jog wheel drives Grand mode; tuning-sim scoring unchanged.
- [ ] **M3 — Feature gating + PWA/offline + polish** — sweeps restricted to
      Synth mode; B-curve editor + profile picker hidden in Grand mode
      (decide + record: what happens to existing profile/B settings and
      infinite sustain on mode switch); velocity/touch mapping defined here
      with acceptance criteria or explicitly deferred. **PWA behavior
      (premise: `vite.config.ts:13` precache glob excludes
      `.wasm/.bin/.json`):** decide + record whether Grand must work offline
      after first activation; if yes, add runtime caching for Grand assets
      (versioned, update-safe) and test fresh install / first opt-in /
      offline reload / app update; if no, document Grand as online-only.
      Attribution verified shipped (moved to S1/M1; this milestone re-checks).
- [ ] **M4 — Verification + wrap** — Vitest unit coverage of parameter
      transform + engine seam; Playwright e2e (mode toggle, game round in both
      modes); CPU/polyphony measurement on desktop + one mobile browser; docs
      updated; plan sweep + archive.

## M0 spike checklist (expand now — spike starts immediately)

Goal: **hear it and measure it** before committing to integration. Throwaway
quality bar acceptable; production patterns not required. Everything lands on
`feat/grand-mode` in a `spike/` area clearly marked disposable (deleted in M1
or promoted consciously).

- [x] S1. Vendor spike assets: copy from `/tmp/open_grand` into
      `spike/grand/`: `lune.wasm`, `lune.bin`, JSON params
      (model, residues, upper, shank, participation, duplex, phase,
      directivity), `core.c` (reference only), `worklet.mjs`, `engine.mjs`,
      `voicing.mjs`, `lune.mjs`, `player.mjs` (reference). Record SHA256 of
      each vendored binary in M0 notes. **License compliance happens here,
      before anything is committed or shared:** verify provenance/license of
      EVERY copied file against the pinned upstream revision (do not assume
      uniform terms), add MIT copyright/permission notice for copied code +
      wasm, and add the upstream NOTICE attribution + change-notice text for
      the fitted data in `spike/grand/NOTICE.md`. Keep notices with every
      later distribution; M1 must not ship Grand mode without the user-visible
      attribution landing in the same milestone.
- [x] S2. Port glue to Vite **7** build (repo actually uses `vite ^7.1.5` —
      earlier Vite 6 references in docs are stale): replace
      `with {type:'json'}` import attributes with plain JSON imports;
      **verify emitted output + network timing, not just successful parse** —
      statically imported JSON must NOT land in the initial JS bundle. Get
      worklet registered; bundle worklet as separate entry or inline blob —
      record chosen approach + why in M0 notes.
- [x] S3. Spike UI: dev-only toggle (hidden dev panel button or query param)
      that fetches wasm+bin+JSON on activation, initializes engine at
      AudioContext rate, plays a note on existing keyboard click. **Verify the
      production delivery path, not just dev server:** `vite build` + `vite
      preview` under the deployed base path; confirm worklet URL, MIME type,
      CSP, and that a clean Synth session downloads zero Grand payload bytes.
- [x] S4. Verify in browser (desktop): note plays and decays plausibly;
      polyphony sanity (hold 4+ keys); sustain/pedal behavior acceptable or
      noted.
- [ ] S5. Measure + record in M0 notes  (timing+payload+RMS done; CPU instrument + 48k + mobile open) (device, browser, sample rate,
      procedure, result): main-thread CPU during single note and chord,
      AudioWorklet headroom, time-to-first-sound after toggle (payload
      decode), payload total bytes over network, decoded memory cost. **GO/NO-GO
      thresholds (set now, before measuring):** time-to-first-sound < 2.5s on
      desktop; no audible dropouts in a 4-note chord sustained 10s on desktop;
      CPU < 25% of one core during the chord; a representative mobile browser
      (iOS Safari or Android Chrome) plays the 4-note chord without dropouts.
      Any threshold failed → NO-GO or documented fallback (e.g. desktop-only
      mode), decision recorded.
- [x] S6. Cents-offset probe (throwaway): apply cents ratios to the params
      fed into `mode()`/`config()`; measure **several registers** (low/mid/high
      note), **positive and negative** offsets (e.g. ±25¢), confirm pitch in a
      tuner by expected cents, AND **live retune during a sustained note**
      (does a param update affect an already-sounding note, or only new
      strikes?). Real-time retuning of sounding notes is a GO criterion for
      M2; if only new strikes pick up new params, record as constraint and
      let M2 design around it (re-strike or mute/restrike on jog).
- [ ] S7. Spike review gate: fresh review subagent reads spike diff + M0
      notes, verdict recorded. Then decide: GO / NO-GO for M1 against S5
      thresholds, decision + evidence recorded in plan and handoff.

## Requirements (coarse; expanded per-milestone in Phase 2)

- R1. Default experience unchanged: Synth mode is default; Grand mode is
  explicit opt-in. (Impl ❌)
- R2. Grand mode plays notes through open_grand physical engine with realistic
  decay/unison behavior. (Impl ❌)
- R3. Tuning game fully playable in Grand mode, cents jog shifting engine
  pitch. (Impl ❌)
- R4. Tuner test sweeps remain Synth-only, analytically clean. (Impl ❌)
- R5. B-curve editor and piano-profile picker are Synth-mode features; hidden
  or clearly disabled in Grand mode. (Impl ❌)
- R6. CC BY attribution notice ships with the fitted data, visible in an
  appropriate place (About/help). (Impl ❌)
- R7. Browsers without wasm SIMD do not see a broken Grand mode (capability
  gate). (Impl ❌)
- R8. Grand payload is lazy-loaded only when Grand mode is first enabled.
  (Impl ❌)

## Guardrails

- Never touch StroboPro parent-repo tuning B-curve tables
  (`src/sharedSrc/.../acoustic.ts`, fakepiano `src/bCoefficients/`) with
  open_grand fitted data — synthesis data only, never a tuning-stretch source.
- WASM builds for this repo may use the parent project's pinned emscripten
  docker (`../../scripts/docker_build.sh` + `emscripten_build.sh`), but any
  resulting wasm must be verified to instantiate through the web app path
  before commit. Spike ships the committed MIT `lune.wasm` unmodified.
- Spike code is disposable: no production abstractions in M0; the engine seam
  design happens in M1 informed by spike evidence.
- No lazy `.ts/.tsx` module loading in production code per repo rules — the
  Grand payload is data/wasm assets, and the M1 seam must load engine modules
  statically (the wasm/bin fetch is runtime data, not module deferral).
- open_grand is reference material only; vendored files copied into this repo,
  never imported across repos.
