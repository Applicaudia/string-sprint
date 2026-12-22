Active: M4 Phase 0 | Item: M4 not started — skills-inventory gate + discovery next
Epic plan: docs/plan-for-grand-mode.md
Branch: main @ 9a275db (M3 merged via PR #12, green, branch deleted)
Open_grand reference clone: /tmp/open_grand (shallow, MIT)
M3 CLOSED 2026-12-22: feature gating (store-level D14), MIDI+Y-pos velocity (D13, physical-flag ownership), sustain-pedal store semantics (heldKeys/pedalDeferred/releaseNote + take-end reconcile), strike-identity re-strike (toneStrikeId all engines), PWA offline (CacheFirst + __GRAND_ASSET_REVISION__ + fail-closed inverted precache assertion, TD-UI-050 retired). Review trail: Codex cut-1 (11→fixed), Codex cut-2 (3H/5M/2L→fixed/M4), implementation gate (3→fixed), delta review (4 risks→fixed/moot). 291 tests + all gates green; live silent verification done twice, gate kept muted.
M4 scope (plan checklist): DEV-gate lift decision + capability probe (48k/CPU/polyphony desktop+mobile), Playwright e2e (mode toggle, game round both engines, offline-Grand incl. FIRST-activation-under-SW-control + disconnectInput extraction), docs sweep + plan archive.
Post-merge owner request (pending): ping the ci-poll agent to update fakepiano docs in the SEO runbook — M3 merge done, request can go now.
Constraint (standing): no audible speaker output during automated verification — analyser taps + gain-0 gate only.
Blockers: none.
