# poly-p3-notes — measure + ship

## S5 16-voice desktop measurement (SILENT protocol) — PASS

`bun scripts/measure-s5.mjs http://localhost:5199/fakepiano/ 16`
(dev server `bun run dev --port 5199`; real Chrome, `--mute-audio`; Grand
output gate stays muted — `muteAgain()` after activation, analyser tap
pre-gate only). Harness chord extended 8→16 midis to complete the
`[voices]` parameterization (all midis in MIDI_A0..MIDI_C8).

| metric | value | threshold | verdict |
|---|---|---|---|
| voices active | 16/16 | = requested | ✅ |
| time to first sound | 2408 ms | ≤ 2500 | ✅ |
| steady-state dropouts | 0 (290 rms samples) | 0 | ✅ |
| chord peak RMS | 0.03800 | ≥ 0.005 (judgeable) | ✅ |
| main-thread CPU | 21.1% of one core | ≤ 25% | ✅ |
| sample rate | 32 kHz (Chrome output) | — | info |

Desktop GO for MAX_POLYPHONY=16.

## Mate (LYA-L29) 16-voice — PENDING (device locked)

- adb: device present (`LHS7N19122026550`, LYA-L29, usb).
- Screen state: `mWakefulness=Asleep`, `Display Power: state=OFF`,
  keyguard `showing=true` → **LOCKED**.
- Task rule (and owner D1): Mate only if reachable AND UNLOCKED; locked →
  record mobile as PENDING in the PR, do NOT merge, HANDOFF. Device lock is
  the owner's to lift — no wake/unlock attempts.

## Caveat recorded for the PR

The S5 harnesses measure the Grand engine (the heavier per-voice engine and
the one the plan's premise referenced). The Synth engine at 16 voices
(16 × up to 10 partial oscillators = 160 nodes) is not covered by those
harnesses — but it WAS verified end-to-end with a one-off SILENT probe
(/tmp/synth-poly-probe.mjs, evidence-only, not committed): through the REAL
store → runEngineSync → the app's own synth singleton (via
__grandEngineDebug), 16 sustained voices became 16 active engine voices,
masterGain staged to exactly 0.8/16 = 0.05 during the chord, cap eviction
propagated to the engine, and gain restored to 0.8 (volume/1) on stopAll.
Silent by construction (--mute-audio; no synth output gate exists). Kirin
synth measurement still not taken — D1's fallback (MAX_POLYPHONY → 8)
remains the mitigation if mobile synth trouble surfaces.

### Probe-infrastructure learnings (poly-learnings.md carries the durable versions)
- Dynamic `import(new URL('src/...', location.href))` inside a Playwright
  evaluate can resolve a DIFFERENT module instance than the app bundle's —
  use the `__grandEngineDebug` handles (getSynthEngine/getCurrentEngine)
  to reach the app's real singletons.
- A captured `store.getState()` object goes stale across `set()` (zustand
  replaces the state object) — re-call getState() for every read.

## Help touch-up

New help section `polyphony` ("Polyphonic mode") after Getting started:
default mono, checkbox = up to 16 notes, oldest-still-sounding release at
the cap, toggle-off never cuts sounding notes, no persistence. Registered
in HELP_SECTION_IDS (typed scroll anchors).

## Review gates

### Codex CLI review (`codex exec review --base main`, output /tmp/codex-poly-review.md)
3 findings — all verified against the code, all resolved:

1. **[P1] Synth headroom under poly** — CONFIRMED: runEngineSync
   (engineRouter.ts:131) overwrites the master gain with the user volume on
   every sync, so 16 sustained synth voices summed to ~N × volume → hard
   clipping (poisoned tuning measurements). FIXED engine-internally:
   `polyphonicMasterGain(volume, voiceCount)` = volume / max(1, voices),
   applied by AudioEngine.applyMasterGain() on playTone/stopTone/expiry/
   setMasterVolume (audioEngine.ts). Mono is bit-identical to the old
   behavior (count ≤ 1 → volume). Pure helper tested in
   audioEngine.polyGain.test.ts.
2. **[P1] Grand eviction under pedal-down keeps ringing** — CONFIRMED
   mechanically (stopTone sends UP, setSustain sends PEDAL; vendored
   worklet applies real damper semantics) and ACCEPTED as physically
   faithful: a concert grand with the pedal down keeps released strings
   ringing until the pedal lifts. The 16-cap is store bookkeeping truth;
   resources stay bounded by the engine's per-string DSP (88 strings).
   DOCUMENTED in the help polyphony section + PR body caveat. No vendored
   engine changes (verbatim contract).
3. **[P2] Keyboard auto-repeat steals ownership** — CONFIRMED (repeat
   keydown landed on the focused key and overwrote the other physical
   key's hold). FIXED: repeats re-strike (today's audible behavior) but
   never take ownership (`if (!e.repeat) map.set(...)`); regression test
   added (VirtualKeyboard.poly.test.tsx).

### Fresh subagent implementation review — IMPLEMENTATION GATE: PASS
No HIGH findings. 1 MED + 6 LOW; resolutions:

1. **MED — gain-staging wiring untested** → FIXED: AudioEngine wiring tests
   with a minimal global-AudioContext stub (audioEngine.polyGain.test.ts):
   restaging verified on setMasterVolume, playTone×3 → 0.8/3, stopTone →
   0.8/2, and natural-expiry restaging under fake timers.
2. **LOW — minimap test pinned layout pixels** → FIXED: added
   `data-minimap-midi` to minimap cells; test now asserts set-equality of
   lit midis (both cell types). NOT `data-midi` — that collides with the
   e2e keyboard selector contract (`[data-midi]` strict-mode violation;
   learned the hard way, then renamed).
3. **LOW — flag-OFF ∞-Sustain multi-tone gain drop** → DOCUMENTED (PR
   caveat): the anti-clip staging also applies to pedal-deferred multi-tone
   states under mono — a deliberate improvement (2+ deferred voices at full
   volume already clipped on main); engine stays store-agnostic.
4. **LOW — Enter+Space on the SAME key overwrites (release-order luck)** →
   RECORDED as optional follow-up, not fixed (pre-existing class, strictly
   better than main's single-value ref; reviewer marked optional).
5. **LOW — keyup missing the key element latches until blur** → FIXED:
   window-level keyup backstop releases by physical key (same contract as
   handleKeyUp; no-op when the element handler already released). Test
   added.
6. **LOW — setEngine('grand') filter left stale held/pedal entries** →
   FIXED (same-set cleanup + test) — completes the epic's "no bookkeeping
   for tones that no longer exist" invariant on every evictor.
7. **LOW — `strike ?? 0` dead fallback** → kept, comment added (missing =
   oldest is the right semantics).

Gate re-run after fixes: 334/334 vitest, 5/5 playwright (after killing a
stale :4173 preview serving the pre-rename build — the 4 failures were
that, not code), tsc/eslint/build green.
