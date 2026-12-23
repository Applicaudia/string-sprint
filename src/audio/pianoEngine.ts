// PianoEngine: the structural contract every fakepiano tone engine satisfies.
// Structural, not nominal — implementations do NOT declare `implements`;
// type compatibility at use sites is the seam (no ceremony, per M1 design).
//
// Contract notes (asymmetries the two engines accept on purpose):
// - `load()` failure contract: Synth's load (AudioContext creation) is
//   effectively infallible; Grand's load fetches ~3.6MB of wasm/bin/model and
//   CAN fail. Callers treat a rejected load as "engine unavailable": the
//   router reverts the store to the Synth engine and surfaces the error.
// - Sustain: `setSustain(on)` is engine-global. Grand maps it to the sustain
//   pedal (CC64). Synth sustain is per-tone via the `infiniteSustain` argument
//   of playTone (the store drives each tone's flag) — its setSustain is a
//   deliberate no-op. Safe because the app is monophonic today.
// - Tone expiry: both engines expire tones naturally and sync the store via
//   onToneExpired → stopNote (TD-UI-010). Synth computes its envelope-driven
//   expiry per tone; Grand estimates decay with a per-strike timer
//   (ToneExpiryMap — the vendored model has no voice-end signal). Asymmetry:
//   ∞ Sustain does NOT suppress Grand expiry — there it only holds dampers
//   (pedal); it cannot keep a physical string energized.
// - Engine handoff is a re-strike: Grand playTone sends KEY+HIT (a fresh
//   hammer strike) and its init resets voices, so a held note handed across
//   engines audibly re-attacks. Accepted and documented (m1-notes).
import type { ToneConfig } from '@/types';

export interface PianoEngine {
  /** Prepare the engine. Idempotent; MUST NOT throw for a working engine
   *  config — rejection means "unavailable" (router reverts to Synth). */
  load(): Promise<void>;
  /** `velocity` (1..127, default 64) is a Grand-engine concept: mapped to a
   *  calibrated hammer speed (blows table). Synth ignores it — engine
   *  asymmetry, deliberate. */
  playTone(midi: number, config: ToneConfig, infiniteSustain: boolean, velocity?: number): void;
  /** The strike identity this engine last played for `midi` (config.strike),
   *  or undefined if the tone is not active. The router re-triggers when the
   *  store's strike id for a note changes even though the note is already
   *  sounding (pedal-swallowed release + harder re-strike). */
  toneStrikeId(midi: number): number | undefined;
  stopTone(midi: number): void;
  /** Engine-global sustain (see contract note — Synth: no-op). */
  setSustain(on: boolean): void;
  setMasterVolume(volume: number): void;
  isToneActive(midi: number): boolean;
  activeToneKeys(): number[];
  dispose(): void;
}
