Active: M4-7 | Item: implementation gate + Codex CLI review + PR + merge on green CI (epic-final)
Epic plan: docs/plan-for-grand-mode.md (archive sweep DONE after this commit — see docs/archive/plans/)
Branch: main; M4 commit 91bd6b2 (probe + lift + e2e + S5 GO + docs)
M4 evidence: S5 ALL GO (m4-notes): desktop TTFS 404ms, chord clean 32k+48k, CPU ≈0% + 0 longtasks; Mate Android Chrome 48k chord dropout-free. D16 lift GO — probe-gated production Grand shipped in this commit (SIMD feature-detect + AudioWorklet + secure context; probe-fail hides option, load-fail keeps retry). E2E 5 specs green incl. offline-Grand + SW first-activation race. 301 Vitest, tsc/eslint/build green.
Remaining: M4-7 review gates → PR → merge green → parent pin bump → memory epic final update.
Post-epic follow-ups (outside epic): TD-UI-010/030/040 open in tech-debt-db; landing content slice (applicaudia_web) already merged by peer session.
Constraint: silence constraint lifted by owner mid-M4 (audible output allowed when nobody home).
Blockers: none.
