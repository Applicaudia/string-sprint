# poly-learnings — durable lessons from the polyphony epic

- (P1) `ToneConfig.strike` doubles as the "oldest still-sounding" eviction
  order — monotonic module-level seq already exists in pianoStore.ts; no
  extra ordering state needed.
- (P1) Ghost-key bug shape: whole-map tone replaces (playNote mono,
  playCustomTone) never cleaned `heldKeys`/`pedalDeferred` for evicted
  keys. Latent under mono, audible under poly (stale pedalDeferred entry
  cuts an unrelated later tone at the same key on pedal-up). Fix: clean
  evicted keys' entries wherever a replace/evict removes their tones.
- (P2) Enter and Space are TWO independent physical keys both mapped to
  button activation — a single-value held ref loses the first hold when
  the second activates (latch under ∞ Sustain). Hold maps must key by
  physical key (or pointer id), and keyup must release by physical key,
  not by focused element (auto-repeat fires keydown on whatever is
  focused, so a focus change mid-press moves the visible target).
- (P2 test infra) Component tests: wrap zustand mutations in act() or the
  DOM lags the store; the minimap keyboard spans NUM_KEYS=100 (midi
  9..108, 59 whites) — do not assume the standard 88/52 layout.
- (P3) The S5 harness chord is a slice of a midis array — extending the
  array (not the slice) is how new voice counts are added. Synth engine
  voice-count is NOT covered by these harnesses (Grand-only); probe the
  synth end-to-end with the __grandEngineDebug handles instead of a dynamic
  import (a dynamic import of the module URL can load a SECOND module
  instance — debug handles reach the app's real singletons).
- (P3 probe infra) A captured zustand getState() object goes stale after
  the next set() (state object is replaced) — re-call getState() per read
  in probes/tests.
- (P3) The synth master node carries user volume ÷ sounding-voice count
  (polyphonicMasterGain); runEngineSync's setMasterVolume used to overwrite
  any static init headroom, so voice-count staging must live IN the engine,
  recomputed on play/stop/expiry/volume — not as an init-time constant.

