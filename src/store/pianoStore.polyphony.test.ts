import { describe, it, expect, beforeEach } from 'vitest';
import { AUDIO_CONFIG, ToneConfig } from '@/types';
import { usePianoStore } from './pianoStore';

// Epic: Optional Polyphony (docs/archive/plans/plan-for-polyphony.md) — P1 store core.
// Multi-key test matrix: N-key strike, re-strike identity across 2 keys,
// cap eviction order, pedal-defer with N keys, ghost invariant, engine
// switch filter with N tones.

const KEYS = [60, 62, 64, 65, 67, 69, 71, 72];

const CUSTOM_TONE: ToneConfig = {
  frequency: 440,
  B: 0,
  centsOffset: 0,
  numPartials: 6,
  sustainDuration: 2.0,
};

function state() {
  return usePianoStore.getState();
}

/** Physical strike (pointer/computer-key/MIDI style) by default. */
function play(midi: number, physical = true, velocity = 80) {
  usePianoStore.getState().playNote(midi, velocity, { physical });
}

/** Strike `count` distinct keys starting at `start`, in order. */
function strikeRange(start: number, count: number, physical = true) {
  for (let i = 0; i < count; i++) play(start + i, physical);
}

beforeEach(() => {
  const s = state();
  s.stopAll();
  s.setInfiniteSustain(false);
  s.setPolyphonic(false);
  if (s.engine !== 'synth') s.setEngine('synth');
});

describe('polyphony flag OFF (mono behavior preserved)', () => {
  it('playNote remains whole-map replace', () => {
    play(60);
    play(62);
    const { activeTones } = state();
    expect(activeTones.size).toBe(1);
    expect(activeTones.has(62)).toBe(true);
    expect(activeTones.has(60)).toBe(false);
  });

  it('toggling OFF keeps additive tones sounding; next playNote mono-replaces', () => {
    state().setPolyphonic(true);
    play(60);
    play(62);
    expect(state().activeTones.size).toBe(2);

    state().setPolyphonic(false);
    // Toggle OFF never cuts sounding tones.
    expect(state().activeTones.size).toBe(2);

    play(64);
    const { activeTones, heldKeys, pedalDeferred } = state();
    expect(activeTones.size).toBe(1);
    expect(activeTones.has(64)).toBe(true);
    // Ghost invariant: the replaced keys' bookkeeping went with their tones.
    expect([...heldKeys]).toEqual([64]);
    expect(pedalDeferred.size).toBe(0);
  });
});

describe('polyphony flag ON (additive core)', () => {
  it('flag ON does not cut the sounding mono tone until the next strike', () => {
    play(60);
    state().setPolyphonic(true);
    expect(state().activeTones.size).toBe(1);
    expect(state().activeTones.has(60)).toBe(true);
  });

  it('N-key strike: every key sounds', () => {
    state().setPolyphonic(true);
    KEYS.forEach((k) => play(k));
    const { activeTones } = state();
    expect(activeTones.size).toBe(KEYS.length);
    for (const k of KEYS) expect(activeTones.has(k)).toBe(true);
  });

  it('re-strike identity across 2 keys: replaces the tone, evicts nothing', () => {
    state().setPolyphonic(true);
    play(60);
    play(62);
    const firstStrike = state().activeTones.get(60)!.strike;
    const secondStrike = state().activeTones.get(62)!.strike;

    play(60, true, 100); // harder re-strike of a sounding key
    const { activeTones } = state();
    expect(activeTones.size).toBe(2);
    expect(activeTones.get(60)!.strike).toBeGreaterThan(firstStrike!);
    expect(activeTones.get(62)!.strike).toBe(secondStrike);
  });

  it(`cap: oldest still-sounding evicted, size stays at ${AUDIO_CONFIG.MAX_POLYPHONY}`, () => {
    state().setPolyphonic(true);
    const cap = AUDIO_CONFIG.MAX_POLYPHONY;
    strikeRange(48, cap + 1); // 17 strikes: 48..64
    const { activeTones } = state();
    expect(activeTones.size).toBe(cap);
    expect(activeTones.has(48)).toBe(false); // oldest evicted
    expect(activeTones.has(49)).toBe(true);
    expect(activeTones.has(64)).toBe(true); // newest kept
  });

  it('re-strike at cap evicts nothing', () => {
    state().setPolyphonic(true);
    const cap = AUDIO_CONFIG.MAX_POLYPHONY;
    strikeRange(48, cap);
    const before = state().activeTones.get(48)!.strike;
    play(48, true, 100);
    const { activeTones } = state();
    expect(activeTones.size).toBe(cap);
    expect(activeTones.get(48)!.strike).toBeGreaterThan(before!);
  });

  it('programmatic strike is additive and never latches heldKeys', () => {
    state().setPolyphonic(true);
    play(60, false); // jog-wheel-style programmatic strike
    play(62); // physical
    const { activeTones, heldKeys } = state();
    expect(activeTones.size).toBe(2);
    expect(heldKeys.has(62)).toBe(true);
    expect(heldKeys.has(60)).toBe(false);
  });

  it('jog-style per-key stop+play re-strike leaves other tones untouched', () => {
    state().setPolyphonic(true);
    play(60);
    play(62);
    state().stopNote(60);
    play(60, false); // deferred jog retrigger (programmatic)
    const { activeTones } = state();
    expect(activeTones.size).toBe(2);
    expect(activeTones.has(60)).toBe(true);
    expect(activeTones.has(62)).toBe(true);
  });
});

