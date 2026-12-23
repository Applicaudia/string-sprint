import { describe, it, expect, beforeEach, vi } from 'vitest';
import { usePianoStore } from '@/store/pianoStore';

// Store-level engine-selection contract (M1 design P2/P3/P9). The Grand pick
// is DEV-gated, refused while offset editing is locked or a load is in
// flight, and profile picks exit Grand atomically.

function reset() {
  usePianoStore.setState({
    engine: 'synth',
    grandState: 'idle',
    grandError: null,
    grandRetuneError: null,
    tuningSimPhase: 'idle',
    sweepPhase: 'idle',
    activeTones: new Map(),
  });
}

describe('engine selection guards', () => {
  beforeEach(() => {
    usePianoStore.getState().setGrandAvailable(true);
  });

  beforeEach(reset);

  it('picks Grand and enters loading', () => {
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().engine).toBe('grand');
    expect(usePianoStore.getState().grandState).toBe('loading');
    expect(usePianoStore.getState().grandError).toBeNull();
  });

  it('same-engine pick is a no-op (idempotent)', () => {
    usePianoStore.getState().setEngine('grand');
    // Simulate a resolved load: ready. Re-pick from ready → no-op (same engine).
    usePianoStore.setState({ grandState: 'ready' });
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().grandState).toBe('ready');
  });

  it('re-picking Grand after a failure retries the load', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandLoadFailed('transient network error');
    expect(usePianoStore.getState().engine).toBe('synth');
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().grandState).toBe('loading');
    expect(usePianoStore.getState().grandError).toBeNull();
  });

  it('refuses Grand while a sweep take runs', () => {
    usePianoStore.setState({ sweepPhase: 'holding' });
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().engine).toBe('synth');
  });

  it('refuses Grand while a sweep take runs but ALLOWS it during the tuning game (M2)', () => {
    usePianoStore.setState({ tuningSimPhase: 'playing' });
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().engine).toBe('grand'); // game + Grand is legal
  });

  it('refuses Grand when the capability probe failed (M4 D16/D18)', () => {
    usePianoStore.getState().setGrandAvailable(false);
    try {
      usePianoStore.getState().setEngine('grand');
      expect(usePianoStore.getState().engine).toBe('synth');
    } finally {
      usePianoStore.getState().setGrandAvailable(true);
    }
  });

  it('allows Grand when the capability probe passed (M4 gate lift)', () => {
    usePianoStore.getState().setGrandAvailable(true);
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().engine).toBe('grand');
  });

  it('unprobed browsers (grandAvailable null) cannot enter Grand', () => {
    usePianoStore.setState({ grandAvailable: null, engine: 'synth' });
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().engine).toBe('synth');
  });

  it('reverts to Synth with an error message on load failure', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandLoadFailed('payload fetch failed');
    const s = usePianoStore.getState();
    expect(s.engine).toBe('synth');
    expect(s.grandState).toBe('error');
    expect(s.grandError).toBe('payload fetch failed');
  });

  it('picking a profile exits Grand atomically', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().setProfile('concertGrand');
    const s = usePianoStore.getState();
    expect(s.engine).toBe('synth');
    expect(s.grandState).toBe('idle');
    expect(s.activeProfile).toBe('concertGrand');
  });
});

describe('Grand sub-A0 guard', () => {
  beforeEach(reset);

  it('playNote ignores sub-A0 keys in Grand mode', () => {
    usePianoStore.setState({ engine: 'grand', grandState: 'ready' });
    usePianoStore.getState().playNote(15); // sub-A0
    expect(usePianoStore.getState().activeTones.size).toBe(0);
    usePianoStore.getState().playNote(60); // A0+ plays
    expect(usePianoStore.getState().activeTones.size).toBe(1);
  });

  it('playCustomTone is refused in Grand (Synth-only custom partial tones)', () => {
    usePianoStore.setState({ engine: 'grand', grandState: 'ready' });
    usePianoStore.getState().playCustomTone(9999, { frequency: 440, B: 0, centsOffset: 0, numPartials: 3, sustainDuration: 2 });
    expect(usePianoStore.getState().activeTones.size).toBe(0);
    usePianoStore.setState({ engine: 'synth' });
    usePianoStore.getState().playCustomTone(9999, { frequency: 440, B: 0, centsOffset: 0, numPartials: 3, sustainDuration: 2 });
    expect(usePianoStore.getState().activeTones.size).toBe(1);
  });

  it('Grand entry clamps a sub-A0 selected key to A0', () => {
    usePianoStore.setState({ selectedKeyId: 15 });
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().selectedKeyId).toBe(21);
  });
});

describe('retune-failure notice state (TD-UI-030)', () => {
  beforeEach(() => {
    usePianoStore.getState().setGrandAvailable(true);
  });

  beforeEach(reset);

  it('grandRetuneFailed sets the notice only while Grand is active', () => {
    usePianoStore.getState().grandRetuneFailed('swap boom');
    expect(usePianoStore.getState().grandRetuneError).toBeNull(); // engine = synth
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandRetuneFailed('swap boom');
    expect(usePianoStore.getState().grandRetuneError).toBe('swap boom');
  });

  it('a stale retune notice does not outlive an engine change', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandRetuneFailed('swap boom');
    expect(usePianoStore.getState().grandRetuneError).toBe('swap boom');
    usePianoStore.getState().setEngine('synth');
    expect(usePianoStore.getState().grandRetuneError).toBeNull();
  });

  it('grandLoadFailed (leave-Grand fallback) clears the retune notice too', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandRetuneFailed('swap boom');
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      usePianoStore.getState().grandLoadFailed('payload fetch failed');
    } finally {
      errSpy.mockRestore();
    }
    expect(usePianoStore.getState().engine).toBe('synth');
    expect(usePianoStore.getState().grandRetuneError).toBeNull();
  });

  it('grandRetuneRecovered clears the notice', () => {
    usePianoStore.getState().setEngine('grand');
    usePianoStore.getState().grandRetuneFailed('swap boom');
    usePianoStore.getState().grandRetuneRecovered();
    expect(usePianoStore.getState().grandRetuneError).toBeNull();
  });
});
