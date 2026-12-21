import { MIDI_A0 } from '@/types';
import { RAILSBACK_A0_C8 } from '@/tuning/stretchTargets';

// ---------------------------------------------------------------------------
// Reference stretch presets (88 keys, A0 = MIDI 21 ... C8 = MIDI 108)
//
// Peterson curves transcribed from the parent repo's
// src/sharedSrc/src/instruments/default-instruments/piano/reference-stretches.ts
// (Source: Peterson 490-ST "Stretch File Data" tables). Cents were strings
// there; shipped here as numeric literals. Tables are VERBATIM — no A4
// normalization (e.g. SPNT A4 = +4.0¢ is the published value).
//
// Sub-A0 handling: NO plateau is baked into these tables —
// presetCentsForMidi() clamps the index, so sub-A0 keys (MIDI 9..20)
// naturally read A0's offset.
// ---------------------------------------------------------------------------

export type StretchPresetId =
  | 'none'
  | 'railsback'
  | 'petersonCngd'
  | 'petersonStgd'
  | 'petersonAvrg'
  | 'petersonSmgd'
  | 'petersonUprt'
  | 'petersonVert'
  | 'petersonCnsl'
  | 'petersonSpnt';

export interface StretchPreset {
  id: StretchPresetId;
  /** Display label, e.g. 'None', 'Railsback', 'Peterson CNGD'. */
  label: string;
  /** 88 values, index 0 = A0 (MIDI 21) ... index 87 = C8 (MIDI 108). */
  cents: readonly number[];
}

const STRETCH_CENTS_LENGTH = 88; // A0..C8

const NONE_A0_C8: readonly number[] = new Array(STRETCH_CENTS_LENGTH).fill(0);

// CNGD – Concert Grand
const PETERSON_CNGD_A0_C8: readonly number[] = [
  -6.5, -6.0, -5.5, -5.0, -4.6, -4.2, -3.8, -3.4,
  -3.1, -2.8, -2.5, -2.2, -1.9, -1.6, -1.4, -1.2,
  -1.0, -0.8, -0.6, -0.4, -0.3, -0.2, -0.1, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
  0.2, 0.3, 0.5, 0.7, 0.9, 1.2, 1.5, 1.8,
  2.2, 2.6, 3.0, 3.5, 4.0, 4.5, 5.1, 5.7,
  6.3, 7.0, 7.7, 8.4, 9.2, 10.0, 10.9, 11.8,
];

// STGD – Studio Grand
const PETERSON_STGD_A0_C8: readonly number[] = [
  -13.1, -11.9, -10.8, -9.8, -8.9, -8.1, -7.4, -6.8,
  -6.2, -5.6, -5.1, -4.6, -4.1, -3.6, -3.2, -2.8,
  -2.4, -2.0, -1.6, -1.4, -1.1, -0.8, -0.6, -0.4,
  -0.3, -0.2, -0.1, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8,
  1.1, 1.4, 1.7, 2.0, 2.4, 2.8, 3.2, 3.6,
  4.1, 4.6, 5.1, 5.6, 6.1, 6.7, 7.3, 8.1,
  8.9, 9.9, 11.0, 12.2, 13.5, 14.9, 16.5, 18.1,
];

// AVRG – Average
const PETERSON_AVRG_A0_C8: readonly number[] = [
  -20.5, -19.3, -18.1, -16.9, -15.7, -14.5, -13.3, -12.2,
  -11.2, -10.3, -9.5, -8.8, -8.1, -7.5, -6.9, -6.4,
  -5.9, -5.5, -5.1, -4.8, -4.5, -4.3, -4.1, -3.9,
  -3.8, -3.7, -3.6, -3.5, -3.5, -3.5, -3.4, -3.3,
  -3.2, -3.1, -3.0, -2.8, -2.6, -2.4, -2.2, -2.0,
  -1.8, -1.6, -1.4, -1.2, -1.0, -0.8, -0.6, -0.4,
  -0.2, 0.0, 0.0, 0.2, 0.4, 0.6, 0.8, 1.0,
  1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6,
  2.8, 3.1, 3.4, 3.8, 4.2, 4.7, 5.2, 5.8,
  6.4, 7.1, 7.8, 8.6, 9.5, 10.5, 11.6, 12.8,
  14.2, 15.8, 17.6, 19.6, 21.9, 24.5, 27.2, 29.9,
];

