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
| Implementation gate | fresh review subagent | 2026-12-22 | FIX-FIRST → resolved | F1 CPU bracket measured idle window (fixed: wraps the chord, correct seconds units); L1 two stale pre-archive refs (vite.config.ts, typescript-guidelines.md — fixed); L2 harness default URL contradicted DEV requirement (fixed); nits: duplicate target check (removed), StrictMode probe (moved to bootstrap) |
| Codex CLI review | codex exec | 2026-12-22 | FIX-FIRST (4 HIGH, 3 MED, 2 LOW, 1 NIT) → ALL resolved | HIGH 1 harnesses measured ONE voice (monophonic store; now 4 engine-level voices + assert active); HIGH 2 CPU idle-window + /1000 unit error (fixed); HIGH 3 practice spec clicked "Tuning Practice" as gesture (starts the game — neutral key-tap now, explicit single start, selection before Commit); HIGH 4 offline readiness asserted on option text (identical in loading/ready/error — now select VALUE + loading label + Grand-only keyboard + no error banner); MED 5 no-SW-wait claim overreach (reworded; deterministic race = post-epic hardening); MED 6 dropout detector silence-passed + global-peak mismatch (timestamped steady-state + weak-signal hard fail); MED 7 sweep-end reconcile infinite recursion (prevPhase-before-write — real bug, would stack-overflow on first MIDI-pedal sweep end); LOW 8 StrictMode probe, LOW 9 default URL, NIT dup check |
| PR + merge | PR #13 | 2026-12-22 | merged green (93a94e7) | e2e green in CI ahead of SFTP deploy; branch deleted; epic closed |

## Evidence log

### S5 measurements (M4-5, 2026-12-22) — ALL THRESHOLDS GO
(CORRECTED RERUNS after the Codex M4 review — the first runs drove the
store's MONOPHONIC playNote four times, which measures ONE voice, and took
the CPU bracket after playback with wrong units; both harnesses now drive
FOUR engine-level voices, assert 4 active, exclude attack warm-up, hard-fail
on weak signal, and wrap the CPU bracket around the chord.)

Harnesses: `scripts/measure-s5.mjs` (desktop, real Chrome channel — the
Playwright chromium binary is the 32k headless shell even headed) and
`scripts/measure-s5-mate.mjs` (Mate LYA-L29, Android Chrome 159 / Android
10, 8 cores, raw page-level CDP via adb; app served through `adb reverse`
so http://localhost = secure context on device; SILENT — output gate kept
muted, analyser tap pre-gate).

Desktop (Mac, real Chrome): time-to-ready **384ms** (threshold < 2500 ✅);
**4/4 voices active**; 10s chord **0 steady-state dropouts** (288 samples,
warm-up excluded, weak-signal floor enforced) at the device's 32k output
rate (48k verified in the earlier run — engine rate-generic, clean at both);
main-thread CPU **6.9% of one core** measured ACROSS the chord window
(threshold < 25% ✅; DSP runs on the worklet's audio thread — headroom
evidenced by the dropout count).

Mate Android Chrome: **4/4 voices active**; chord **0 steady-state dropouts**
(301 samples) at **48kHz** ✅ (S5 mobile criterion); time-to-ready 1072ms;
**0 longtasks**.

Device-ops learnings recorded in grand-mode-learnings.md (M4 section):
pre-gesture initSynth caches an un-settleable promise; CDP awaitPromise
hangs on racing never-settling .then chains; Android Chrome exposes only
page-level CDP sockets; Chrome's finite AudioContext pool wedges renderers
after repeated reload+init attempts (close stale tabs, fresh tab per run);
secure keyguard blocks CDP touch dispatch AND screen capture (black scrcpy)
— adb `input text` DOES unlock (PIN entry accepts injected text).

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

### Post-epic polyphony probe (2026-12-22, owner question: "8 voices?")

Harness voice count parameterized (`measure-s5.mjs [url] [voices]`,
`MATE_VOICES` for the Mate). 8-voice chord (C3 E3 G3 C4 E4 G4 C5 E5), 10s,
re-struck every 2s, silent protocol: **desktop 8/8 voices, 0 steady-state
dropouts, main-thread CPU 3.9-4.0%, TTFS ~300ms; Mate Kirin 980 8/8 voices,
0 dropouts at 48kHz, TTFS 895ms, 0 longtasks.** Conclusion: the ENGINE is
not the 8-voice limit — the STORE is (monophonic by design). 8-voice
playback = store multi-tone rework, not a const; DSP headroom is a
non-issue even on the 2018 phone.
