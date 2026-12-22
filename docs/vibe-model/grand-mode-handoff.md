Active: M3 not started | Item: M2 SHIPPED (PR #11 merged, green CI). Next: iteration review → M3 Phase 0.
Epic plan: docs/plan-for-grand-mode.md
Branch: main (M1 merge 017e33c, M2 merge 6599950)
Open_grand reference clone: /tmp/open_grand (shallow, MIT)
M2 DONE 2026-12-22: cents transform live (0¢ = fitted stretch per owner decision D5; modes-patch across 5 strike layers, curve freq consistency-only), RetuneCoordinator latest-wins serialization (never drops, incl. mid-swap reset), debounced node-rebuild retune in its own effect, D10 re-strike contract, game in Grand (88-key scope, PTA hidden, reveal preserves offsets), NoteSelector Grand-aware, Reset Tuning visible in Grand. Gates: planning (FIX-FIRST→D5-D11), implementation gate + Codex CLI (FIX-FIRST→all resolved; Codex verified patch math byte-exact vs shipped binary). 272 Vitest, tsc/eslint clean, precache clean.
Live silent evidence (m2-notes): +25¢→+26.6¢ measured, mid-swap reset honored, pristine restore exact, console clean. Mid-sustain retune impossible (D7) — held notes re-attack after dial pauses (accepted).
M3 scope (from plan): feature gating (Synth-locked features keyed off store engine — B-curve/profile semantics on switch), velocity/touch mapping definition, PWA offline decision (runtime caching vs online-only), sustain/profile state on switch. M4: DEV-gate lift, capability probe, 48k/CPU/mobile evidence, plan sweep + archive.
Constraint (standing): no audible speaker output during automated verification — analyser taps + gain-0 gate only.
Blockers: none.
