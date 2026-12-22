# Grand Mode — M2 Notes (evidence log)

Milestone: M2 — Cents-offset + tuning-game compatibility in Grand mode.
Branch: main. Started 2026-12-22.

## Review gates

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Planning gate | review subagent (read-only, verified premises against code + upstream piano.c) | 2026-12-22 | FIX-FIRST → resolved | 13 findings; resolutions below |
| Implementation gate | review subagent (ran tests+tsc+eslint) | 2026-12-22 | FIX-FIRST → resolved | Production code verified correct (patch math, D10/D11, races, gate safety, UX). Findings: (1) MEDIUM retune lifecycle test coverage honest-fix → REAL fix: RetuneCoordinator extracted, 6 serialization tests (park/evaluate, latest-wins, dedupe, invalidate, failed-swap); (2) LOW vacuous no-retune-scheduler test → count-based asserts; (3) LOW negative `first` passes validation → rejected; (4) LOW dead grandKeyIndex export → removed; (5) INFO Reset Tuning now VISIBLE in Grand (offsets load-bearing; reset = retune-to-pristine); (6) INFO accepted: retune failure console-only, NoteSelector Hz is ET math |
| Codex CLI review | codex exec (read-only; independently verified patch math against the shipped binary — all 440 branch ranges byte-exact) | 2026-12-22 | FIX-FIRST → resolved | 10 findings: (1) HIGH zero-reset during in-flight swap dropped → FIXED (RetuneCoordinator: park-then-evaluate, skip checks only at swap start); (2) HIGH debounce starvation (note activity re-armed timer) → FIXED (separate retune effect keyed on engine/grandState/keys only); (3) MEDIUM validation accepted negative `first`/truncated blob → FIXED (byteLength + first<0 checks + tests); (4) MEDIUM gen guard not covering engine switch / dispose leaving flags → FIXED (swap-seq token, invalidate()); (5) MEDIUM failed replacement node leaked + ack-before-connect order → FIXED (connectNode owns cleanup, connect→ack order); (6) MEDIUM test honesty → FIXED (coordinator suite + real lune.bin test); (7) MEDIUM NoteSelector misleading in Grand → FIXED (B row + Partials hidden, Hz labeled "(ET)"); (8) MEDIUM 100-key game denominator in Grand → FIXED (game randomize/scope + game bar denominator = 88 in Grand, sub-A0 selection clamped on entry); (9) LOW synthetic size test / dead export → FIXED (real lune.bin read + validated + patched in test); (10) LOW picker test could force disabled option → FIXED (enabled assert + act flush) |

Post-fix verification: 272 Vitest ✅ (+7 coordinator tests), tsc ✅, eslint ✅,
build + precache clean ✅. Live silent re-verification: Codex finding-1
scenario honored LIVE (reset-to-0 mid-swap → engine back to pristine 442.38 Hz),
NoteSelector Grand-aware, console clean.

## Planning-gate resolutions (→ plan decisions D8–D11)

- **F1 (MAJOR) game scoring bug**: planned 'grand' targets = fittedDev were
  unreachable on a fitted-relative dial (perfect ear would score F). Resolved
  as **D8**: targets stay 0 in both engines ("tune the key back to the
  piano's own pitch"); 'grand' StretchStrategy CUT; mid-game-switch staleness
  (F12) dissolved.
- **F2 (MAJOR) re-strike premise**: node swap does not clear the JS-side
  `active` set or reset `sustain` → runEngineSync would never re-strike and
  the pedal would desync. Resolved as **D10** (retune clears both; tested).
- **F3 (MAJOR) patch scope**: S6's "980 mode floats of key A4" was
  unreproducible; velocity layers mean per-key modes = UNION over all five
  `branch[j][i].first..first+n` ranges; `curve[i].freq` never read by lune
  synthesis (only `.gain`) — curve patch kept as consistency no-op. Resolved
  as **D9**.
- **F4–F6, F13** → **D11**: initial retune on ready; latest-wins +
  generation guard; ordered swap (new → connect → ack → dispose old);
  fallback keeps old node; zero-skip.
- **F7**: PTA/Calibration Test button hidden in Grand (wizard rewrites
  B-profile state, would exit Grand mid-run).
- **F8**: no retune on reveal (offsets preserved; only stop/reset retune).
- **F9**: fitted-cents math pinned to fixed A440; referenceFreq is
  Grand-irrelevant (Grand discards config frequency); NoteSelector ET label
  mismatch documented in help.
- **F10**: verification traps — muteAgain() right after activation (router
  auto-unmutes); pitch measurement needs fftSize 32768 analyser (±25¢ at A4 =
  6.4 Hz vs 15.6 Hz bins at 2048/32kHz).
- **F11**: grand-active CSS row template needs the restored tuning-sim row.

## Blob layout (verified by gate against /tmp/open_grand/src/audio/lune/piano.c)

- Model = curve[88] (512B) + branch[5][88] (20B: int first, int n, float
  contact, flight, life) + modes[125664] (24B) = 3,069,792B = lune.bin exact.
- Offsets: curve freq `i*512+0`; branch `45056+(j*88+i)*20`; mode f
  `53856+k*24+0`.

## Evidence log (2026-12-22, all silent — gate closed throughout)

Vitest 265 ✅ (+12: grandRetune patch math 7 incl. real-blob-size assertion,
router retune lifecycle 3, updated pick-block tests), tsc ✅, eslint ✅,
build ✅, precache 7 entries / 0 grand matches ✅.

Live silent verification (dev server, headless Chromium, 32kHz):

- **Cents transform end-to-end**: dial A4 +25¢ → debounced node swap →
  spectral peak (verification-owned AnalyserNode fftSize 32768 on the
  pre-gate node) 441.41 → 448.24 Hz = **+26.6¢ measured vs +25 target**
  (bin 0.98 Hz ≈ ±2¢ at A4 — within measurement precision; matches S6's
  +25.2¢ offline probe). Retune back to 0 → 442.38 Hz, byte-exact pristine
  behavior. Baseline variance between runs ±1 bin noted.
- Fitted A4 confirmed: pristine peak 442.38 Hz (fitted 442.687, bin-res).
- Tuning game in Grand: panel visible, game reaches `playing`, stop resets
  offsets to 0 (zero-skip retune path), Calibration Test button hidden in
  Grand (present again in Synth).
- Console: 0 errors, 0 warnings.

## Build findings during M2

- `connectNode` initially read the gate/analyser from fields that are only
  published after load completes → "Grand output graph missing" on every
  load. Fixed by passing gate/analyser as explicit args (load creates them
  locally; retune passes the live fields).
- Coordinator test caught a real bug: a swap invalidated by `invalidate()`
  still published `applied` in its `.then` — now generation-guarded.

## Deviations

- Verification store access added to the DEV debug handle
  (`__grandEngineDebug.store`) for driving offsets headlessly.
- Reset Tuning button now visible in Grand (was hidden in the M0 UX pass) —
  gate decision, offsets are load-bearing since M2.
- Node-level D10 behaviors (fresh pedal-down message after swap, no gain
  automation during retune) are covered by live verification, not unit
  tests (jsdom has no AudioWorklet) — honest scope note for M4 e2e.
