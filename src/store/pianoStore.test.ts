import { describe, it, expect, beforeEach } from 'vitest';
import { MIDI_LOWEST, MIDI_A0, MIDI_C8, NUM_KEYS, PIANO_PROFILE_NAMES, PianoKey } from '@/types';
import { usePianoStore } from './pianoStore';
import { usePTAStore } from './ptaStore';
import { PIANO_B_PROFILES } from '@/bCoefficients/profiles';
import { keyIndexOf } from '@/model/pianoNotes';
import { getStretchPreset } from '@/tuning/referenceStretches';

describe('usePianoStore sub-A0 keys', () => {
  beforeEach(() => {
    usePianoStore.getState().stopTuningSim();
    usePianoStore.getState().resetTuning();
    usePianoStore.getState().stopAll();
    usePianoStore.getState().setUseCustomProfile(false);
    usePianoStore.getState().setProfile(PIANO_PROFILE_NAMES.UPRIGHT);
  });

  it('default state has NUM_KEYS keys starting at MIDI_LOWEST', () => {
    const { keys } = usePianoStore.getState();
    expect(keys).toHaveLength(NUM_KEYS);
    expect(keys[0].midiNote).toBe(MIDI_LOWEST);
    expect(keys[0].name).toBe('A-1');
  });

  it('plays a sub-A0 note (MIDI 9 → A-1, 13.75 Hz, plateau B)', () => {
    usePianoStore.getState().playNote(MIDI_LOWEST);
    const { activeTones } = usePianoStore.getState();
    expect(activeTones.size).toBe(1);
    const tone = activeTones.get(MIDI_LOWEST)!;
    expect(tone.frequency).toBeCloseTo(13.75, 2);
    // Plateau B = the profile's A0 value
    expect(tone.B).toBe(PIANO_B_PROFILES[PIANO_PROFILE_NAMES.UPRIGHT][keyIndexOf(MIDI_A0)]);
  });

  it('plays MIDI 20 (boundary just below A0)', () => {
    usePianoStore.getState().playNote(20);
    expect(usePianoStore.getState().activeTones.has(20)).toBe(true);
  });

  it('setCentsOffset addresses sub-A0 keys', () => {
    usePianoStore.getState().setCentsOffset(MIDI_LOWEST, 12.3);
    const { keys } = usePianoStore.getState();
    expect(keys[keyIndexOf(MIDI_LOWEST)].centsOffset).toBe(12.3);
  });

  it('commitNote commits sub-A0 keys in the tuning sim', () => {
    usePianoStore.getState().startTuningSim();
    usePianoStore.getState().commitNote(MIDI_LOWEST);
    const { tuningSimCompleted, tuningSimUserCommits } = usePianoStore.getState();
    expect(tuningSimCompleted.has(MIDI_LOWEST)).toBe(true);
    expect(tuningSimUserCommits.has(MIDI_LOWEST)).toBe(true);
  });
});

describe('usePTAStore sample truth values', () => {
  it('samples read the profile slot matching each MIDI note', () => {
    usePTAStore.getState().startPTAMode();
    const samples = usePTAStore.getState().ptaState.samples;
    const upright = PIANO_B_PROFILES[PIANO_PROFILE_NAMES.UPRIGHT];
    for (const s of samples) {
      expect(s.trueB).toBe(upright[keyIndexOf(s.midi)]);
    }
    // A1 (MIDI 33) must read the A1 slot, not a 12-off neighbor
    const a1 = samples.find((s) => s.midi === 33)!;
    expect(a1.trueB).toBe(upright[keyIndexOf(33)]);
    usePTAStore.getState().stopPTAMode();
  });
});

