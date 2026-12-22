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

- Fresh subagent implementation review: pending
- Codex CLI review (`codex exec`, < /dev/null, capture -o): pending
