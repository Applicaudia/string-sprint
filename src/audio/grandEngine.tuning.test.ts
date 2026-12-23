import { describe, it, expect } from 'vitest';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { tuningCentsRows, fittedTuningCents } from '@/audio/grandEngine';
import { MIDI_A0, MIDI_C8 } from '@/types';

// TD-UI-040: fitted tuning extraction + interpolation. The vendored table is
// SPARSE (~50 rows over 21..108) and the engine plays the piecewise-linear
// interpolation (voicing.mjs `interp`), so the mirror must interpolate too —
// pinned against the real vendored model.json.

/** Independent copy of voicing.mjs `interp` (x, rows, column 1). */
function vendoredInterp(x: number, pts: number[][]): number {
  let j = 1;
  while (j < pts.length - 1 && x > pts[j][0]) j++;
  const p = pts[j - 1];
  const r = pts[j];
  return p[1] + (r[1] - p[1]) * Math.min(1, Math.max(0, (x - p[0]) / (r[0] - p[0])));
}

describe('tuningCentsRows', () => {
  it('extracts [midi, cents] within the 88 grand keys, sorted ascending', () => {
    const rows = tuningCentsRows({
      tuning: [
        [60, 3.2, 1.0],
        [MIDI_A0, -28.3, 1.5],
        [MIDI_C8, 12.5, 0.8],
      ],
    });
    expect(rows).toEqual([
      [MIDI_A0, -28.3],
      [60, 3.2],
      [MIDI_C8, 12.5],
    ]);
  });

  it('drops out-of-range, malformed, and non-numeric rows', () => {
    const rows = tuningCentsRows({
      tuning: [
        [20, -5],
        [109, 5],
        [61],
        ['62', 3],
        [63, '4'],
        'junk',
      ],
    });
    expect(rows).toEqual([]);
  });

  it('missing/absent tuning field yields empty rows', () => {
    expect(tuningCentsRows({})).toEqual([]);
    expect(tuningCentsRows({ tuning: null })).toEqual([]);
  });
});

describe('fittedTuningCents (vendored interp mirror)', () => {
  const rows: [number, number][] = [
    [21, -28],
    [45, -10],
    [88, 25],
    [108, 40],
  ];

  it('returns row values at table midis', () => {
    expect(fittedTuningCents(rows, 21)).toBe(-28);
    expect(fittedTuningCents(rows, 88)).toBe(25);
  });

  it('interpolates between rows and clamps outside the table', () => {
    expect(fittedTuningCents(rows, 66)).toBeCloseTo(-10 + (25 - -10) * (21 / 43), 10);
    expect(fittedTuningCents(rows, 20)).toBe(-28); // below first → clamped
    expect(fittedTuningCents(rows, 109)).toBe(40); // above last → clamped
  });

  it('empty/single-row tables degrade gracefully', () => {
    expect(fittedTuningCents([], 60)).toBe(0);
    expect(fittedTuningCents([[60, 5]], 60)).toBe(5);
    expect(fittedTuningCents([[60, 5]], 21)).toBe(5);
  });
});

describe('golden vs the real vendored model.json (TD-UI-040)', () => {
  it('fittedTuningCents matches the vendored interp on every grand midi', async () => {
    const raw = JSON.parse(
      await readFile(resolve(import.meta.dirname, '../../src/vendor/grand/src/audio/model.json'), 'utf8'),
    ) as { tuning?: unknown };
    const tuning = (Array.isArray(raw.tuning) ? raw.tuning : []) as number[][];
    expect(tuning.length).toBeGreaterThan(0); // the fixture really loaded
    const rows = tuningCentsRows(raw);
    for (let midi = MIDI_A0; midi <= MIDI_C8; midi++) {
      expect(fittedTuningCents(rows, midi)).toBeCloseTo(vendoredInterp(midi, tuning), 10);
    }
  });

  it('sparse-table midis actually interpolate (regression: exact-row lookup showed ET)', async () => {
    const raw = JSON.parse(
      await readFile(resolve(import.meta.dirname, '../../src/vendor/grand/src/audio/model.json'), 'utf8'),
    ) as { tuning?: unknown };
    const tuning = (Array.isArray(raw.tuning) ? raw.tuning : []) as number[][];
    const tableMidis = new Set(tuning.map(([m]) => m));
    // A midi absent from the table must NOT equal any row value — it plays
    // the interpolated cents (this is the 1🔴 the interpolation fix kills).
    for (const midi of [58, 61, 67, 79, 92, 107]) {
      if (tableMidis.has(midi)) continue;
      const fitted = fittedTuningCents(tuningCentsRows(raw), midi);
      expect(fitted).not.toBe(0);
      expect(fitted).toBeCloseTo(vendoredInterp(midi, tuning), 10);
    }
  });
});
