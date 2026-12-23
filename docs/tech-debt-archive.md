# Technical debt archive — resolved / dismissed / by-design

**Moved from `tech-debt-db.md`** (convention adopted 2026-12-23, mirroring the
parent repo's `docs/tech-debt-archive.md` stub pattern). This file holds every
entry that is CLOSED / RESOLVED / BY-DESIGN / DEFERRED-DONE. The active
register keeps only open items, with a one-line placeholder stub per burned ID
so a solved ID is never re-filed as new.

---

## Closed 2026-12-22 … 2026-12-23 (Grand-mode + polyphony follow-up sweep)

| ID | Item | Status | Rationale / exit condition |
| --- | --- | --- | --- |
| TD-UI-002 | Source maps are enabled for production builds | Closed (2026-12-23, owner decision) | Source lives in a PUBLIC GitHub repo — maps expose nothing the repo doesn't. Kept enabled for prod debugging. Side note: the repo has NO LICENSE file, so it is publicly visible but legally all-rights-reserved; add one if true OSS is wanted. |
| TD-UI-010 | Grand tone-expiry gap: decayed Grand tones stay `active` (keyboard highlight lingers; switch-time tone diffs differ from Synth) | Closed (2026-12-23) | `ToneExpiryMap` estimated-decay timers (60s per strike — vendored model has no voice-end signal, and vendored code must stay verbatim, so the worklet-signal exit was not available). Expiry releases the worklet key (UP), clears engine state before the store sync (anti-resurrection ordering, test-pinned), and fires `onToneExpired` → `store.stopNote` — same seam as Synth. ∞ Sustain deliberately does not suppress Grand expiry (documented in `pianoEngine.ts`). |
| TD-UI-030 | Grand retune failure is console-only (failed swap keeps old node, user gets no signal) | Closed (2026-12-23) | `RetuneCoordinator.onFailed` forwards doSwap rejections; engine filters expected dispose-race aborts (`GrandRetuneCancelledError`); router wires real failures to store `grandRetuneError` → inline `role=status` notice. Non-fatal: old node kept. Cleared on next successful retune, `grandLoadFailed`, engine/profile change. |
| TD-UI-040 | NoteSelector Hz readout is ET math in Grand (shows `midiToFreq × cents`, not the fitted pitch) | Closed (2026-12-23) | Grand readout = `ET(440) × (fitted + key cents)` labeled "(fit)": tuning extracted from the fetched model.json at load (`tuningCentsRows`) and interpolated exactly like vendored `voicing.mjs interp` (sparse table — golden test pins all 88 midis). 440 anchor because the vendored scale hardcodes it; user `referenceFreq` applies in Synth only. ET sum unchanged in Synth. |
| TD-UI-050 | Precache-cleanliness check is manual each milestone (0 grand entries asserted by hand; `globIgnores` name patterns can rot) | Closed (2026-12-22) | Retired by the inverted build-step assertion: `scripts/check-precache.mjs` (wired into `bun run build`) fails when ANY precached assets/*.js chunk is not statically referenced by dist/index.html — renamed/new dynamic chunks fail regardless of filename, so `globIgnores` rot cannot slip through silently. |
| TD-UI-060 | Deterministic SW-first-activation-race e2e (grand offline) | Closed (2026-12-23) | Fixed both sides: `grandEngine.waitForServiceWorkerControl()` defers payload fetches until SW control (bounded 5s, warn on timeout, skipped without the register-sw script) so the FIRST activation primes the runtime caches even when registration lands after Grand is picked; `e2e/grand-offline-race.spec.ts` makes the race deterministic (replaces `registerSW.js` body, releases registration after the pick, verifies offline re-entry). Verified the spec fails without the fix. |
