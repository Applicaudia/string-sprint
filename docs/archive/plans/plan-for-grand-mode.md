# Epic Plan: Grand Mode — open_grand physical-synthesis alternative engine

Branch: `feat/grand-mode`
Working files: `docs/vibe-model/grand-mode-handoff.md`, `grand-mode-learnings.md`, `grand-mode-m<N>-notes.md`

## Goal

Add a second, opt-in audio engine mode to fakepiano: **Grand mode**, driven by the
MIT-licensed open_grand physical synthesis core (`lune.wasm` + `lune.bin` + fitted
JSON parameters, source `core.c`). Existing oscillator-additive engine stays the
default (**Synth mode**) and keeps exclusive ownership of the features that need
arbitrary exact frequencies.

Product logic: fakepiano exists to simulate piano tuning realistically (tuning
game, B-curve exploration, tuner test recordings). A fitted real-concert-grand
modal engine is a large realism upgrade for playing and the tuning game; the
synthetic additive engine remains the analytically clean instrument for sweeps
and precise frequency control.

## Source & licensing premises (verified)

- Repo clone: `/tmp/open_grand` (github.com/o-zhu/open_grand, MIT). Shallow
  clone — reference only, never a build input path.
- Synthesis C source: `src/audio/core.c` (freestanding C23, SIMD; builds with
  `clang --target=wasm32 -nostdlib -msimd128`, see `tools/dsp.sh`).
- Host-parameterized API: `init(rate)` (core.c:437), `config(i,…,hertz,…)`
  (core.c:521), `mode(i,j,k,freq,…)` (core.c:709) — per-note and per-partial
  frequencies are fed from the host, so **cents offsets are achievable by
  transforming parameters at load time**.
- Runtime pair loaded by `player.mjs:26-27`: `lune.wasm` (107KB) + `lune.bin`
  (3MB opaque fitted blob). JSON params statically imported in
  `voicing.mjs:1-15` and `engine.mjs:3` (upper, shank, participation, duplex,
  phase, directivity, residues, model) ≈ 700KB.
- Dry-mode payload ≈ 4MB, lazy-loadable. Room matrix `concert.f32` (600KB,
  Detmold CC BY) is hall-only — **excluded** from this epic.
- **License split:** code MIT; fitted parameters are CC BY 4.0 derivatives of
  the bitKlavier Grand recordings — their `NOTICE.txt` attribution + change
  notice must ship alongside the data in this repo (Milestone 3).
- Trust caveat: `lune.bin` is an opaque binary of fitted parameters, not
  regenerable from the open_grand repo alone; treat as vendored data asset.
  All claims about sound quality are unverified until the spike measures them.

## Milestone progression (active checklist)

Coarse until each milestone starts; expand a milestone's section only when it
begins. Working files carry the detail.

