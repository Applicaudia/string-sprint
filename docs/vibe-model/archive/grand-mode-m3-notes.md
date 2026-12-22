# Grand Mode — M3 Notes (evidence log) — CLOSED 2026-12-22

Milestone: M3 — Feature gating + MIDI/velocity input + PWA offline.
PR #12 merged green into main (9a275db) 2026-12-22. Branch deleted.
Milestone closed; this file is frozen.

## Owner decisions (2026-12-22)

- **D12 offline Grand = YES**: CacheFirst runtime cache (grand-assets +
  grand-vendor, 30-day expiration); unversioned binaries are upstream-frozen
  artifacts (validateBranchTable = drift backstop). Recorded risk: offline
  reload always lands in Synth (engine choice is in-memory, D2) — revisit if
  store persistence is ever added. iOS purges cache storage after ~7 days
  unused — documented in Help.
- **D13 velocity = Web MIDI (primary) + pointer Y-position (fallback)** —
  owner: "can we drive fakepiano with midi or mcp? we can also do y pos".
  MCP not suited to live playing (Playwright covers automated drive);
  Web MIDI is the real-controller path. Implemented.

## Review gates

| Gate | Agent | Date | Verdict | Findings → resolution |
|---|---|---|---|---|
| Iteration review (M1+M2) | retrospective subagent | 2026-12-22 | findings folded into M3 | async-lifecycle guardrails (reuse gen token/publish-at-end), premise drift fixes (S5/S7 ticks, GO record, R markers, vite.config ref), scattered-gating → store-level guards (D14), playCustomTone set-while-in-Grand hole → fixed, switch-state matrix → D15, tech-debt TD-UI-010..050 filed, learnings promoted to fakepiano CLAUDE.md |
| Codex CLI review (first cut) | codex exec | 2026-12-22 | FIX-FIRST (11 findings) | all resolved — see "Codex fix round" below |
| Codex CLI re-review (fixed tree) | codex exec | 2026-12-22 | FIX-FIRST (3 HIGH, 5 MED, 2 LOW) | HIGH 1 MIDI status-byte bug (0x90=144>127 dropped EVERY message) → handler takes raw bytes, status ≥ 0x80 check, framing under test; HIGH 2 stale pedalDeferred on re-strike → playNote clears deferred + setInfiniteSustain skips held; HIGH 3 jog-wheel programmatic playNote became held → `physical` opt-in flag (jog/bassline programmatic, keyboard/MIDI physical) + regression test; MED 4 last-owner release; MED 5 aggregate pedal (transition-gated writes); MED 6 sweep-time bookkeeping w/o store mutations; MED 7 first-activation SW race → deferred to M4 checklist explicitly; MED 8 pointer-cancel/blur releases pressed key (pressedMidiRef); LOW 9 precache check fail-closed on 0 entries; LOW 10 Help gesture/permission + availability wording |
| Implementation gate | fresh review subagent | 2026-12-22 | FIX-FIRST → resolved in-flight | 3 findings (framing-test Uint8Array truncation, pedal-down aggregate gate, empty ownership-set entry) all fixed in the same round; output-safety/contract/blows-bounds/cache-versioning verified clean explicitly; follow-ups routed to M4 checklist (disconnectInput extraction + tests, pedal reconciliation at take end) |
| Delta review (final tree) | cavecrew-reviewer | 2026-12-22 | 0 red, 4 risks → resolved | multi-touch pressedMidiRef → per-pointer Map (pointerId→midi); lost Enter/Space keyup latching heldKeys → keyboardHeldRef released on blur; disconnect-mid-take residue claim VERIFIED MOOT (sweep start runs store.stopAll — owned tones already cleared; sequencer owns the take note); pedal pressed mid-take lost permanently → startMidiInput store-subscription reconciles aggregate pedal on idle transition; plus jsdom-safe type check replacing `instanceof PointerEvent` (unhandled ReferenceErrors in 3 tests) |
| Merge | PR #12 | 2026-12-22 | merged green (9a275db) | Build, lint, test & deploy ✅ 37s; branch deleted |

