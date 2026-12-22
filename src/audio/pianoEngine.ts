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
// - Tone expiry: Synth expires tones naturally (onToneExpired → store sync).
//   Grand tones decay physically but the engine's active set never clears
//   them — an accepted M1 gap (keyboard highlight may linger; M3 revisits).
// - Engine handoff is a re-strike: Grand playTone sends KEY+HIT (a fresh
//   hammer strike) and its init resets voices, so a held note handed across
//   engines audibly re-attacks. Accepted and documented (m1-notes).
import type { ToneConfig } from '@/types';

export interface PianoEngine {
  /** Prepare the engine. Idempotent; MUST NOT throw for a working engine
   *  config — rejection means "unavailable" (router reverts to Synth). */
  load(): Promise<void>;
  playTone(midi: number, config: ToneConfig, infiniteSustain: boolean): void;
  stopTone(midi: number): void;
  /** Engine-global sustain (see contract note — Synth: no-op). */
  setSustain(on: boolean): void;
  setMasterVolume(volume: number): void;
  isToneActive(midi: number): boolean;
  activeToneKeys(): number[];
  dispose(): void;
}
