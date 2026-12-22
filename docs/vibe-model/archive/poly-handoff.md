Active: HANDOFF — epic implemented through P3; PR open; merge DEFERRED to owner (mobile PENDING per D1)

Item: Optional Polyphony epic (docs/plan-for-polyphony.md) — P1+P2+P3 all implemented, reviewed, gated.
Branch: feat/polyphony @ 656896a (6 commits: P1 587be45 APPROVED → P2 3676fcc → P3 evidence f0d49ab → Codex fixes 479e82b → Mate harness 1009a23 → implementation-gate round 656896a). Pushed; PR to main.

DONE
- P1 store core: `polyphonic` + setPolyphonic (D4 no-persistence, toggle never cuts); additive playNote (cap AUDIO_CONFIG.MAX_POLYPHONY=16, D1; oldest-still-sounding eviction by ToneConfig.strike); ghost-key fix unconditional on every tone evictor (playNote mono+poly, playCustomTone, setEngine('grand') filter). 16-case matrix.
- P2: Polyphonic checkbox (∞ Sustain pattern, App controls bar); VirtualKeyboard keyboardHeldRef Map<pianoMidi, 'Enter'|' '> (two physical keys; repeats re-strike without taking ownership; window keyup backstop); N-key lighting proven (keyboard aria-pressed / minimap / NoteSelector); MIDI zero-change proven (two-controller tests on the real store).
- P3: desktop 16-voice Grand S5 PASS (16/16, 0 dropouts, TTFS 2408ms, CPU 21.1%, SILENT protocol); synth 16-voice probe PASS through the real store→router→engine chain with the new polyphonicMasterGain staging (0.8/16=0.05 measured live); help section 'polyphony'; harnesses extended to 16 voices (desktop + Mate MATE_VOICES).
- Reviews: Codex (3 findings → fixes 479e82b) + fresh-subagent implementation gate PASS (7 findings → fixes/records 656896a). Notes: poly-p1/p3-notes, poly-learnings (now archived here).

DEFERRED (owner)
1. **Mobile 16-voice measurement (MERGE GATE, D1)**: Mate LHS7N19122026550 was adb-reachable but LOCKED (screen off + keyguard) at run time 2026-12-22 ~21:47 CET — no measurement taken, no wake/unlock attempted. Exact next step: unlock the Mate, then `adb forward tcp:9333 localabstract:chrome_devtools_remote && adb reverse tcp:5199 tcp:5199`, open the dev URL, take the bus lock LHS7N19122026550, run `MATE_VOICES=16 bun scripts/measure-s5-mate.mjs`. PASS → merge the PR; FAIL at 16 → drop AUDIO_CONFIG.MAX_POLYPHONY to 8 (types/index.ts) + re-gate → merge; or record an explicit waiver in the PR and merge.
2. PR: wait for CI (gh pr checks) — merge ONLY on green CI AND mobile evidence/waiver (PR body records all of this).

GATES AT HANDOFF: 334/334 vitest, 5/5 playwright, tsc/eslint/build(precache) green @ 656896a.
Watch items recorded in the PR body: Grand+pedal evicted notes ring until pedal-up (physical damper semantics); flag-OFF multi-tone gain staging is a deliberate anti-clip change; Enter+Space same-key overwrite is a recorded optional follow-up.
