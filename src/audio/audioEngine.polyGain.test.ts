import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AudioEngine, polyphonicMasterGain } from './audioEngine';

// Codex poly review P1 fix: the synth master node gain is staged by the
// sounding-voice count so a polyphonic chord sums to ~the single-voice
// level instead of N × (hard clipping — poisoned tuning measurements).

// Minimal WebAudio stubs — the engine has no DI seam (init() news up the
// global AudioContext), so the wiring tests stub the global. Only what
// playTone/stopTone/init touch is implemented.
class FakeParam {
  value = 1;
  setValueAtTime() {}
  linearRampToValueAtTime() {}
  exponentialRampToValueAtTime() {}
  cancelScheduledValues() {}
}
class FakeGainNode {
  gain = new FakeParam();
  connect() {}
  disconnect() {}
}
class FakeOscillator {
  type = 'sine';
  frequency = new FakeParam();
  connect() {}
  disconnect() {}
  start() {}
  stop() {}
}
class FakeAudioContext {
  currentTime = 0;
  state = 'running';
  destination = {};
  resume = async () => {};
  close = async () => {};
  createGain() {
    return new FakeGainNode();
  }
  createOscillator() {
    return new FakeOscillator();
  }
}

const cfg = (freq: number) => ({
  frequency: freq,
  B: 0,
  centsOffset: 0,
  numPartials: 2,
  sustainDuration: 10,
});

/** Typed read of the engine's private master gain (test seam). */
function masterGainOf(engine: AudioEngine): FakeParam {
  const master = (engine as unknown as { masterGain: FakeGainNode | null }).masterGain;
  if (!master) throw new Error('engine not initialized');
  return master.gain;
}

describe('polyphonicMasterGain (pure math)', () => {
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

describe('AudioEngine gain-staging wiring (review round 2 — pins the anti-clip fix)', () => {
  beforeEach(() => {
    vi.stubGlobal('AudioContext', FakeAudioContext);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('restages the master gain as voices start and stop', async () => {
    const engine = new AudioEngine();
    await engine.init();
    engine.setMasterVolume(0.8);
    expect(masterGainOf(engine).value).toBe(0.8); // 0 voices → /1

    engine.playTone(60, cfg(261.6), true);
    engine.playTone(64, cfg(329.6), true);
    engine.playTone(67, cfg(392.0), true);
    expect(masterGainOf(engine).value).toBeCloseTo(0.8 / 3, 5); // 3 voices

    engine.stopTone(64);
    expect(masterGainOf(engine).value).toBeCloseTo(0.8 / 2, 5); // 2 voices
  });

  it('restages when a decaying tone expires naturally', async () => {
    vi.useFakeTimers();
    const engine = new AudioEngine();
    await engine.init();
    engine.setMasterVolume(0.6);
    engine.playTone(60, cfg(261.6), true); // sustained — no expiry
    engine.playTone(62, cfg(293.7), false); // decaying — expiry scheduled
    expect(masterGainOf(engine).value).toBeCloseTo(0.6 / 2, 5);

    vi.advanceTimersByTime(120_000); // past any register's decay window
    expect(masterGainOf(engine).value).toBeCloseTo(0.6 / 1, 5); // expired → restaged
  });
});
