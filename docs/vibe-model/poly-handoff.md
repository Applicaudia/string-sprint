# poly-handoff — state pointer (rewrite in place)

Active: P1 store core — GATES GREEN, committing. Next: P2 UI + MIDI.

- Run started 2026-12-22 21:25 CET; wind-down (no new items) ~00:05 CET; hard stop ~00:25 CET.
- Branch: `feat/polyphony` (from main @ 0948565). Work on main forbidden.
- SSOT checklist: `docs/plan-for-polyphony.md` (D1–D4 recorded; do not re-litigate).
- P1 done (21:37 CET): polyphonic state + setPolyphonic, additive playNote
  (cap = AUDIO_CONFIG.MAX_POLYPHONY = 16, oldest-strike eviction), ghost-key
  fix in playNote mono/poly branches AND playCustomTone. Tests: 15 new in
  pianoStore.polyphony.test.ts; full suite 316/316. Gates: tsc ✓ eslint ✓
  build+precache ✓.
- P1 decision recorded (smallest-option, pending owner confirmation): the
  `polyphonic` flag gates `playNote` for ALL callers (additive when ON);
  programmatic flows get zero code changes (see poly-p1-notes.md §D2 interpretation).
- P3 watch item: synth master gain is a fixed 1/4 headroom divisor
  (audioEngine.ts:51) — 16 simultaneous voices sum to ~4x; if the S5
  measurement shows clipping/dropouts, blessed fallback is MAX_POLYPHONY→8 (D1).
- Next: P2 (Polyphonic checkbox in App controls bar, keyboardHeldRef Map,
  N-key lighting tests, MIDI 2-controller test), then gates + commit.
- Orchestrator: claude-fakepiano-main (start status 21:29; P1 status at commit).