- [x] **M0 — Spike (this branch, dev-only)** — open_grand audio subset running
      in the fakepiano dev server behind a dev-only flag. No production
      integration. See checklist below. (SHIPPED via PR #9.)
- [x] **M1 — Engine abstraction + production Grand mode** — `IAudioEngine`
      seam; Synth vs Grand selected by user setting. **Loading boundary
      (resolves Codex blocker #1):** engine adapter module loads statically
      (no dynamic `.ts/.tsx` import in production per repo rule); ALL large
      Grand assets (wasm, bin, JSON params) are runtime `fetch()`es on first
      activation, never statically bundled into the initial chunk — a
      production-build network check must prove a clean Synth session
      downloads zero Grand payload bytes (evidence in M1 notes). Lifecycle
      acceptance criteria: mode switch defines behavior for held notes,
      active tuning game, suspended audio, load failure (graceful fallback to
      Synth + retry for transient errors), and rapid repeated switches
      (stale-load cancellation). Capability gate is broader than SIMD:
      AudioWorklet + wasm instantiation + fetch success, gated in that order,
      unsupported → Grand mode hidden with Synth fully usable. User-visible
      attribution ships in this milestone.

      ### M1 checklist (expanded at milestone start 2026-12-22)

      Design decisions:
      - [x] D1. Detmold room: KEEP (attribution shipped in NOTICE + Help
            credits). Dry-only rebuild needs a new wasm toolchain effort —
            rejected for M1; revisit only if licensing demands.
      - [x] D2. Engine setting in pianoStore, in-memory (store has no
            persistence middleware; matches activeProfile convention).
      - [x] D3. Sub-A0 keyboard keys dead in Grand — disable/dim them in the
            Grand UI (engine also ignores them defensively).
      - [x] D4. Spike Grand entry stays DEV-gated through M1; shipping to
            production users is M4 (after mobile/CPU evidence). M1 makes the
            code production-quality, not the feature flag off.

      Planning-gate + ponytail reconciled decisions (2026-12-22, both gates
      recorded in m1-notes; gate verdict FIX-FIRST → resolved):
      - [x] P1. Output gate is a PRIVATE engine field, never the DEV-only
            window global (prod build would land a silent engine). Engine
            self-mutes in dispose(); App exit path is defense-in-depth only.
      - [x] P2. Engine lifecycle status lives in store (`grandState`:
            idle/loading/ready/error + error msg); drives router during the
            async ~3.6MB load window, load-failure revert to Synth, and
            serialization of rapid toggles (loading = picker no-op). No
            `engineAvailable` capability probe — deferred to M4 (ponytail
            cut; inline try/catch on load suffices; DEV gate via
            `import.meta.env.DEV` enforced inside `setEngine`).
      - [x] P3. Mid-session switches: Grand pick BLOCKED while tuning game
            `playing` (picker disabled); sweep player refuses to run in Grand
            (guard in useSweepPlayer). Sweep tone always lives on Synth
            singleton — its stop path stays on Synth, guarded.
      - [x] P4. PianoEngine = structural type, no `implements` ceremony.
            Contract docs: init/load throws → router reverts; sustain is
            engine-global `setSustain(on)` (Synth maps per-tone; app is
            monophonic today — assumption stated); tone expiry in Grand =
            accepted M1 gap (keyboard highlight may linger; Grand decays
            physically); engine handoff = re-strike (documented, audible
            re-attack acceptable).
      - [x] P5. Feature keying of Synth-locked features off store engine
            DEFERRED to M3 (they already stay visible/functional only in
            synth-controlled paths in M1).
      - [x] P6. No e2e harness in repo (no Playwright devDep) — M1 tests are
            Vitest only (router unit w/ fake engines, store transitions,
            picker gating, sub-A0 store guard); e2e deferred to M4 as planned.
      - [x] P7. Binaries + worklet bundle COMMITTED under `public/grand/`
            (no build-script machinery; CI `vite build` sees them directly);
            `globIgnores` made structural for new paths; re-verify 0 Grand
            entries in precache.
      - [x] P8. Error surfacing via store state (inline notice), not alert().
      - [x] P9. Sub-A0 = full disable: pointer + roving tabindex + arrow nav
            + initial-focus clamp, plus store-level playNote guard in Grand
            (engine-side ignore alone leaves a highlighted dead key).

      Build:
      - [x] M1-1. `PianoEngine` structural type in src/audio (load/playTone/
            stopTone/setSustain/setMasterVolume/dispose/isToneActive/
            activeToneKeys) with contract docs (P4); AudioEngine conforms.
      - [x] M1-2. Promote grand adapter → `src/audio/grandEngine.ts`
            (production quality: typed vendor imports, private output gate +
            dispose self-mute (P1), load-failure throw, generation token,
            bounded worklet ready/fallback ack, DEV-only debug tap mirroring
            private gate).
      - [x] M1-3. Re-vendor: `src/vendor/grand/` (code) + `public/grand/`
            (binaries + worklet bundle + NOTICE.md committed, P7); delete
            `spike/`; structural globIgnores; precache verified clean.
      - [x] M1-4. pianoStore: `engine`, `grandState` + error, `setEngine`
            (DEV-guarded, offset-locked refusal, atomic tone drop + profile
            exit); ProfilePicker dumb, reads store; Grand pick blocked while
            tuning game playing; inline error notice (P2/P3/P8).
      - [x] M1-5. App: single engine-router effect over store engine +
            grandState (engineRouter module: singletons, handoff, activation
            guard); useSweepPlayer Grand guard + startup rechecks; handoff
            re-strike documented in m1-notes.
      - [x] M1-6. VirtualKeyboard: sub-A0 fully disabled in Grand (P9:
            pointer/tabindex/arrow/initial-focus + store playNote +
            selectKey clamps).
      - [x] M1-7. HelpSheet Credits (full attribution incl. contributors,
            DOI, change notice) + NOTICE.md shipped at public/grand/NOTICE.md.
      - [x] M1-8. Tests (Vitest only, P6): router unit w/ fake engines
            (load-failure revert, abort→dispose both branches, re-strike onto
            initialized Synth, sustain/volume routing), store guards + retry,
            picker gating, sub-A0 guard.
      - [x] M1-9. S5 leftovers recorded in M1 notes: sample-rate mark
            (headless = 32kHz; 48k run → M4 with mobile), CPU proxy (zero
            longtasks during activation; %-of-core worklet measure → M4).
      - [x] M1-10. Docs sync (plan, learnings, handoff, m1-notes).
      - [x] M1-11. Implementation review gate + Codex CLI review DONE
            (both FIX-FIRST, all findings resolved — see m1-notes gate
            table); PR #10 merged with green CI (merge 017e33c).
- [x] **M2 — Cents-offset + tuning-game compatibility in Grand mode** —
      per-key cents transform (JS float patch of the lune.bin Model: the key's
      mode `f` floats across all five strike layers — pitch lives entirely in
      modes, per D9), cents jog wheel drives Grand mode; tuning game playable
      in Grand.

      ### M2 checklist (expanded at milestone start 2026-12-22)

      Design decisions:
      - [x] D5. **0¢ = fitted stretch** (USER DECIDED 2026-12-22): Grand stays
            a real concert grand — baked stretch (A4≈442.687) at 0¢; centsOffset
            = deviation FROM the fitted pitch. Planning gate resolved the game
            semantics (gate finding 1, option a): Grand game targets = **0**
            ("return the key to the fitted piano's pitch") — the ear-correct
            dial is 0, scoring identical to Synth; the planned 'grand'
            StretchStrategy is CUT (targets=0 makes strategy engine-invariant
            and dissolves the mid-game-switch staleness finding).
      - [x] D6. Retune mechanism = **node re-construction** (explorer-verified:
            no message-driven retune exists in vendored code; model region is
            immutable post-init; parameters are structured-cloned so a pristine
            main-thread copy stays reusable). Adapter retains module/img/
            luneCode/pristine params after load; retune patches a fresh copy,
            swaps the node. ZERO vendored drift.
      - [x] D7. Live retune mid-sustain is impossible (init re-derives poles +
            reset clears voices — S6 constraint). Retune is debounced (~250ms
            idle) and fires at commit points; voices lost → router re-strike
            via an onRetune hook → runEngineSync (re-uses M1 machinery).
            Accepted artifact: held note re-attacks after each dial pause.
      - [x] D8 (gate 1a). Game scoring: targets stay all-0 in BOTH engines;
            commitNote keeps storing the raw dial cents. No stretch-strategy
            change, no scoring change anywhere.
      - [x] D9 (gate 3). Patch scope: pitch lives ENTIRELY in modes[].f —
            curve[i].freq is never read by the lune synthesis path (upstream
            piano.c reads only curve[].gain) so its patch is a consistency
            no-op, kept for byte-fidelity. Per key i: patch the UNION over
            j∈0..4 of modes[branch[j][i].first .. first+n) (all five strike
            layers — layer(velocity) selects the branch; partial coverage
            would give velocity-dependent tuning). Absolute values from the
            pristine copy → overlapping ranges idempotent; group-of-4 silent
            lanes harmless. Patch-math test asserts branch bounds (first
            4-aligned, n ≥ 1) and derives per-key counts from the table.
      - [x] D10 (gate 2). retune() MUST clear engine bookkeeping before
            onRetune: `this.active.clear()` (else runEngineSync sees tones
            "already active" and never re-strikes) and `this.sustain = false`
            (else setSustain(infiniteSustain) early-returns and the pedal
            state desyncs until toggled twice). Both covered by tests.
      - [x] D11 (gates 4–6, 13). Retune lifecycle: fire initial retune with
            current offsets on the ready transition (deduped by the debounce);
            latest-wins serialization — one pending cents map, next swap only
            after the in-flight swap settles — plus a generation guard on
            loadGen so a swap completing after dispose/switch never publishes;
            swap ORDER = build new node → connect to existing gate+analyser →
            await ready-ack (fallback ack keeps old node + surfaces error) →
            dispose old; all-zero cents map skips the swap entirely.

      Build:
      - [x] M2-1. Math module (pure, unit-testable): patch function
            (pristine bytes + cents map → patched bytes; modes-only pitch
            per D9, curve freq kept consistent), branch-table validation.
      - [x] M2-2. GrandEngine: retain pristine params + module/img/luneCode;
            retune(centsByMidi) with the D10/D11 lifecycle (clear active +
            sustain, onRetune callback, ordered swap, generation guard,
            zero-skip); retune only when ready.
      - [x] M2-3. engineRouter: wire onRetune → runEngineSync (auto re-strike
            of held store tones); debounced retune scheduling on key-offset
            changes while engine==='grand' && ready + on ready transition.
      - [x] M2-4. Store/game: remove tuningSimPhase pick-block (game allowed
            in Grand); targets stay 0 in both engines (D8); NO retune on
            reveal (offsets preserved, backToPlaying flow identical to
            Synth — gate 8); stopTuningSim/resetTuning retune to 0.
      - [x] M2-5. UX: restore NoteSelector + CentsJogWheel + TuningSimPanel
            in Grand (jog now drives pitch); Calibration Test (PTA) button
            hidden in Grand (gate 7 — its wizard rewrites B-profile state and
            would exit Grand mid-run); grand-active CSS row template updated
            for the restored tuning-sim row (gate 11); B-curve/basslines/
            sweeps stay hidden (R4/R5 unchanged); Help text: Grand game =
            "tune back to the piano's own pitch", referenceFreq is
            Grand-irrelevant (gate 9).
      - [x] M2-6. Tests: patch-math unit (branch bounds, union coverage,
            idempotency, zero-skip), retune lifecycle (active cleared,
            sustain reset, re-strike follows), store game-in-Grand
            (pick-block removal, reveal preserves offsets), debounce +
            latest-wins serialization.
      - [x] M2-7. Silent browser verification: gate closed throughout — call
            muteAgain() immediately after activation (router auto-unmutes on
            load success); pitch-shift measurement via a verification-owned
            AnalyserNode (fftSize 32768) on the pre-gate node — ±25¢ at A4 is
            6.4 Hz vs ~15.6 Hz bins at fftSize 2048/32kHz (gate 10); game
            round in Grand; re-strike artifact observed; zero-swap check on
            all-zero offsets.
      - [x] M2-8. Docs sync ✅ + implementation review gate ✅ + Codex CLI
            review ✅ (both FIX-FIRST, all resolved — m2-notes gate table);
            PR #11 merged with green CI (merge 6599950).
- [x] **M3 — Feature gating + MIDI/velocity input + PWA offline** —
      remaining gating keyed off store engine; velocity input arrives
      (owner decision): **Web MIDI velocity (primary) + pointer Y-position
      fallback**; offline Grand via runtime caching (owner decision: yes).
      Sweeps restricted to Synth mode: SHIPPED in M1 (useSweepPlayer triple
      guard) — M3 is verify-only there. B-curve editor hidden since M0/M1;
      profile picker deliberately VISIBLE in Grand (it doubles as the engine
      selector; profile pick exits Grand atomically — M1 behavior, kept as
      defense in depth even with picker gating added).
      Attribution shipped in M1 (public/grand/NOTICE.md + Help credits) —
      M3 re-checks only.

      ### M3 checklist (expanded at milestone start 2026-12-22)

      Design decisions:
      - [x] D12. **Offline Grand = YES** (owner): Workbox runtime cache
            (CacheFirst, `grand-assets`) for Grand-owned output. Hashed
            vendor chunks are inherently version-safe; the unversioned
            binaries (lune.bin/lune.wasm/mechanism.wasm/grand-worklet
            bundle) are upstream-frozen artifacts — `validateBranchTable`
            stays the drift backstop and a 30-day expiration lets app
            updates propagate. NOTE (recorded risk): offline reload always
            lands in Synth because `engine` is in-memory (D2) — if store
            persistence is ever added, revisit. iOS purges cache storage
            after ~7 days unused — document, don't fight.
      - [x] D13. **Velocity = Web MIDI note-on velocity (primary) + pointer
            Y-position on the virtual key (fallback)** (owner: "can we
            drive fakepiano with midi or mcp? we can also do y pos").
            Grand-only mapping (Synth has no velocity concept — engine
            asymmetry documented on PianoEngine). HIT value = hammer speed
            from the calibrated blows table — premise VERIFIED
            (m3-notes): blows is indexed by MIDI velocity; HIT = hammer
            speed in m/s = blows[V] (scale.mjs:15, lune.mjs velocity()
            semantics). A velocity change is just
            a different HIT value — NO node swap/retune involved. CORRECTED
            during M3 premise verification (m3-notes): velocity dependence
            is CONTINUOUS inside `strikeNote` (core.c:926-983 — touch
            compression, body-layer crossfade, shading); strike layers are
            NOT discretely selected by velocity. Acceptance tests still
            assert pitch stability ACROSS velocities (D9 union patch covers
            all layers).
      - [x] D14. Gating hygiene (iteration review, amended during M3
            implementation-gate round): gating lives at the STORE level
            (guards inside `playCustomTone`/`playNote`, not a UI selector) —
            `playCustomTone` refuses ALL custom tones in Grand (they would
            render at fitted pitch with config ignored); `playNote` guards
            the Grand pitch range (A0..C8) as the non-UI backstop. This
            replaced the "one store selector" idea: guards at the mutation
            point beat a selector every caller must remember.
      - [x] D15. Switch-state matrix documented + tested:
            {∞ Sustain on/off} × {switch direction} × {held note} — known
            sharp edge: Grand pedal-down + switch to Synth re-strikes the
            tone with infiniteSustain true (Synth has no pedal-up message;
            pedal-up = store stopNote). Grand tone-expiry gap (decayed
            tones still 'active') interacts — re-pointed to TD-UI-010.

      Build:
      - [x] M3-1. Plan hygiene (iteration review): tick S5/S7 with GO
            record; refresh R1-R8 Impl markers; fix stale vite.config line
            ref; re-point tone-expiry; mark M3 sweeps verify-only. Tech-debt
            entries TD-UI-010..050 (+060 only if velocity deferred — it is
            NOT, owner chose implement). Learnings promotion: durable
            invariants → fakepiano CLAUDE.md (memory MCP server down this
            session; JSONL entity already carries epic status).
      - [x] M3-2. Gating selector + playCustomTone guard + tests naming
            each gated feature.
      - [x] M3-3. Velocity: verify blows-vs-velocity semantics in vendored
            lune.mjs; velocity param through store/playNote → engineRouter →
            GrandEngine.playTone (blows[velocity]); Web MIDI input module
            (requestMIDIAccess, noteOn/off → play/stop with velocity, hot
            -plug tolerant, no MIDI = feature silently absent); pointer
            Y-position velocity in VirtualKeyboard; Synth ignores velocity
            (contract note + test).
      - [x] M3-4. PWA offline (D12): workbox runtime CacheFirst routes
            (grand-assets + grand-vendor, 30-day expiration) verified present
            in the generated sw.js; build-time precache assertion landed in
            `npm run build` (retires TD-UI-050's manual check). End-to-end
            offline-Grand browser test DEFERRED to M4: the production build
            hides the Grand entry (D4 DEV gate) so the cache-first path is
            unreachable in a prod-like build until the gate lifts.
      - [x] M3-5. Switch-state matrix tests (D15) at store/router level.
      - [x] M3-6. Docs: Help (MIDI input usage + offline behavior + velocity
            semantics), learnings/handoff sync.
      - [x] M3-7. Implementation review gate + Codex CLI review + PR +
            merge on green CI — DONE: PR #12 merged green 2026-12-22
            (9a275db). Gate trail in m3-notes: Codex cut-1 FIX-FIRST (11 →
            fixed), Codex cut-2 FIX-FIRST (3H/5M/2L → fixed / deferred to
            M4), implementation gate (3 → fixed in-flight), delta review
            (4 risks → fixed/moot-verified; incl. the status-byte bug that
            dropped EVERY MIDI message and the multi-touch/keyboard-held
            release paths). 291 Vitest + tsc + eslint + build/precache
            green; live silent verification re-run on the final tree.
- [x] **M4 — Verification + wrap** — expanded at milestone start
      2026-12-22 with owner decisions D16-D19 (m4-notes):

      Design decisions:
      - [x] D16. Gate lift = LIFT ON GREEN EVIDENCE (per-browser fallback),
            AMENDED at planning gate: probe-FAIL → Grand option HIDDEN;
            load-FAIL → option STAYS VISIBLE (M1 retry contract preserved:
            revert to Synth + retry for transient errors — pianoStore.ts:
            306-309). Probe is synchronous (WebAssembly.validate +
            isSecureContext + OfflineAudioContext audioWorklet field) — no
            async flicker window.
      - [x] D17. Mobile measurement = Mate LYA-L29 + Android Chrome
            (agent-bus locked).
      - [x] D18. Probe = wasm SIMD feature-detect + AudioWorklet + secure
            context; load try/catch stays the backstop.
      - [x] D19. E2E harness = fakepiano's own Playwright setup.

      Build:
      - [x] M4-1. Extract `disconnectInput` from startMidiInput as a
            testable pure function + tests: two-pedal owners disconnect,
            mid-take disconnect, shared-note disconnect.
      - [x] M4-2. Capability probe + gate lift (D16/D18): SIMD
            feature-detect (WebAssembly.validate prober) + audioWorklet +
            secure context gate the Grand option in prod; load try/catch
            backstop unchanged; DEV gate replaced by probe; tests updated
            (pianoStore.engine.test.ts:58 gate test).
      - [x] M4-3. Playwright harness (D19): @playwright/test dep +
            playwright.config.ts + e2e/ + CI wiring; specs: engine mode
            toggle, tuning-game round in both engines, probe-fallback.
            Planning-gate additions: (a) probe-fallback spec is FORCED via
            `use.addInitScript` stubbing the probe false before app code;
            pianoStore takes an injectable probe result so unit tests
            simulate failure (replaces the DEV-env test at
            pianoStore.engine.test.ts:58); (b) pin the browser at start +
            record the headless contingency in m4-notes — if the probe
            fails headless, run positive Grand specs headed, never weaken
            the probe; (c) CI: e2e step goes BEFORE "Deploy via SFTP" (red
            e2e blocks deploy), Playwright reports/traces upload on
            failure() only, retention ≤ 7 days (parent artifact policy),
            `playwright install --with-deps chromium` for the bun setup.
      - [x] M4-4. Offline-Grand e2e: prime cache → offline reload → Grand
            activation from runtime cache; MUST cover the
            FIRST-activation-under-SW-control case (registerSW on window
            load races the first Grand fetch — MED 7). BOTH offline specs
            PASS — the race case included: the runtime cache ends up primed
            even when the first fetch races SW control.
      - [x] M4-5. S5 measurements (thresholds in m4-notes): desktop headed
            48k (time-to-first-sound, 10s 4-note chord dropouts, CPU % of
            one core) + Mate Android Chrome chord dropout; GO/NO-GO
            recorded in m4-notes against the M0 thresholds — ALL GO
            (desktop TTFS 404ms, chord clean at 32k AND 48k, CPU ≈0%
            main-thread + 0 longtasks; Mate chord dropout-free at 48k).
            D16 lift = GO.
      - [x] M4-6. Docs + epic wrap: Help/README touch-up for the lift;
            CLAUDE.md gating invariant reworded (probe-gated, not DEV);
            full plan sweep (zero unchecked boxes, learnings promotion);
            archive working files + plan via git mv to
            `docs/vibe-model/archive/` (m4-notes must be COMMITTED during
            the milestone — git mv needs tracked sources; planning-gate
            finding 4); tech-debt pass.
      - [x] M4-7. Implementation review gate + Codex CLI review + PR +
            merge on green CI — DONE 2026-12-22: both gates FIX-FIRST
            (Codex: monophonic-chord harness bug, idle-window CPU bracket,
            game-spec gesture, weak offline readiness assertions, sweep-end
            reconcile recursion, dropout detector; impl gate: CPU window
            overlapped, stale refs) — ALL resolved (commit e30a56f: honest
            4-voice harnesses + recursion guard + hardened specs). S5
            re-verified GO on corrected harnesses (desktop 4/4 voices,
            0 dropouts, CPU 6.9%; Mate 4/4, 0 dropouts, 48kHz). PR #13
            merged green (93a94e7, branch deleted); e2e ran green in CI
            ahead of the SFTP deploy. Epic CLOSED.

## M0 spike checklist (expand now — spike starts immediately)

Goal: **hear it and measure it** before committing to integration. Throwaway
quality bar acceptable; production patterns not required. Everything lands on
`feat/grand-mode` in a `spike/` area clearly marked disposable (deleted in M1
or promoted consciously).

- [x] S1. Vendor spike assets: copy from `/tmp/open_grand` into
      `spike/grand/`: `lune.wasm`, `lune.bin`, JSON params
      (model, residues, upper, shank, participation, duplex, phase,
      directivity), `core.c` (reference only), `worklet.mjs`, `engine.mjs`,
      `voicing.mjs`, `lune.mjs`, `player.mjs` (reference). Record SHA256 of
      each vendored binary in M0 notes. **License compliance happens here,
      before anything is committed or shared:** verify provenance/license of
      EVERY copied file against the pinned upstream revision (do not assume
      uniform terms), add MIT copyright/permission notice for copied code +
      wasm, and add the upstream NOTICE attribution + change-notice text for
      the fitted data in `spike/grand/NOTICE.md`. Keep notices with every
      later distribution; M1 must not ship Grand mode without the user-visible
      attribution landing in the same milestone.
- [x] S2. Port glue to Vite **7** build (repo actually uses `vite ^7.1.5` —
      earlier Vite 6 references in docs are stale): replace
      `with {type:'json'}` import attributes with plain JSON imports;
      **verify emitted output + network timing, not just successful parse** —
      statically imported JSON must NOT land in the initial JS bundle. Get
      worklet registered; bundle worklet as separate entry or inline blob —
      record chosen approach + why in M0 notes.
- [x] S3. Spike UI: dev-only toggle (hidden dev panel button or query param)
      that fetches wasm+bin+JSON on activation, initializes engine at
      AudioContext rate, plays a note on existing keyboard click. **Verify the
      production delivery path, not just dev server:** `vite build` + `vite
      preview` under the deployed base path; confirm worklet URL, MIME type,
      CSP, and that a clean Synth session downloads zero Grand payload bytes.
- [x] S4. Verify in browser (desktop): note plays and decays plausibly;
      polyphony sanity (hold 4+ keys); sustain/pedal behavior acceptable or
      noted.
- [x] S5. Measure + record in M0 notes  (timing+payload+RMS done; CPU instrument + 48k + mobile moved to M1-9 → M4) (device, browser, sample rate,
      procedure, result): main-thread CPU during single note and chord,
      AudioWorklet headroom, time-to-first-sound after toggle (payload
      decode), payload total bytes over network, decoded memory cost. **GO/NO-GO
      thresholds (set now, before measuring):** time-to-first-sound < 2.5s on
      desktop; no audible dropouts in a 4-note chord sustained 10s on desktop;
      CPU < 25% of one core during the chord; a representative mobile browser
      (iOS Safari or Android Chrome) plays the 4-note chord without dropouts.
      Any threshold failed → NO-GO or documented fallback (e.g. desktop-only
      mode), decision recorded.
- [x] S6. Cents-offset probe (throwaway): apply cents ratios to the params
      fed into `mode()`/`config()`; measure **several registers** (low/mid/high
      note), **positive and negative** offsets (e.g. ±25¢), confirm pitch in a
      tuner by expected cents, AND **live retune during a sustained note**
      (does a param update affect an already-sounding note, or only new
      strikes?). Real-time retuning of sounding notes is a GO criterion for
      M2; if only new strikes pick up new params, record as constraint and
      let M2 design around it (re-strike or mute/restrike on jog).
- [x] S7. Spike review gate: fresh review subagent reads spike diff + M0
      notes, verdict recorded. Then decide: GO / NO-GO for M1 against S5
      thresholds, decision + evidence recorded in plan and handoff.
      **GO recorded 2026-12-22** (m0-notes S5/S7 + M0 wrap; spike shipped via
      PR #9 and user ear check passed on LAN HTTPS).

## Requirements (coarse; expanded per-milestone in Phase 2)

- R1. Default experience unchanged: Synth mode is default; Grand mode is
  explicit opt-in. (Impl ✅ — DEV gate until M4's lift; R7 probe also M4)
- R2. Grand mode plays notes through open_grand physical engine with realistic
  decay/unison behavior. (Impl ✅ M1)
- R3. Tuning game fully playable in Grand mode, cents jog shifting engine
  pitch. (Impl ✅ M2 — offsets drive the Grand engine's cents transform)
- R4. Tuner test sweeps remain Synth-only, analytically clean. (Impl ✅ M1 —
  sweep player triple-guard + controls hidden)
- R5. B-curve editor and piano-profile picker are Synth-mode features; hidden
  or clearly disabled in Grand mode. (Impl ✅ M3 — B-curve/PTA/partials
  hidden; profile picker intentionally visible as engine selector)
- R6. CC BY attribution notice ships with the fitted data, visible in an
  appropriate place (About/help). (Impl ✅ M1 — Help credits +
  public/grand/NOTICE.md)
- R7. Browsers without wasm SIMD do not see a broken Grand mode (capability
  gate). (Impl → M4 — capability probe cut in M1 ponytail; DEV gate guards
  meanwhile)
- R8. Grand payload is lazy-loaded only when Grand mode is first enabled.
  (Impl ✅ M1 — runtime fetch on first activation; M3 added the build-time
  INVERTED precache assertion in `bun run build` — every precached chunk
  must be statically referenced in index.html, fail-closed on zero entries,
  TD-UI-050 retired)

## Guardrails

- Never touch StroboPro parent-repo tuning B-curve tables
  (`src/sharedSrc/.../acoustic.ts`, fakepiano `src/bCoefficients/`) with
  open_grand fitted data — synthesis data only, never a tuning-stretch source.
- WASM builds for this repo may use the parent project's pinned emscripten
  docker (`../../scripts/docker_build.sh` + `emscripten_build.sh`), but any
  resulting wasm must be verified to instantiate through the web app path
  before commit. Spike ships the committed MIT `lune.wasm` unmodified.
- Spike code is disposable: no production abstractions in M0; the engine seam
  design happens in M1 informed by spike evidence.
- No lazy `.ts/.tsx` module loading in production code per repo rules — the
  Grand payload is data/wasm assets, and the M1 seam must load engine modules
  statically (the wasm/bin fetch is runtime data, not module deferral).
- open_grand is reference material only; vendored files copied into this repo,
  never imported across repos.