// SMGD – Small Grand
const PETERSON_SMGD_A0_C8: readonly number[] = [
  -20.0, -18.7, -17.5, -16.3, -15.2, -14.1, -13.1, -12.1,
  -11.2, -10.3, -9.5, -8.7, -8.0, -7.3, -6.6, -6.0,
  -5.4, -4.8, -4.3, -3.8, -3.3, -2.9, -2.5, -2.1,
  -1.8, -1.5, -1.2, -1.0, -0.8, -0.6, -0.4, -0.2,
  -0.1, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.1,
  0.2, 0.4, 0.6, 0.8, 1.1, 1.5, 2.0, 2.5,
  3.0, 3.6, 4.2, 4.9, 5.6, 6.4, 7.2, 8.1,
  9.0, 10.0, 11.0, 12.1, 13.2, 14.4, 15.6, 16.9,
  18.2, 19.6, 21.0, 22.5, 24.0, 25.6, 27.2, 28.8,
];

// UPRT – Upright
const PETERSON_UPRT_A0_C8: readonly number[] = [
  -24.1, -22.2, -20.5, -19.0, -17.6, -16.3, -15.1, -14.0,
  -13.0, -12.0, -11.1, -10.2, -9.4, -8.6, -7.9, -7.2,
  -6.6, -6.0, -5.5, -5.0, -4.6, -4.2, -3.8, -3.5,
  -3.5, -3.2, -2.9, -2.6, -2.3, -2.0, -1.8, -1.6,
  -1.4, -1.2, -1.0, -0.8, -0.6, -0.4, -0.2, 0.0,
  0.0, 0.0, 0.0, 0.0, 0.0, 0.2, 0.4, 0.6,
  0.9, 1.2, 1.5, 1.8, 2.1, 2.4, 2.8, 3.2,
  3.6, 4.0, 4.5, 5.0, 5.5, 6.0, 6.6, 7.2,
  7.8, 8.4, 9.0, 9.7, 10.4, 11.1, 11.8, 12.6,
  13.4, 14.2, 15.0, 15.9, 16.8, 17.7, 18.7, 19.7,
  20.8, 22.0, 23.3, 24.7, 26.2, 27.8, 29.5, 31.2,
];

// VERT – Vertical
const PETERSON_VERT_A0_C8: readonly number[] = [
  -24.0, -21.5, -19.3, -17.3, -15.5, -13.9, -12.5, -11.2,
  -10.0, -8.9, -7.9, -7.0, -6.2, -5.5, -4.9, -4.3,
  -3.8, -3.3, -2.9, -2.5, -2.2, -1.9, -1.6, -1.4,
  -1.2, -1.0, -0.9, -0.8, -0.7, -0.6, -0.5, -0.4,
  -0.3, -0.2, -0.1, 0.0, 0.0, 0.0, 0.0, 0.0,
  0.0, 0.1, 0.2, 0.4, 0.6, 0.8, 1.0, 1.2,
  1.4, 1.6, 1.8, 2.0, 2.2, 2.4, 2.6, 2.8,
  3.1, 3.4, 3.7, 4.0, 4.3, 4.6, 4.9, 5.2,
  5.5, 5.8, 6.2, 6.6, 7.0, 7.5, 8.0, 8.5,
  9.1, 9.7, 10.4, 11.2, 12.1, 13.1, 14.3, 15.6,
  17.0, 18.5, 20.1, 21.8, 23.6, 25.5, 27.6, 29.7,
];

