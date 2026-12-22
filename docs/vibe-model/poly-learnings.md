# poly-learnings — durable lessons from the polyphony epic

- (P1) `ToneConfig.strike` doubles as the "oldest still-sounding" eviction
  order — monotonic module-level seq already exists in pianoStore.ts; no
  extra ordering state needed.
- (P1) Ghost-key bug shape: whole-map tone replaces (playNote mono,
  playCustomTone) never cleaned `heldKeys`/`pedalDeferred` for evicted
  keys. Latent under mono, audible under poly (stale pedalDeferred entry
  cuts an unrelated later tone at the same key on pedal-up). Fix: clean
  evicted keys' entries wherever a replace/evict removes their tones.