describe('usePianoStore infinite sustain semantics', () => {
  beforeEach(() => {
    usePianoStore.getState().stopAll();
    usePianoStore.getState().setInfiniteSustain(false);
  });

  it('keeps physically-held notes sounding when the pedal lifts; releaseNote then removes them', () => {
    usePianoStore.getState().setInfiniteSustain(true);
    usePianoStore.getState().playNote(69, undefined, { physical: true });
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true);

    // Codex M3 fix: the key is still physically held — lifting the pedal must
    // NOT cut it (real piano: damper only falls when the key is released).
    usePianoStore.getState().setInfiniteSustain(false);
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true);
    expect(usePianoStore.getState().infiniteSustain).toBe(false);

    usePianoStore.getState().releaseNote(69);
    expect(usePianoStore.getState().activeTones.has(69)).toBe(false);
  });

  it('defers a key released while the pedal is down; pedal lift releases it', () => {
    usePianoStore.getState().setInfiniteSustain(true);
    usePianoStore.getState().playNote(69, undefined, { physical: true });
    usePianoStore.getState().releaseNote(69);
    // Pedal down: the release is deferred, the tone keeps sounding.
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true);
    expect(usePianoStore.getState().pedalDeferred.has(69)).toBe(true);

    usePianoStore.getState().setInfiniteSustain(false);
    expect(usePianoStore.getState().activeTones.has(69)).toBe(false);
    expect(usePianoStore.getState().pedalDeferred.size).toBe(0);
  });

  it('re-striking a deferred key while the pedal is down clears its stale deferral (Codex HIGH 2)', () => {
    usePianoStore.getState().setInfiniteSustain(true);
    usePianoStore.getState().playNote(69, undefined, { physical: true });
    usePianoStore.getState().releaseNote(69); // deferred
    // Re-strike, keep holding — must not inherit the previous press's deferral.
    usePianoStore.getState().playNote(69, 90, { physical: true });
    expect(usePianoStore.getState().pedalDeferred.has(69)).toBe(false);
    expect(usePianoStore.getState().heldKeys.has(69)).toBe(true);

    usePianoStore.getState().setInfiniteSustain(false); // pedal up
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true); // still held
  });

  it('programmatic playNote never acquires held-key ownership (jog-wheel drone regression, Codex HIGH 3)', () => {
    usePianoStore.getState().setInfiniteSustain(true);
    usePianoStore.getState().playNote(69); // no { physical: true } — jog-wheel style retrigger
    expect(usePianoStore.getState().heldKeys.has(69)).toBe(false);

    usePianoStore.getState().setInfiniteSustain(false); // pedal/checkbox off
    // The programmatic tone is released with the pedal — no infinite drone.
    expect(usePianoStore.getState().activeTones.has(69)).toBe(false);
  });

  it('preserves actively decaying notes started with normal decay when toggling sustain mode', () => {
    usePianoStore.getState().setInfiniteSustain(false);
    usePianoStore.getState().playNote(69);
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true);

    usePianoStore.getState().setInfiniteSustain(true);
    usePianoStore.getState().setInfiniteSustain(false);
    // Note started under normal decay should still be in activeTones decaying naturally
    expect(usePianoStore.getState().activeTones.has(69)).toBe(true);
  });

  it('preserves dedicated tones with manualPartials and explicit infiniteSustain when global mode is disabled', () => {
    usePianoStore.getState().playCustomTone(9999, {
      frequency: 110,
      B: 0,
      centsOffset: 0,
      numPartials: 6,
      sustainDuration: 2.0,
      infiniteSustain: true,
      manualPartials: [{ freq: 110, amp: 1 }],
    });

    expect(usePianoStore.getState().activeTones.has(9999)).toBe(true);

    usePianoStore.getState().setInfiniteSustain(false);
    expect(usePianoStore.getState().activeTones.has(9999)).toBe(true);
  });
});