## Premise verification (D13)

blows-vs-velocity (explorer, file:line evidence): HIT live-event value =
**hammer speed in m/s**, = `blows[V]` where `blows = Array.from({length:128},
(_,i) => strike(60,i).speed)` (scale.mjs:15; action.mjs touch model:
launch=0.39+5.95·x^1.55, speed=sqrt(launch²−2g·letOff); blows[64]≈2.42 m/s,
blows[0]=0 silent, blows[127]≈6.3). Vendored `velocity(speed,blows)`
(lune.mjs:5-13,53) converts speed→integer velocity inside Lune.event.
Correction to the M2 gate's claim: strike layers are NOT discretely selected
by velocity — velocity dependence is continuous inside `strikeNote`
(core.c:926-983, touch compression, body-layer crossfade, shading). D9's
union patch over branch[5][88] remains correct coverage.

## Codex fix round (first-cut review resolutions)

1. **HIGH pedal semantics**: MIDI note-off with pedal down cut the tone →
   store-level sustain semantics: `heldKeys` (physically held) +
   `pedalDeferred` (released while pedal down); new `releaseNote(midi)`
   defers while `infiniteSustain`; `setInfiniteSustain(false)` releases
   deferred + legacy `infiniteSustain`-flagged tones NOT in heldKeys.
2. **HIGH strike identity**: repeated `playNote` on a sounding key was a
   no-op → `ToneConfig.strike` (monotonic `strikeSeq`); `toneStrikeId()`
   on all three engines; router re-strikes on identity change.
3. **HIGH MIDI isolation**: messages processed mid-take → `sweepPhase !==
   'idle'` guard drops ALL MIDI during takes (R4).
4. **MIDI hot-unplug**: per-input ownership (`heldByInput`, `pedalOwners`);
   disconnect releases owned notes + lifts pedal if last owner.
5. **MIDI start gesture**: `requestMIDIAccess` needs a user gesture →
   `startMidiInput()` merged into the App first-gesture handler.
6. **Cache versioning**: `__GRAND_ASSET_REVISION__` (sha256 of the 4
   binaries, 12 hex, computed in vite.config.ts) appended to fetchBytes +
   worklet URLs — stale caches can never pair old binary with new glue.
7. **Pedal ownership vs checkbox**: shared ∞ Sustain flag is indistinguishable
   from the on-screen checkbox → disconnect lifts unconditionally (safe
   default; gone controller must not sustain forever).
8. **Router test honesty**: fake engines record playTone's ACTUAL sustain
   arg (`playsus:`) distinct from engine-wide `setSustain`; matrix tests
   assert the tone's own arg.
9. **Strict MIDI framing**: 3-byte 7-bit check at the byte-frame layer AND
   inside `handleMidiMessage` (testable in jsdom).
10. **Velocity clamp shared**: `clampVelocity`/`DEFAULT_VELOCITY` in
    `src/audio/velocity.ts`, used by store AND GrandEngine (single source).
11. **Help cache-limitations**: eviction/storage-pressure/iOS-7-day purge
    sentence added to the offline Help section.

## Codex re-review round (second-cut resolutions)

1. **HIGH 1 — MIDI dropped EVERY message**: framing check `status > 127`
   rejected the status byte itself (0x90 = 144). Handler now takes the RAW
   `Uint8Array` (framing runs under test): length 3, status ≥ 0x80, data
   bytes < 0x80 (data > 127 unreachable via real Uint8Array — kept as
   defense in depth only).