// CNSL – Console
const PETERSON_CNSL_A0_C8: readonly number[] = [
  -29.7, -27.8, -26.0, -24.3, -22.7, -21.2, -19.8, -18.5,
  -17.3, -16.1, -15.0, -13.9, -12.9, -11.9, -11.0, -10.1,
  -9.3, -8.5, -7.8, -7.1, -6.4, -5.8, -5.2, -4.6,
  -4.1, -3.6, -3.1, -2.7, -2.3, -1.9, -1.6, -1.3,
  -1.0, -0.8, -0.6, -0.4, -0.3, -0.2, -0.1, 0.0,
  0.0, 0.0, 0.1, 0.2, 0.3, 0.4, 0.6, 0.8,
  1.1, 1.4, 1.7, 2.0, 2.4, 2.8, 3.2, 3.6,
  4.1, 4.6, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2,
  8.9, 9.6, 10.4, 11.2, 12.0, 12.8, 13.7, 14.6,
  15.5, 16.4, 17.3, 18.2, 19.2, 20.2, 21.3, 22.4,
  23.6, 24.9, 26.3, 27.8, 29.4, 31.1, 32.9, 34.7,
];

// SPNT – Spinet
const PETERSON_SPNT_A0_C8: readonly number[] = [
  -44.7, -41.5, -38.6, -35.9, -33.4, -31.1, -28.9, -26.9,
  -25.0, -23.2, -21.5, -19.9, -18.4, -17.1, -15.9, -14.8,
  -13.8, -12.9, -12.0, -11.2, -10.4, -9.7, -9.0, -8.4,
  -7.8, -7.2, -6.6, -6.0, -5.5, -5.0, -4.5, -4.0,
  -3.5, -3.0, -2.5, -2.0, -1.5, -1.0, -0.5, 0.0,
  0.0, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5,
  4.0, 4.5, 5.0, 5.5, 6.0, 6.5, 7.0, 7.5,
  8.0, 8.5, 9.0, 9.5, 10.0, 10.5, 11.0, 11.5,
  12.0, 12.6, 13.2, 13.8, 14.4, 15.1, 15.8, 16.5,
  17.3, 18.1, 19.0, 19.9, 20.9, 22.0, 23.2, 24.5,
  25.9, 27.4, 29.0, 30.7, 32.5, 34.4, 36.5, 38.6,
];

export const STRETCH_PRESETS: readonly StretchPreset[] = [
  { id: 'none', label: 'None', cents: NONE_A0_C8 },
  { id: 'railsback', label: 'Railsback', cents: RAILSBACK_A0_C8 },
  { id: 'petersonCngd', label: 'Peterson CNGD', cents: PETERSON_CNGD_A0_C8 },
  { id: 'petersonStgd', label: 'Peterson STGD', cents: PETERSON_STGD_A0_C8 },
  { id: 'petersonAvrg', label: 'Peterson AVRG', cents: PETERSON_AVRG_A0_C8 },
  { id: 'petersonSmgd', label: 'Peterson SMGD', cents: PETERSON_SMGD_A0_C8 },
  { id: 'petersonUprt', label: 'Peterson UPRT', cents: PETERSON_UPRT_A0_C8 },
  { id: 'petersonVert', label: 'Peterson VERT', cents: PETERSON_VERT_A0_C8 },
  { id: 'petersonCnsl', label: 'Peterson CNSL', cents: PETERSON_CNSL_A0_C8 },
  { id: 'petersonSpnt', label: 'Peterson SPNT', cents: PETERSON_SPNT_A0_C8 },
];

export function getStretchPreset(id: StretchPresetId): StretchPreset {
  const preset = STRETCH_PRESETS.find((p) => p.id === id);
  if (!preset) {
    throw new Error(`Unknown stretch preset: ${id}`);
  }
  return preset;
}

/** Offset (cents) for one MIDI note under a preset. Sub-A0 keys (MIDI 9..20)
 *  clamp to index 0 and read A0's offset — the tables carry no plateau; the
 *  index convention is `Math.max(0, midi - MIDI_A0)`. */
export function presetCentsForMidi(preset: StretchPreset, midi: number): number {
  return preset.cents[Math.max(0, midi - MIDI_A0)];
}
