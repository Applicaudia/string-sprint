import { describe, it, expect } from 'vitest';
import {
  STRETCH_PRESETS,
  getStretchPreset,
  presetCentsForMidi,
  type StretchPresetId,
} from '@/tuning/referenceStretches';
import { RAILSBACK_A0_C8 } from '@/tuning/stretchTargets';

const ALL_IDS: StretchPresetId[] = [
  'none',
  'railsback',
  'petersonCngd',
  'petersonStgd',
  'petersonAvrg',
  'petersonSmgd',
  'petersonUprt',
  'petersonVert',
  'petersonCnsl',
  'petersonSpnt',
];

// cents table index 0 = A0 (MIDI 21), so MIDI 69 (A4) = index 48
const A4_IDX = 69 - 21;
const C8_IDX = 108 - 21;

describe('STRETCH_PRESETS', () => {
  it('contains the 10 presets in contract order', () => {
    expect(STRETCH_PRESETS.map((p) => p.id)).toEqual(ALL_IDS);
  });

  it('uses the expected labels', () => {
    expect(STRETCH_PRESETS.map((p) => p.label)).toEqual([
      'None',
      'Railsback',
      'Peterson CNGD',
      'Peterson STGD',
      'Peterson AVRG',
      'Peterson SMGD',
      'Peterson UPRT',
      'Peterson VERT',
      'Peterson CNSL',
      'Peterson SPNT',
    ]);
  });

  it('every preset has an 88-value cents table (A0..C8)', () => {
    for (const p of STRETCH_PRESETS) {
      expect(p.cents, p.id).toHaveLength(88);
      expect(p.cents.every((v) => Number.isFinite(v)), p.id).toBe(true);
    }
  });

  it('None preset is all zeros', () => {
    const none = getStretchPreset('none');
    expect(none.cents.every((v) => v === 0)).toBe(true);
  });
});

describe('Peterson anchors (verbatim tables, no A4 normalization)', () => {
  it('CNGD anchors A0=-6.5, A4=0, C8=11.8', () => {
    const c = getStretchPreset('petersonCngd').cents;
    expect(c[0]).toBe(-6.5);
    expect(c[A4_IDX]).toBe(0);
    expect(c[C8_IDX]).toBe(11.8);
  });

  it('SPNT anchors A0=-44.7, A4=+4.0, C8=38.6', () => {
    const c = getStretchPreset('petersonSpnt').cents;
    expect(c[0]).toBe(-44.7);
    expect(c[A4_IDX]).toBe(4.0);
    expect(c[C8_IDX]).toBe(38.6);
  });

  it('Railsback endpoints A0=-30.0, C8=+13.5', () => {
    const c = getStretchPreset('railsback').cents;
    expect(c[0]).toBe(-30.0);
    expect(c[C8_IDX]).toBe(13.5);
  });

  it('verbatim tables survive transcription (spot checks against published values)', () => {
    // Spot-check additional published values to catch transcription drift.
    const stgd = getStretchPreset('petersonStgd').cents;
    expect(stgd[0]).toBe(-13.1);
    expect(stgd[C8_IDX]).toBe(18.1);
    const uprt = getStretchPreset('petersonUprt').cents;
    expect(uprt[0]).toBe(-24.1);
    expect(uprt[A4_IDX]).toBe(0.9);
    const cnsl = getStretchPreset('petersonCnsl').cents;
    expect(cnsl[0]).toBe(-29.7);
    expect(cnsl[C8_IDX]).toBe(34.7);
  });
});

describe('getStretchPreset', () => {
  it('round-trips every preset id', () => {
    for (const id of ALL_IDS) {
      const preset = getStretchPreset(id);
      expect(preset.id).toBe(id);
      expect(STRETCH_PRESETS).toContain(preset);
    }
  });

  it('throws on an unknown id', () => {
    expect(() => getStretchPreset('nope' as StretchPresetId)).toThrow();
  });
});

describe('presetCentsForMidi', () => {
  it('maps midi to table index (A4 = 48, C8 = 87)', () => {
    const cngd = getStretchPreset('petersonCngd');
    expect(presetCentsForMidi(cngd, 21)).toBe(-6.5);
    expect(presetCentsForMidi(cngd, 69)).toBe(0);
    expect(presetCentsForMidi(cngd, 108)).toBe(11.8); // index 87
  });

  it("clamps sub-A0 midi (9, 20) to A0's offset", () => {
    const spnt = getStretchPreset('petersonSpnt');
    const a0 = spnt.cents[0];
    expect(a0).toBe(-44.7);
    expect(presetCentsForMidi(spnt, 9)).toBe(a0);
    expect(presetCentsForMidi(spnt, 20)).toBe(a0);
  });
});

describe('Railsback table sharing', () => {
  it('railsback preset is the same table instance as stretchTargets (no copy drift)', () => {
    expect(getStretchPreset('railsback').cents).toBe(RAILSBACK_A0_C8);
  });
});
