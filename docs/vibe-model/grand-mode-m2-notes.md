# Grand Mode — M2 Notes (evidence log)

Milestone: M2 — Cents-offset + tuning-game compatibility in Grand mode.
Branch: main. Started 2026-12-22.

## Review gates

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Planning gate | review subagent (read-only, verified premises against code + upstream piano.c) | 2026-12-22 | FIX-FIRST → resolved | 13 findings; resolutions below |
| Implementation gate | (pending) | | | |
| Codex CLI review | (pending) | | | |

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

## Evidence log

(appended as build lands)
