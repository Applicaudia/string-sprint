# Grand Mode — M1 Notes (evidence log)

Milestone: M1 — Engine abstraction + production Grand mode.
Branch: `feat/grand-engine-m1`. Started 2026-12-22.

## Review gates

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Planning gate | review subagent (fable, read-only) | 2026-12-22 | FIX-FIRST | 4 design findings + 10 fold-ins → resolved as decisions P1–P9 in plan M1 checklist |
| Ponytail audit (planning) | ponytail subagent | 2026-12-22 | cuts/keeps | CUT: engineAvailable + probe unit test (→M4), e2e + reload-defaults e2e (no Playwright harness in repo), binary build machinery (committed assets instead), feature keying (→M3). KEEP: re-vendor (git mv), structural PianoEngine (no `implements`), M1-6 sub-A0, HelpSheet credits, 48k/CPU evidence |
| Implementation gate | review subagent (read-only, ran tests+tsc+eslint) | 2026-12-22 | FIX-FIRST → resolved | P1–P9 verified implemented; findings: (1) MEDIUM sub-A0 selected → zero tab stops → FIXED (effectiveSelection fallback + store selectKey clamp); (2) MEDIUM AudioContext leak on mid-load failure → FIXED (try/catch closes local ctx); (3) LOW stale loadPromise clearing → FIXED (gen-checked); (4) LOW dead loading guard + lying test name → FIXED (guard removed — unreachable, test renamed + retry test added); (5) LOW catch-branch abort test → ADDED; (6) LOW stale grandError banner after setProfile → FIXED (banner always cleared) |
| Codex CLI review | codex exec (read-only sandbox) | 2026-12-22 | FIX-FIRST → resolved | 8 findings: (1) HIGH multiple load continuations → multiple unmutes → FIXED (router activationInFlight guard); (2) HIGH sweep-start async window allows Grand pick → FIXED (engine recheck after init() and wake-lock, sentinel released); (3) HIGH sustained sub-A0 / Crazy Strobe tones survive handoff → FIXED (atomic tone drop in setEngine + defensive range check in GrandEngine.playTone); (4) MEDIUM ctx leak + no worklet ready-ack → FIXED (ctx try/catch close + bounded ready/fallback ack); (5) MEDIUM gen-check placement → FIXED (re-validated after resume, locals-until-publish); (6) MEDIUM sub-A0 selection kills tab stop → FIXED (as gate 1); (7) MEDIUM handoff tests never init Synth → FIXED (AudioEngine mocked, initSynth, re-strike asserted on synth); (8) LOW incomplete attribution + wrong "unmodified" claim → FIXED (help credits carry contributors/DOI/change notice; NOTICE.md moved to shipped public/grand/NOTICE.md, "unmodified" corrected to "minimally adapted") |

Post-fix verification: 255 Vitest ✅, tsc ✅, eslint ✅, precache 7 entries /
0 grand matches ✅, dev smoke: pick→ready 386ms incl. ready-ack, silent RMS
envelope on A4, clean exit — all silent (gate never opened).

## Planning-gate findings → decisions (P1–P9 in plan)

Full text in gate record above; resolutions:

- **P1 output gate** — private engine field; `__grandSpikeDebug` only mirrors under DEV; dispose() self-mutes. (Gate HIGH: prod build would have had a permanently-silent engine.)
- **P2 store lifecycle** — `grandState: 'idle'\|'loading'\|'ready'\|'error'` + error message; router consults it during load window; load failure → revert to Synth + inline notice. No capability probe in M1 (inline try/catch; DEV gate enforced inside `setEngine`).
- **P3 mid-session switches** — Grand pick blocked while tuning game `playing`; sweep refuses Grand (guard in useSweepPlayer; sweep tone always on Synth singleton).
- **P4 contract asymmetries** — documented on the PianoEngine type: init throws → revert; global `setSustain` (monophonic-app assumption); Grand tone-expiry gap accepted M1; handoff = re-strike.
- **P6** — Vitest-only tests in M1 (repo has no Playwright dep; e2e stays M4).

## S5 leftovers carried into M1 (M1-9)

- [x] Sample-rate mark: headless Chromium (Playwright MCP) still picks
      **32000 Hz** — a hardware limitation of that browser setup, not a code
      regression (GrandEngine runs at whatever `new AudioContext()` gives).
      A 48kHz run needs a headed browser / real device → carried to M4 with
      the mobile check.
- [x] CPU proxy: PerformanceObserver longtask sweep during first activation
      recorded **zero** longtasks (>50ms) on desktop dev; string fit no
      longer blocks perceptibly. True % -of-core worklet CPU measurement →
      M4 (needs headed browser + real audio out).
- (mobile browser check deferred to M4 per plan)

## Evidence log (2026-12-22, all silent — analyser taps only, gate never opened)

Production build (`vite build` + preview):
- Precache: **7 entries, ZERO grand/voicing/lune/mechanism/spike matches**
  (structural globIgnores: `grand/**`, `**/vendor/**`, module-name patterns).
- Clean Synth session network check: **0 requests** matching
  grand|voicing|lune|mechanism (R8 ✓). Prod picker has **no Grand option**,
  no strip (D4 gate holds in prod).
- Initial bundle 294KB; Grand vendor chunks separate (voicing 430KB etc.).

DEV browser verification (localhost:3001, silent):
- Pick → ready in **293ms** (dev server, local). Payload: lune.bin 3,069,792B
  + lune.wasm 107,243B + mechanism.wasm 47,645B + JSON/mjs chunks ≈ 3.3MB.
- ctx running, analyser tap live. Single note (C4) silent envelope: 0 →
  peak RMS 0.0063 @200ms → 0.0012 @2.5s — physical attack/decay through the
  CLOSED output gate (no audible output at any point).
- "Chord" observation: the app store is monophonic (`playNote` replaces the
  map) — sequential UI presses leave only the last key sounding; the M0
  "chord 3.5× louder" result came from direct engine strikes. Not an M1
  regression; polyphony UX is unchanged from M0.
- Sub-A0 in Grand: opacity 0.35, `aria-disabled`, tabIndex −1, pointer dead
  (store guard held — no active tone). A0 (21) plays.
- Exit via profile pick: strip gone, tuner controls restored, grand tones
  cleared, engine kept warm (ctx running for fast re-entry).
- Re-entry: **48ms, zero re-fetches** (engine stays loaded between toggles;
  rapid-toggle context churn avoided — planning finding 10).
- Console: 0 errors, 0 warnings across all sessions.

Vitest: 253 passed (was 235; +18: engineRouter 6, pianoStore.engine 8,
ProfilePicker.engine 4). tsc clean, eslint clean (vendored tree ignored).

## Deviations / decisions during build

- `playTone` in GrandEngine also re-sends pedal state (`setSustain`) on each
  strike, as in the spike — kept (harmless, matches M0 behavior).
- Worklet bundle + 3 binaries committed under `public/grand/`; `build.mjs`
  shrunk to bundle-only (regenerate via `node src/vendor/grand/build.mjs`
  after editing the vendored worklet closure).
- DEV verification handle moved to `engineRouter` (`window.__grandEngineDebug`
  — exposes getters only; the output gate remains a private engine field).