2. **HIGH 2 — pedal-up killed a held re-strike**: `playNote` left a stale
   `pedalDeferred` entry → deferred cleanup on pedal-lift cut the newly
   held tone. `playNote` now clears the key's deferral; `setInfiniteSustain
   (false)` additionally skips deferred keys that are held.
3. **HIGH 3 — jog-wheel infinite Synth drone**: programmatic retrigger
   acquired held-key ownership → un-killable under ∞ Sustain.
   `playNote(midi, velocity?, { physical })` — only physical sources
   (pointer keys, computer keyboard, MIDI) take ownership; jog wheel and
   basslines stay programmatic. Regression test asserts programmatic tones
   die with the pedal.
4. **MED 4** — a pitch is released only when its LAST holder lets go
   (shared ownership state; message + disconnect paths both check).
5. **MED 5** — pedal flag is the AGGREGATE across controllers, written only
   on transitions (no duplicate store writes).
6. **MED 6** — during a sweep take: store mutations skipped, ownership
   bookkeeping still advances (nothing latches across the take).
7. **MED 7** — first-activation SW-control race (registerSW registers on
   window load) → deferred to M4 offline e2e with explicit first-activation
   case in the plan checklist.
8. **MED 8** — pointer-cancel / window-blur releases the pressed key
   (`pressedMidiRef` in the global reset handler).
9. **LOW 9** — precache assertion fails closed when the manifest parses to
   0 entries.
10. **LOW 10** — Help documents the first-gesture MIDI permission prompt +
    availability-neutral offline wording.

Known accepted limitations (routed to M4): hot-unplug `disconnectInput`
untested (jsdom has no Web MIDI — extract in M4); disconnect lifts the
shared ∞ Sustain checkbox unconditionally when the last pedal owner
vanishes (deliberate, commented). The pedal-across-take lag from the delta
review was FIXED (take-end reconcile subscription), not deferred.

## Evidence log

- Vitest 291 ✅ (final: MIDI handler 9 incl. framing/shared-ownership/
  aggregate-pedal/sweep-bookkeeping, sustain semantics + jog-drone +
  deferred-restrike regressions, velocity routing, strike re-strike, D15
  matrix), tsc ✅, eslint ✅ (eslint
  config gained `__GRAND_ASSET_REVISION__` global + Node-globals block for
  scripts/*.mjs), build ✅ with the precache assertion (base-prefixed
  `/fakepiano/assets/...` refs normalized before comparison).
- LIVE silent verification (dev server + pre-gate analyser tap, gate kept
  muted via `muteAgain()` after the router's load auto-unmute): velocity
  monotonic at midi 36/60/84 (v110/v20 RMS ratios ≈ 3.2×/14.6×/7.2×);
  re-strike on strike-identity change lands while the tone sounds (RMS
  steps up after second HIT); zero console errors beyond a stale 404 from
  an abandoned import attempt. RE-RUN after the re-review fix round:
  v120/v20 RMS ≈ 20.8×; programmatic playNote NOT held + killed by
  pedal-off (HIGH 3); held re-strike survives pedal-up (HIGH 2) — all
  against the final tree.
- Generated sw.js carries both CacheFirst routes (grand-assets,
  grand-vendor) + 30-day expiration.
- Offline end-to-end: deferred to M4 (prod build hides Grand — D4; a
  preview/prod offline run cannot reach Grand until the gate lifts). Added
  to the M4 checklist explicitly.
- Prod-preview sanity during offline attempt caught a pre-existing crash
  shape worth noting: forcing an invalid profile value into setProfile
  crashes generateProfile — only reachable by programmatic DOM manipulation
  (prod picker has no such option); not an M3 regression, not fixed here.

## Decisions during build

- playCustomTone now refuses ALL custom tones in Grand (they render at the
  fitted pitch with the config ignored — never correct). UI already hid
  them; the store guard closes the non-UI path (D14).
- Velocity defaults to 64 everywhere (store default, GrandEngine default,
  fake-engine tests) — MIDI convention, matches the previous fixed-speed
  behavior exactly when no velocity source is present.
- MIDI note-off with ∞ Sustain engaged does NOT stop the note — matches the
  virtual keyboard's pedal semantics (sustain until stopNote).
