import { describe, it, expect } from 'vitest';
import { polyphonicMasterGain } from './audioEngine';

// Codex poly review P1 fix: the synth master node gain is staged by the
// sounding-voice count so a polyphonic chord sums to ~the single-voice
// level instead of N × (hard clipping — poisoned tuning measurements).

describe('polyphonicMasterGain', () => {
  it('mono is unchanged: volume / 1 = volume (both for 0 and 1 voices)', () => {
    expect(polyphonicMasterGain(0.5, 0)).toBe(0.5);
    expect(polyphonicMasterGain(0.5, 1)).toBe(0.5);
    expect(polyphonicMasterGain(1, 1)).toBe(1);
  });

  it('divides by the sounding-voice count', () => {
    expect(polyphonicMasterGain(0.8, 2)).toBeCloseTo(0.4);
    expect(polyphonicMasterGain(0.8, 16)).toBeCloseTo(0.05);
  });

  it('bounds the chord sum: count × gain ≈ volume for any count', () => {
    for (const count of [2, 4, 8, 16, 32]) {
      expect(count * polyphonicMasterGain(0.6, count)).toBeCloseTo(0.6);
    }
  });
});
