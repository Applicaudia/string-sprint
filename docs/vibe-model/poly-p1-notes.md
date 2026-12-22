# poly-p1-notes — store polyphony core

## Premises re-verified live (2026-12-22, tree @ main 0948565)

| # | Premise (from plan/explorers) | Verified at | Result |
|---|---|---|---|
| 1 | `playNote` mono = whole-map replace | `pianoStore.ts:404` | ✅ |
| 2 | `playCustomTone` = whole-map replace, no held/pedal cleanup (ghost bug) | `pianoStore.ts:435` | ✅ |
| 3 | Ghost-key bug: evicted tones leave `heldKeys`/`pedalDeferred` entries | `pianoStore.ts:400-404` + `:435` | ✅ (mono replace adds struck key, never cleans evicted keys' entries) |
| 4 | Jog wheel = per-key stop+play, programmatic | `CentsJogWheel.tsx:65-69` (`stopNote(id)` → deferred `playNote(id)`) | ✅ legal re-strike under additive store; zero change |
| 5 | Bassline = per-note `playNote(midi)` + `stopNote(midi)` | `BasslineControls.tsx:101,108` | ✅ zero code change |
| 6 | MIDI poly-ready, `physical: true`, last-owner release | `midiInput.ts:174,186` + per-pitch `heldByInput` | ✅ zero-change premise holds (P2 proves with 2-controller test) |
| 7 | `keyboardHeldRef` single-value ref (P2 Map target) | `VirtualKeyboard.tsx:27` | ✅ |
| 8 | ∞ Sustain checkbox label pattern in App controls bar | `App.tsx:139-142` | ✅ |
| 9 | `ToneConfig.strike` monotonic seq exists (eviction order source) | `types/index.ts:85`, `pianoStore.ts:236,388` | ✅ |
| 10 | `setEngine('grand')` tone filter works for N tones | `pianoStore.ts:297-299` (Map comprehension filter) | ✅ (P1 adds test with N tones) |

## Decisions (autonomous, smallest-option, pending owner confirmation)

### D2 interpretation — flag scope vs programmatic callers
D2 says programmatic sources "keep today's semantics … do not touch them
beyond what the flag requires". Reading: the flag gates `playNote` itself
for ALL callers (additive insert + cap eviction when ON; whole-map replace
when OFF). Programmatic flows get ZERO code changes. Consequences under
flag-ON: bassline notes coexist with user-held tones (per-key strike/stop
unchanged); jog re-trigger stays per-key stop+play (plan-blessed as "legal
re-strike"); playCustomTone stays exclusive (whole-map replace, flag-
independent); sweep keeps stopAll at take start. Alternative (gate additive
on `physical` too) rejected: more code, and D2's "beyond what the flag
requires" implies the flag's effect on playNote callers is accepted.

### Eviction order = ToneConfig.strike
"Oldest still-sounding" = smallest `strike` among activeTones. The just-
struck tone always has the highest strike, so it can never evict itself.
No extra insertion-order bookkeeping needed.

### Ghost-key fix shape
When `playNote` (either branch) or `playCustomTone` removes tones at keys
other than the struck/target key (mono replace: every other sounding key;
poly: the evicted oldest), those keys are also removed from `heldKeys` and
`pedalDeferred`. Rationale: their tone no longer exists, so the physical-
press bookkeeping for them is stale and can (a) grow pedalDeferred on a
later release, (b) wrongly cut an unrelated later tone at the same key on
pedal-up (audible ghost). Keys whose tones survive are untouched.
Physically-held keys whose tone was cap-evicted: entry removed — a later
physical release then early-returns (nothing sounds, nothing to defer),
which is the correct outcome.

### Cap semantics
Cap counts `activeTones` size after an additive insert; evict smallest-
strike tones until `size <= MAX_POLYPHONY` (normally evicts exactly 1).
`playCustomTone` whole-map replace is flag-independent and can itself bring
the map to 1 tone, so the cap invariant holds trivially after it.

## Test matrix (P1, per plan)

- [ ] N-key strike: flag ON, N distinct keys all sound (size === N)
- [ ] Re-strike identity across 2 keys: re-strike of a sounding key replaces its tone (new strike id), no eviction, other key untouched
- [ ] Cap eviction order: strike cap+1 keys → oldest (lowest strike) evicted, newest kept; size stays at cap
- [ ] Pedal-defer with N keys: pedal down, strike N keys, release them → all deferred & sounding; pedal up → all cut
- [ ] Ghost invariant: mono replace / poly eviction leaves no heldKeys/pedalDeferred entries for evicted keys (incl. released-under-pedal then tone-restored scenario)
- [ ] `setEngine('grand')` filter with N tones: sub-A0/out-of-range tones dropped, in-range survive (probe-injected)
- [ ] Flag OFF: additive tones keep sounding on toggle-off; next playNote mono-replaces
- [ ] Flag ON does not cut existing mono tone (no audible action until next press)
- [ ] Programmatic re-strike (no physical flag) under flag ON: additive, does not latch heldKeys
- [ ] Mono replace (flag OFF) still passes existing held/pedal behavior (regression)
