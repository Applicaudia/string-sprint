# Grand Mode — M1 Notes (evidence log)

Milestone: M1 — Engine abstraction + production Grand mode.
Branch: `feat/grand-engine-m1`. Started 2026-12-22.

## Review gates

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Planning gate | review subagent (fable, read-only) | 2026-12-22 | FIX-FIRST | 4 design findings + 10 fold-ins → resolved as decisions P1–P9 in plan M1 checklist |
| Ponytail audit (planning) | ponytail subagent | 2026-12-22 | cuts/keeps | CUT: engineAvailable + probe unit test (→M4), e2e + reload-defaults e2e (no Playwright harness in repo), binary build machinery (committed assets instead), feature keying (→M3). KEEP: re-vendor (git mv), structural PianoEngine (no `implements`), M1-6 sub-A0, HelpSheet credits, 48k/CPU evidence |
| Implementation gate | (pending) | | | |
| Codex CLI review | (pending) | | | |

## Planning-gate findings → decisions (P1–P9 in plan)

Full text in gate record above; resolutions:

- **P1 output gate** — private engine field; `__grandSpikeDebug` only mirrors under DEV; dispose() self-mutes. (Gate HIGH: prod build would have had a permanently-silent engine.)
- **P2 store lifecycle** — `grandState: 'idle'\|'loading'\|'ready'\|'error'` + error message; router consults it during load window; load failure → revert to Synth + inline notice. No capability probe in M1 (inline try/catch; DEV gate enforced inside `setEngine`).
- **P3 mid-session switches** — Grand pick blocked while tuning game `playing`; sweep refuses Grand (guard in useSweepPlayer; sweep tone always on Synth singleton).
- **P4 contract asymmetries** — documented on the PianoEngine type: init throws → revert; global `setSustain` (monophonic-app assumption); Grand tone-expiry gap accepted M1; handoff = re-strike.
- **P6** — Vitest-only tests in M1 (repo has no Playwright dep; e2e stays M4).

## S5 leftovers carried into M1 (M1-9)

- [ ] 48kHz sample-rate run (headless Chromium picked 32000 in M0)
- [ ] instrumented CPU marks (single note + 4-note chord, % of one core)
- (mobile browser check deferred to M4 per plan)

## Evidence log

(appended as build lands)
