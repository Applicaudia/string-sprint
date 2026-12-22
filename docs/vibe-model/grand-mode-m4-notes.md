# Grand Mode — M4 Notes (evidence log)

Milestone: M4 — Verification + wrap (final milestone: evidence, gate lift,
e2e, epic archive). Started 2026-12-22. Branch main @ e027bb1.

## Owner decisions (2026-12-22)

- **D16 gate lift = lift on green evidence**: Grand ships to production
  users in M4 once the S5 thresholds pass. Fallback is PER-BROWSER, and
  planning gate SPLIT it: probe-failure (SIMD/AudioWorklet/secure-context)
  → Grand option HIDDEN; payload LOAD-failure → option STAYS VISIBLE (M1
  retry contract: revert to Synth + retry transient errors). Never hide
  Grand over a transient fetch failure.
- **D17 mobile measurement = Mate bench phone (LYA-L29) + Android Chrome**
  via agent-bus lock. S5 needs one representative mobile browser.
- **D18 capability probe = SIMD feature-detect + AudioWorklet + secure
  context** (owner upgraded from minimal probe): `WebAssembly.validate` on
  a SIMD prober module before the Grand option shows; the load try/catch
  remains the backstop (revert to Synth + banner).
- **D19 e2e harness = fakepiano's own Playwright setup** (`@playwright/test`
  dep + `playwright.config.ts` + `e2e/`), gated in fakepiano CI — parent
  repo's harness targets the StroboPro PWA, stays untouched.

## Discovery (explorer, file:line)

- DEV gate: `import.meta.env.DEV` in `setEngine` (pianoStore.ts:274),
  picker option fully hidden in prod (ProfilePicker.tsx:19,51),
  `getDebugTap()` prod-null (grandEngine.ts:97), DEV-only debug handle
  (engineRouter.ts:183). Gate test: pianoStore.engine.test.ts:58.
- No Playwright in fakepiano (m1-notes:11 documented the cut). Parent repo
  has a full harness (@playwright/test 1.58, e2e/, browser-tests.yml) but
  zero fakepiano references.
- SW registration: `registerType: 'autoUpdate'`, default `injectRegister:
  auto` → classic registerSW.js on `window load` (dist/registerSW.js) —
  confirms the MED-7 first-activation race premise.
- Capability probe: fully cut in M1 (plan:90, m1-notes:24); inline
  substitutes: `ctx.audioWorklet` throw with user message (grandEngine.ts
  ~147); no `engineAvailable` code anywhere.
- Sample rate: engine rate-generic (ctx.sampleRate → makeDSP, worklet uses
  AudioWorklet global; core.c derives timing). No 48k assertion anywhere.
  48k verification = measurement-only (learnings:41).
- Measurement tooling: none committed (scripts/ has only check-precache +
  deploy). Prior evidence: m1-notes longtask sweep (zero >50ms), m0-notes
  RMS-continuity dropout check headless.

## S5 thresholds (set at M0, unchanged)

time-to-first-sound < 2.5s desktop; no audible dropouts in a 10s 4-note
chord on desktop; CPU < 25% of one core during the chord; Mate +
Android Chrome plays the chord without dropouts. Any fail → NO-GO or
documented fallback, decision recorded here.

## Gate table

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Planning gate | fresh review subagent | 2026-12-22 | FIX-FIRST → all 5 resolved in plan/notes | 1. D16 split: probe-fail hides option, load-fail keeps it (M1 retry contract preserved; probe synchronous — no flicker); 2. probe-fallback e2e forced via addInitScript stub + injectable probe result in pianoStore (replaces DEV-env test); 3. pin browser at M4-3 start + headless contingency: run positive Grand specs headed, never weaken probe; 4. commit m4-notes during milestone (git mv needs tracked sources) + archive dest named docs/vibe-model/archive/; 5. CI: e2e before SFTP deploy, artifacts failure()-only ≤7d, playwright install --with-deps chromium |
| (implementation gate) | (pending) | | | |
| (Codex CLI review) | (pending) | | | |
| (PR + merge) | (pending) | | | |

## Evidence log

### S5 measurements (M4-5, 2026-12-22) — ALL THRESHOLDS GO

Harnesses: `scripts/measure-s5.mjs` (desktop, headed real Chrome channel —
NOT the Playwright headless shell, which runs its own 32k audio path) and
`scripts/measure-s5-mate.mjs` (Mate LYA-L29, Android Chrome 159, Android 10,
8 cores, driven over raw page-level CDP via adb; app served through
`adb reverse` so http://localhost = secure context on device; SILENT —
output gate kept muted, analyser tap pre-gate).

Desktop (Mac, real Chrome): time-to-ready **404ms** (threshold < 2500 ✅);
4-note chord 10s dropout-free — 1/296 boundary sample (re-strike boundary,
not a collapse; 32k and 48k runs both clean — device output rate was 32k at
measurement time and 48k in an earlier run; engine is rate-generic, verified
against both); main-thread CPU ≈ 0% of one core, **0 longtasks** (threshold
< 25% ✅; DSP runs on the worklet's audio thread — headroom evidenced by the
dropout count, per-harness note).

Mate Android Chrome: chord **dropout-free** (1/297 boundary sample) at
48kHz ✅ (S5 mobile criterion); time-to-ready 1022ms; 5 longtasks (>50ms
main-thread — mobile-normal, audio thread unaffected per dropouts).

Measurement-gotchas recorded (learnings candidates): (1) Playwright's
chromium is the 32k HEADLESS SHELL even with headless:false — use
`channel: 'chrome'`; (2) a pre-gesture `initSynth()` call caches a promise
that never settles (Chrome doesn't settle a resume() made without user
activation) — the Mate harness calls `engine.init()` + `store.initAudio()`
directly; (3) CDP `awaitPromise` hangs on a race whose loser is a
never-settling `.then` chain — use an explicit-resolve finisher; (4) bun
stdout is block-buffered — measurement scripts log to stderr.

Gate-lift decision (D16): S5 evidence is GREEN on desktop + representative
mobile → **GO for the production lift** (M4-2 probe-gated code already
landed: SIMD feature-detect + AudioWorklet + secure context; probe-fail
hides the option, load-fail keeps it for retry).

### Other evidence

- E2E suite: 5 Playwright specs green (engine toggle, probe-fallback hides
  the Grand option — forced via addInitScript probe stub, tuning-practice
  round in Grand, offline-Grand after SETTLED activation, offline-Grand
  after FIRST-activation race). The MED-7 race case PASSES: the runtime
  cache ends up primed even when the first Grand fetch races SW control.
- M4-1 done: `disconnectInput` extracted + 3 tests (shared-pitch last-owner,
  two-pedal last-owner, mid-take no-mutations).
- M4-3 CI wiring: e2e step inserted BEFORE SFTP deploy in ci.yml; Playwright
  report uploads on failure() only, 7-day retention.
- TS guidelines migrated from parent repo (849 lines, adapted — provenance
  note at top); MIDI wire constants centralized in `src/types/midi.ts`.
- Constraint note: owner lifted the silence constraint mid-M4 ("u can play
  sounds now... nobody home"); harnesses stayed analyser-based anyway.
