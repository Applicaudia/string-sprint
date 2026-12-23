# Technical debt register

**Active items only.** Closed / resolved / by-design entries move to
[`tech-debt-archive.md`](./tech-debt-archive.md) as they are closed
(convention adopted 2026-12-23, mirroring the parent repo's
`docs/tech-debt-db.md` stub pattern). Each moved entry leaves a one-line
placeholder stub here so the ID stays burned and nobody re-files a solved ID
as new.

| ID | Item | Status | Rationale / exit condition |
| --- | --- | --- | --- |
| TD-UI-001 | Retained `AdBanner` component and AdSense constants | Deferred intentionally | Advertising is disabled by removing its mount and the AdSense bootstrap from `index.html`; retain the isolated component for a deliberate future monetization decision. Delete the component only if ads are permanently retired. |
| TD-UI-002 | Source maps are enabled for production builds | Closed (2026-12-23, owner decision) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-010 | Grand tone-expiry gap: decayed Grand tones stay `active` (keyboard highlight lingers; switch-time tone diffs differ from Synth) | Closed (2026-12-23) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-020 | Vendored dynamic-import exception: `grandEngine.ts` lazy-imports vendored `.mjs` + ~430KB JSON | Open (documented exception) | Repo rule bans lazy `.ts/.tsx`; vendored `.mjs` payload is the recorded exception (grand-mode-learnings.md). Exit: formal rule amendment or lint rule for `.mjs`, plus a build assertion that these chunks stay out of the initial bundle. |
| TD-UI-030 | Grand retune failure is console-only (failed swap keeps old node, user gets no signal) | Closed (2026-12-23) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-040 | NoteSelector Hz readout is ET math in Grand (shows `midiToFreq × cents`, not the fitted pitch) | Closed (2026-12-23) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-050 | Precache-cleanliness check is manual each milestone (0 grand entries asserted by hand; `globIgnores` name patterns can rot) | Closed (2026-12-22) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-060 | Deterministic SW-first-activation-race e2e (grand offline) | Closed (2026-12-23) — moved to [`tech-debt-archive.md`](./tech-debt-archive.md). | |
| TD-UI-070 | Mobile 16-voice S5 evidence for the polyphony epic is WAIVED-PENDING (PR #14 shipped on desktop evidence + recorded owner waiver) | Open | Run `MATE_VOICES=16 bun scripts/measure-s5-mate.mjs <page-id>` when the Mate LYA-L29 is next on USB (unlocked). If it fails, drop `MAX_POLYPHONY` to 8 (same const) per plan D1. Waiver rationale in the PR #14 body. |
