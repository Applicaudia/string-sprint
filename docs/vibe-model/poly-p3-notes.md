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
(16 × up to 10 partial oscillators = 160 nodes) is not separately measured
by these harnesses; desktop handles it trivially in practice but no Kirin
synth measurement exists. Noted as a watch item; D1's fallback lever
(MAX_POLYPHONY → 8) remains the mitigation if mobile synth trouble surfaces.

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

### Fresh subagent implementation review
Pending — findings will be folded in when the notification arrives.

### Playwright e2e
5/5 passed (grand-mode + grand-offline specs incl. strengthened readiness
assertions) — run before the reviews, re-run before the PR if code changed
(it did: review fixes → re-run below).
