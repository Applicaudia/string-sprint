# Epic Plan: Optional Polyphony ("Polyphonic" checkbox)

Created 2026-12-22. Owner decisions recorded at planning (D1–D4 below).
Follows the same outer-loop structure as plan-for-grand-mode.md (archived):
plan = active checklist, working files under `docs/vibe-model/poly-*`, sweep
before final merge.

## Premise (verified live 2026-12-22)

The Grand engine ran an 8-voice chord clean on BOTH desktop Chrome
(0 steady-state dropouts, main-thread CPU 3.9–4.0%) and the 2018 Kirin
Mate LYA-L29 (0 dropouts at 48kHz, 0 longtasks) — m4-notes "Post-epic
polyphony probe". Engine/router/data-model are already poly-shaped
(m4 evidence + two explorer sweeps 2026-12-22: only `playNote` and
`playCustomTone` do whole-map replace; everything else — engine diff,
sustain lift, MIDI ownership, pointer bookkeeping, per-key UI reads — is
per-key). Monophony is a store-behavior choice, not a technical ceiling.

## Owner decisions

- [x] D1. Cap = **16 voices, oldest still-sounding evicted** on overflow
      (unverified past 8 on Kirin → M-P2 measurement gate REQUIRED before
      ship; if Kirin fails at 16, fall back to 8 via the same const).
- [x] D2. Scope = **physical input only** (on-screen keys + MIDI notes).
      Programmatic sources keep today's whole-map-replace semantics:
      `playCustomTone` stays exclusive (sweep/strobe/bassline untouched),
      sweep keeps `stopAll` at take start, bassline/jog per-key behavior
      unchanged. Zero blast radius into those flows.
- [x] D3. Engines = **both** (Synth + Grand are per-key internally; no
      per-engine gating, no fork worth having).
- [x] D4. Persistence = **none** (checkbox defaults OFF per reload —
      matches the app's no-persistence convention; engine choice behaves
      the same way).

## Decided defaults (not grilled — obvious)

- Toggling the checkbox OFF does not cut sounding tones; the NEXT
  `playNote` reverts to whole-map replace (mono). Turning ON does nothing
  audible until the next press.
- The **ghost-key bug** (explorer finding: evicted tone leaves
  `heldKeys`/`pedalDeferred` entries — pianoStore.ts:400-404 + :435) is
  fixed UNCONDITIONALLY (pre-existing, becomes audible under polyphony).
- `keyboardHeldRef` in VirtualKeyboard becomes a Map (same bug class as
  the pointer fix in M3/M4).
- Cap const: `MAX_POLYPHONY = 16` in `src/types/` (guidelines §1).

## Epic milestone progression

- [x] **P1 — Store polyphony core** (TDD): `polyphonic` state + action +
      checkbox-style gating in `playNote` only (physical path): additive
      insert, oldest-eviction at cap, per-key bookkeeping; ghost-key fix;
      jog-wheel retrigger stays per-key replace (stop+play same key =
      legal under additive store). Multi-key unit tests: N-key strike,
      re-strike identity on 2 keys, cap eviction order, pedal-defer with
      N keys, ghost invariant, engine-switch filter with N tones.
      (587be45 — 15-case matrix, suite 316 green; orchestrator APPROVED.)
- [x] **P2 — UI + MIDI**: "Polyphonic" checkbox next to ∞ Sustain (copy
      the ∞ Sustain label pattern, App controls bar); `keyboardHeldRef`
      Map; verify VirtualKeyboard aria-pressed/minimap/NoteSelector light
      N keys (expected free); MIDI input expected zero-change (explorer
      says poly-ready — prove with a 2-controller test); component tests.
      (3676fcc — checkbox + hold Map + 10 tests; MIDI zero-change proven
      against the real store; suite 326 green.)
- [x] **P3 — Measure + ship**: 16-voice S5 on desktop + Mate (existing
      parameterized harnesses; Kirin fallback to 8 if it fails); Help
      section touch; implementation gate + Codex review + PR + merge on
      green CI; sweep + archive (same contract as grand-mode epic).
      (f0d49ab: desktop 16-voice PASS — 16/16 voices, 0 dropouts, TTFS
      2408ms, CPU 21.1%; Mate LOCKED → mobile PENDING per D1, harness
      MATE_VOICES extended to 16 for the owner's run. Help section done.
      Review gates: Codex 3 findings resolved (479e82b) + fresh-subagent
      IMPLEMENTATION GATE PASS, 7 findings resolved/recorded (656896a).
      All gates green: 334/334 vitest, 5/5 playwright, tsc/eslint/build.
      PR opened; MERGE DEFERRED to owner — D1 merge gate requires mobile
      evidence or a recorded waiver.)

## Discovery evidence (explorers, 2026-12-22)

Store surface (writers/readers/latent bugs/tests) + UI/feature surface
(pointer bookkeeping, sweep isolation, bassline/strobe, jog, game
poly-agnosticism, App sync diff, checkbox pattern, no-persistence) —
key line numbers embedded above; full findings preserved in this session's
explorer outputs and condensed into the premises above. Re-verify premises
at P1 start per vibe-model rule.
