Active: M4 Phase 2→3 | Item: D16-D19 decided, M4 checklist expanded (M4-1..M4-7); planning gate pending; then build
Epic plan: docs/plan-for-grand-mode.md
Branch: main @ e027bb1 (M3 merged PR #12; pin bumped parent devel ffde6f00)
Open_grand reference clone: /tmp/open_grand (shallow, MIT)
M4 decisions: D16 lift-on-green-evidence (per-browser fallback); D17 Mate LYA-L29 + Android Chrome (agent-bus); D18 SIMD feature-detect + AudioWorklet + secure-context probe, load try/catch backstop; D19 fakepiano-own Playwright harness.
Discovery: DEV gate = import.meta.env.DEV in setEngine + hidden picker option; no Playwright in fakepiano (parent harness = StroboPro PWA, untouched); SW registers on window load (MED-7 race confirmed); probe fully cut in M1; engine rate-generic; no committed measurement tooling.
S5 thresholds (M0): TTFS <2.5s desktop, 10s 4-note chord no dropouts desktop, CPU <25% core, Mate chord no dropouts. Fail → NO-GO or documented fallback.
Runbook (peer session, done): docs/seo-cadence.md backlog updated post-M3; queued content slice flags /apps/fake-piano/ landing crediting Rigaud (synthesis-data vs tuning-stretch nuance flagged to peer; owner call at cadence).
Next: planning gate → M4-1 (disconnectInput extraction) → M4-2 (probe + lift) → M4-3/M4-4 (e2e) → M4-5 (measurements) → M4-6 (docs + archive sweep) → M4-7 (gates + PR + merge).
Constraint (standing): no audible speaker output during automated verification — analyser taps + gain-0 gate only.
Blockers: none.
