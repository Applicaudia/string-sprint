Active: M3 Phase 4 | Item: Codex re-review (FIX-FIRST 3H/5M/2L) + implementation gate both RESOLVED; final delta review running; then commit branch → PR #12 → merge green
Epic plan: docs/plan-for-grand-mode.md
Branch: main (M2 merge 6599950) — M3 will branch feat/grand-mode-m3 for the PR
Open_grand reference clone: /tmp/open_grand (shallow, MIT)
M3 build DONE (uncommitted): MIDI input (raw-byte framing incl. status≥0x80 — first cut dropped EVERY message, Codex HIGH 1; channel-agnostic; aggregate CC64 pedal w/ transition-gated writes; per-input ownership + last-owner release + disconnect cleanup; sweep-take isolation w/ bookkeeping), velocity end-to-end + physical-flag (only pointer/keyboard/MIDI take heldKeys ownership — jog/bassline programmatic; HIGH 3 drone fix), sustain-pedal store semantics (heldKeys/pedalDeferred/releaseNote, deferred cleared on re-strike — HIGH 2), strike-identity re-strike (toneStrikeId all 3 engines), playCustomTone Grand guard, D15 matrix tests, offline CacheFirst + __GRAND_ASSET_REVISION__ versioning, inverted fail-closed precache assertion (TD-UI-050 retired), pointer-cancel/blur releases held key (MED 8), plan hygiene, Help MIDI+offline sections.
Owner decisions: D12 offline Grand YES; D13 velocity = Web MIDI + Y-pos.
Gates: 291 Vitest ✅ tsc ✅ eslint ✅ build+precache ✅. Live silent verification ✅ twice (final tree: v120/v20 ≈ 20.8×, HIGH 2/3 semantics live-confirmed, gate stayed muted). Review trail: Codex cut-1 FIX-FIRST (11, all fixed) → Codex cut-2 FIX-FIRST (10, all fixed/deferred-to-M4) + implementation gate FIX-FIRST (3, fixed in-flight); M4 follow-ups in plan (SW first-activation race, disconnectInput extraction, pedal reconcile at take end).
Offline e2e deferred to M4 (prod hides Grand until gate lift) — recorded in plan M4.
Next: delta-review verdict → commit feat/grand-mode-m3 → PR #12 → merge green → M3 wrap → parent pin bump → ping ci-poll agent re fakepiano docs in SEO runbook (owner request, AFTER merge) → M4.
Constraint (standing): no audible speaker output during automated verification — analyser taps + gain-0 gate only.
Blockers: none.