describe('polyphony + sustain pedal', () => {
  it('pedal-defer with N keys: all defer under the pedal, all cut on pedal-up', () => {
    state().setPolyphonic(true);
    state().setInfiniteSustain(true);
    KEYS.forEach((k) => play(k));
    KEYS.forEach((k) => state().releaseNote(k));
    const { activeTones, pedalDeferred, heldKeys } = state();
    expect(activeTones.size).toBe(KEYS.length);
    expect(pedalDeferred.size).toBe(KEYS.length);
    expect(heldKeys.size).toBe(0);

    state().setInfiniteSustain(false);
    expect(state().activeTones.size).toBe(0);
    expect(state().pedalDeferred.size).toBe(0);
  });

  it('poly eviction cleans the evicted key bookkeeping (ghost invariant)', () => {
    state().setPolyphonic(true);
    state().setInfiniteSustain(true);
    play(40); // outside the strike range below — genuinely the oldest
    state().releaseNote(40); // deferred under pedal, still sounding
    expect(state().pedalDeferred.has(40)).toBe(true);

    // Strike up to the cap: 40 (oldest still-sounding) gets evicted.
    strikeRange(48, AUDIO_CONFIG.MAX_POLYPHONY);
    const { activeTones, pedalDeferred, heldKeys } = state();
    expect(activeTones.size).toBe(AUDIO_CONFIG.MAX_POLYPHONY);
    expect(activeTones.has(40)).toBe(false);
    // Ghost invariant: nothing left to release — the stale entries are gone.
    expect(pedalDeferred.has(40)).toBe(false);
    expect(heldKeys.has(40)).toBe(false);

    state().setInfiniteSustain(false);
    // Pedal-up cuts only genuinely deferred keys — all cap tones survive.
    expect(state().activeTones.size).toBe(AUDIO_CONFIG.MAX_POLYPHONY);
    expect(state().pedalDeferred.size).toBe(0);
  });

  it('mono replace cleans evicted keys bookkeeping; a later tone at the same key survives pedal-up', () => {
    state().setInfiniteSustain(true);
    play(60);
    play(62); // mono replace: 60's tone cut, bookkeeping must follow
    expect(state().heldKeys.has(60)).toBe(false);
    state().releaseNote(60); // must early-return, not resurrect a stale deferral
    expect(state().pedalDeferred.has(60)).toBe(false);

    state().playCustomTone(60, CUSTOM_TONE);
    state().setInfiniteSustain(false); // pedal up
    // Audible-ghost regression: the stale deferral must not cut the new tone.
    expect(state().activeTones.has(60)).toBe(true);
  });

  it('playCustomTone replace cleans stale deferral at the target key', () => {
    state().setInfiniteSustain(true);
    play(60);
    state().releaseNote(60); // deferred
    state().playCustomTone(60, CUSTOM_TONE);
    expect(state().pedalDeferred.has(60)).toBe(false);
    state().setInfiniteSustain(false);
    expect(state().activeTones.has(60)).toBe(true);
  });

  it('evicted physically-held key releases cleanly (no deferred residue)', () => {
    state().setPolyphonic(true);
    play(40); // physical, held; outside the strike range below
    expect(state().heldKeys.has(40)).toBe(true);
    strikeRange(48, AUDIO_CONFIG.MAX_POLYPHONY); // evicts 40 (oldest)
    state().releaseNote(40);
    const { heldKeys, pedalDeferred, activeTones } = state();
    expect(heldKeys.has(40)).toBe(false);
    expect(pedalDeferred.has(40)).toBe(false);
    expect(activeTones.size).toBe(AUDIO_CONFIG.MAX_POLYPHONY);
  });
});

describe('polyphony + engine switch', () => {
  it('setEngine grand filters N tones to the 88-key range', () => {
    state().setPolyphonic(true);
    state().playCustomTone(9999, CUSTOM_TONE); // out of Grand range
    play(9); // sub-A0 synth key
    play(21); // MIDI_A0 — lowest Grand key
    play(60);
    play(62);
    expect(state().activeTones.size).toBe(5);

    state().setGrandAvailable(true);
    state().setEngine('grand');
    const { activeTones } = state();
    expect(activeTones.size).toBe(3);
    expect([...activeTones.keys()].sort((a, b) => a - b)).toEqual([21, 60, 62]);
  });

  it('setEngine grand drops out-of-range tones AND their bookkeeping (review round 2 ghost invariant)', () => {
    state().setPolyphonic(true);
    play(9, true); // sub-A0, physically held
    play(60, true); // additive — key 9 stays held
    expect(state().heldKeys.has(9)).toBe(true);

    state().setGrandAvailable(true);
    state().setEngine('grand');
    const { activeTones, heldKeys, pedalDeferred } = state();
    expect(activeTones.has(9)).toBe(false);
    expect(activeTones.has(60)).toBe(true);
    // The dropped tone leaves no stale entries behind.
    expect(heldKeys.has(9)).toBe(false);
    expect(heldKeys.has(60)).toBe(true);
    expect(pedalDeferred.size).toBe(0);
  });
});