describe('usePianoStore stretch presets', () => {
  // Contract anchors: Peterson CNGD A0/A4/C8 = -6.5/0/11.8, SPNT = -44.7/4.0/38.6.
  beforeEach(() => {
    usePianoStore.getState().stopTuningSim();
    usePianoStore.getState().resetTuning();
    usePianoStore.getState().stopAll();
    usePianoStore.getState().setUseCustomProfile(false);
    usePianoStore.getState().setProfile(PIANO_PROFILE_NAMES.UPRIGHT);
    usePianoStore.getState().setReferenceFreq(440);
    usePianoStore.getState().resetSweepTake();
  });

  const offsetAt = (midi: number) =>
    usePianoStore.getState().keys[keyIndexOf(midi)].centsOffset;

  // CNGD table copied verbatim from src/tuning/referenceStretches.ts — an
  // explicit expectation, NOT the store's lookup formula re-derived (a
  // mirrored formula would pass even if the clamp semantics were wrong).
  const CNGD_EXPECTED: readonly number[] = [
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

  // Compares keys positionally against an explicit 100-value sequence:
  // keys are generated ascending from MIDI 9, so key i maps to sequence
  // slot i — no re-derivation of the store's clamp formula here.
  const expectAllKeysMatchTable = (expected88: readonly number[]) => {
    const { keys } = usePianoStore.getState();
    expect(keys).toHaveLength(NUM_KEYS);
    const expected = [...Array(12).fill(expected88[0]), ...expected88];
    for (let i = 0; i < keys.length; i++) {
      expect(keys[i].centsOffset).toBeCloseTo(expected[i], 6);
    }
  };

  it('defaults appliedStretchPreset to none with zero offsets', () => {
    expect(usePianoStore.getState().appliedStretchPreset).toBe('none');
  });

  it('applyStretchPreset writes CNGD anchor offsets (A0/A4/C8)', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    expect(offsetAt(MIDI_A0)).toBeCloseTo(-6.5, 6);
    expect(offsetAt(69)).toBeCloseTo(0, 6);
    expect(offsetAt(MIDI_C8)).toBeCloseTo(11.8, 6);
    expect(usePianoStore.getState().appliedStretchPreset).toBe('petersonCngd');
  });

  it('applyStretchPreset writes documented CNGD values at explicit MIDI points', () => {
    // Values asserted against the published CNGD table, not against
    // preset.cents — a mirrored formula would pass even if the clamp
    // semantics were wrong. midi 9/20 are sub-A0 and must read A0's -6.5;
    // midi 29 (index 8) = -3.1, A1 (33) = -1.9; A2..A4 sit in the flat
    // zero region; C8 = 11.8.
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    expect(offsetAt(9)).toBeCloseTo(-6.5, 6);
    expect(offsetAt(20)).toBeCloseTo(-6.5, 6);
    expect(offsetAt(21)).toBeCloseTo(-6.5, 6);
    expect(offsetAt(29)).toBeCloseTo(-3.1, 6);
    expect(offsetAt(33)).toBeCloseTo(-1.9, 6);
    expect(offsetAt(45)).toBeCloseTo(0.0, 6);
    expect(offsetAt(57)).toBeCloseTo(0.0, 6);
    expect(offsetAt(69)).toBeCloseTo(0.0, 6);
    expect(offsetAt(108)).toBeCloseTo(11.8, 6);
  });

  it('applyStretchPreset writes SPNT anchor offsets (A0/A4/C8)', () => {
    usePianoStore.getState().applyStretchPreset('petersonSpnt');
    expect(offsetAt(MIDI_A0)).toBeCloseTo(-44.7, 6);
    expect(offsetAt(69)).toBeCloseTo(4.0, 6);
    expect(offsetAt(MIDI_C8)).toBeCloseTo(38.6, 6);
    expect(usePianoStore.getState().appliedStretchPreset).toBe('petersonSpnt');
  });

  it('sub-A0 keys clamp to the A0 offset (no plateau arrays)', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    const a0Offset = offsetAt(MIDI_A0);
    for (let midi = MIDI_LOWEST; midi < MIDI_A0; midi++) {
      expect(offsetAt(midi)).toBeCloseTo(a0Offset, 6);
    }
  });

  it('every key matches the preset table after apply', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    expectAllKeysMatchTable(CNGD_EXPECTED);
  });

  it("applying 'none' clears all offsets", () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    usePianoStore.getState().applyStretchPreset('none');
    expect(usePianoStore.getState().appliedStretchPreset).toBe('none');
    for (const k of usePianoStore.getState().keys) {
      expect(k.centsOffset).toBe(0);
    }
  });

  it('preset A → B → A does not cumulate offsets', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    usePianoStore.getState().applyStretchPreset('petersonSpnt');
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    expectAllKeysMatchTable(CNGD_EXPECTED);
    expect(usePianoStore.getState().appliedStretchPreset).toBe('petersonCngd');
  });

  it('re-applying the same id rewrites offsets after a manual edit', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    usePianoStore.getState().setCentsOffset(60, 99);
    expect(offsetAt(60)).toBe(99);
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    expect(offsetAt(60)).toBeCloseTo(getStretchPreset('petersonCngd').cents[60 - MIDI_A0], 6);
    expectAllKeysMatchTable(CNGD_EXPECTED);
  });

  it.each(['countdown', 'holding', 'gapping'] as const)(
    'applyStretchPreset is a no-op during sweep phase %s',
    (phase) => {
      usePianoStore.getState().setSweepTakeState({ phase, midi: 60, noteIndex: 0 });
      const keysBefore = usePianoStore.getState().keys;
      usePianoStore.getState().applyStretchPreset('petersonCngd');
      const after = usePianoStore.getState();
      expect(after.keys).toBe(keysBefore);
      expect(after.appliedStretchPreset).toBe('none');
      usePianoStore.getState().resetSweepTake();
    },
  );

  it('applyStretchPreset is a no-op while the tuning sim is active', () => {
    usePianoStore.getState().startTuningSim();
    const { keys: keysBefore, tuningSimPhase } = usePianoStore.getState();
    expect(tuningSimPhase).toBe('playing');
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    const after = usePianoStore.getState();
    expect(after.keys).toBe(keysBefore);
    expect(after.appliedStretchPreset).toBe('none');
  });

  it('applyStretchPreset is a no-op while tuning sim results are revealed', () => {
    usePianoStore.getState().startTuningSim();
    usePianoStore.getState().revealResults();
    expect(usePianoStore.getState().tuningSimPhase).toBe('revealed');
    const keysBefore = usePianoStore.getState().keys;
    usePianoStore.getState().applyStretchPreset('petersonSpnt');
    const after = usePianoStore.getState();
    expect(after.keys).toBe(keysBefore);
    expect(after.appliedStretchPreset).toBe('none');
  });

  it('stopTuningSim zeroes offsets and resets the preset field', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    usePianoStore.getState().startTuningSim();
    // startTuningSim randomizes offsets, so the label must clear immediately,
    // not only after the sim stops.
    expect(usePianoStore.getState().appliedStretchPreset).toBe('none');
    usePianoStore.getState().stopTuningSim();
    expect(usePianoStore.getState().appliedStretchPreset).toBe('none');
    for (const k of usePianoStore.getState().keys) {
      expect(k.centsOffset).toBe(0);
    }
  });

  it('resetTuning zeroes offsets and resets the preset field', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    usePianoStore.getState().resetTuning();
    expect(usePianoStore.getState().appliedStretchPreset).toBe('none');
    for (const k of usePianoStore.getState().keys) {
      expect(k.centsOffset).toBe(0);
    }
  });

  it('applyStretchPreset touches only centsOffset on each key', () => {
    const otherFields = (k: PianoKey) => ({
      midiNote: k.midiNote,
      name: k.name,
      isBlack: k.isBlack,
      fundamentalFreq: k.fundamentalFreq,
      B: k.B,
    });
    const before = usePianoStore.getState().keys.map(otherFields);
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    const after = usePianoStore.getState().keys;
    expect(after).toHaveLength(before.length);
    for (let i = 0; i < after.length; i++) {
      expect(otherFields(after[i])).toEqual(before[i]);
    }
  });

  it('offsets survive setReferenceFreq after a preset apply', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    const offsetsBefore = usePianoStore.getState().keys.map((k) => k.centsOffset);
    usePianoStore.getState().setReferenceFreq(432);
    const after = usePianoStore.getState().keys.map((k) => k.centsOffset);
    expect(after).toEqual(offsetsBefore);
    expect(usePianoStore.getState().appliedStretchPreset).toBe('petersonCngd');
  });

  it('offsets survive a profile change after a preset apply', () => {
    usePianoStore.getState().applyStretchPreset('petersonCngd');
    const offsetsBefore = usePianoStore.getState().keys.map((k) => k.centsOffset);
    usePianoStore.getState().setProfile(PIANO_PROFILE_NAMES.CONCERT_GRAND);
    const after = usePianoStore.getState().keys.map((k) => k.centsOffset);
    expect(after).toEqual(offsetsBefore);
    expect(usePianoStore.getState().appliedStretchPreset).toBe('petersonCngd');
  });
});
