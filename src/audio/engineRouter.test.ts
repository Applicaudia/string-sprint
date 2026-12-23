import { describe, it, expect, beforeEach, vi } from 'vitest';

// Engine-router contract tests (M1-8): fake GrandEngine via module mock, so
// the routing/handoff logic is exercised without any audio backend. ALL
// modules (store included) are re-imported per test — engine singletons and
// the store must share one module registry per scenario.

vi.mock('@/audio/audioEngine', () => {
  let last: FakeAudioEngine | null = null;
  class FakeAudioEngine {
    calls: string[] = [];
    active = new Set<number>();
    onToneExpired: ((midi: number) => void) | null = null;

    constructor() {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- mock registry records the live instance for test assertions
      last = this;
    }

    init(): Promise<void> {
      this.calls.push('init');
      return Promise.resolve();
    }

    playTone(midi: number, config: unknown, sustain: boolean, velocity?: number): void {
      this.calls.push(`play:${midi}`);
      this.calls.push(`vel:${velocity ?? 64}`);
      this.calls.push(`playsus:${sustain ? 1 : 0}`); // Codex 8: the tone's OWN sustain arg, distinct from engine-wide setSustain
      const strike = (config as { strike?: number } | null)?.strike;
      if (strike !== undefined) this.strikeIds.set(midi, strike);
      this.active.add(midi);
    }

    strikeIds = new Map<number, number>();

    toneStrikeId(midi: number): number | undefined {
      return this.active.has(midi) ? this.strikeIds.get(midi) : undefined;
    }

    stopTone(midi: number): void {
      this.calls.push(`stop:${midi}`);
      this.active.delete(midi);
      this.strikeIds.delete(midi);
    }

    setSustain(on: boolean): void {
      this.calls.push(`sustain:${on}`);
    }

    setMasterVolume(volume: number): void {
      this.calls.push(`volume:${volume}`);
    }

    isToneActive(midi: number): boolean {
      return this.active.has(midi);
    }

    activeToneKeys(): number[] {
      return [...this.active];
    }

    dispose(): void {
      this.calls.push('dispose');
    }
  }
  return { AudioEngine: FakeAudioEngine, __getLast: () => last };
});

vi.mock('@/audio/grandEngine', () => {
  let last: FakeGrandEngine | null = null;
  class FakeGrandEngine {
    calls: string[] = [];
    active = new Set<number>();
    private deferred: { resolve: () => void; reject: (err: Error) => void } | null = null;
    private loadPromise: Promise<void> | null = null;

    constructor() {
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- mock registry records the live instance for test assertions
      last = this;
    }

    load(): Promise<void> {
      this.calls.push('load');
      if (!this.loadPromise) {
        this.loadPromise = new Promise((resolve, reject) => {
          this.deferred = { resolve, reject };
        });
      }
      return this.loadPromise;
    }

    /** Test hook: settle the pending load. */
    settleLoad(err?: Error): void {
      if (!this.deferred) throw new Error('no pending load');
      if (err) this.deferred.reject(err);
      else this.deferred.resolve();
    }

    playTone(midi: number, config: unknown, sustain: boolean, velocity?: number): void {
      this.calls.push(`play:${midi}`);
      this.calls.push(`vel:${velocity ?? 64}`);
      this.calls.push(`playsus:${sustain ? 1 : 0}`);
      const strike = (config as { strike?: number } | null)?.strike;
      if (strike !== undefined) this.strikeIds.set(midi, strike);
      this.active.add(midi);
    }

    strikeIds = new Map<number, number>();

    toneStrikeId(midi: number): number | undefined {
      return this.active.has(midi) ? this.strikeIds.get(midi) : undefined;
    }

    stopTone(midi: number): void {
      this.calls.push(`stop:${midi}`);
      this.active.delete(midi);
      this.strikeIds.delete(midi);
    }

    setSustain(on: boolean): void {
      this.calls.push(`sustain:${on}`);
    }

    setMasterVolume(volume: number): void {
      this.calls.push(`volume:${volume}`);
    }

    unmuteForEarCheck(): void {
      this.calls.push('unmute');
    }

    muteAgain(): void {
      this.calls.push('muteAgain');
    }

    dispose(): void {
      this.calls.push('dispose');
    }

    retune(_cents: Map<number, number>): void {
      this.calls.push('retune');
    }

    onRetune: (() => void) | null = null;

    onRetuneFailed: ((err: Error) => void) | null = null;

    onToneExpired: ((midi: number) => void) | null = null;

    isToneActive(midi: number): boolean {
      return this.active.has(midi);
    }

    activeToneKeys(): number[] {
      return [...this.active];
    }
  }
  return { GrandEngine: FakeGrandEngine, __getLast: () => last };
});

interface FakeGrand {
  calls: string[];
  settleLoad: (err?: Error) => void;
  onRetune: (() => void) | null;
  onRetuneFailed: ((err: Error) => void) | null;
  onToneExpired: ((midi: number) => void) | null;
}

interface Fixture {
  store: (typeof import('@/store/pianoStore'))['usePianoStore'];
  ensureGrandLoaded: (typeof import('@/audio/engineRouter'))['ensureGrandLoaded'];
  runEngineSync: (typeof import('@/audio/engineRouter'))['runEngineSync'];
  scheduleGrandRetune: (typeof import('@/audio/engineRouter'))['scheduleGrandRetune'];
  getCurrentEngine: (typeof import('@/audio/engineRouter'))['getCurrentEngine'];
  getGrandEngine: (typeof import('@/audio/engineRouter'))['getGrandEngine'];
  getSynthEngine: (typeof import('@/audio/engineRouter'))['getSynthEngine'];
  initSynth: (typeof import('@/audio/engineRouter'))['initSynth'];
  last: () => FakeGrand | null;
  lastSynth: () => (FakeGrand & { calls: string[] }) | null;
}

/** Fresh module registry per test: store + router + mocks all agree. */
async function fresh(): Promise<Fixture> {
  vi.resetModules();
  const { usePianoStore } = await import('@/store/pianoStore');
  // M4 gate lift: tests simulate a capable browser (the probe normally
  // injects this at app start).
  usePianoStore.getState().setGrandAvailable(true);
  const router = await import('@/audio/engineRouter');
  const grandMod = (await import('@/audio/grandEngine')) as unknown as {
    __getLast: () => FakeGrand | null;
  };
  const synthMod = (await import('@/audio/audioEngine')) as unknown as {
    __getLast: () => FakeGrand | null;
  };
  return {
    store: usePianoStore,
    ensureGrandLoaded: router.ensureGrandLoaded,
    runEngineSync: router.runEngineSync,
    scheduleGrandRetune: router.scheduleGrandRetune,
    getCurrentEngine: router.getCurrentEngine,
    getGrandEngine: router.getGrandEngine,
    getSynthEngine: router.getSynthEngine,
    initSynth: router.initSynth,
    last: () => grandMod.__getLast(),
    lastSynth: () => synthMod.__getLast() as (FakeGrand & { calls: string[] }) | null,
  };
}

async function enterReadyGrand(f: Fixture): Promise<void> {
  f.store.getState().setEngine('grand');
  f.ensureGrandLoaded();
  f.last()!.settleLoad();
  await Promise.resolve();
  await Promise.resolve();
  expect(f.store.getState().grandState).toBe('ready');
  f.runEngineSync();
}

describe('grand tone expiry wiring (TD-UI-010)', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('Grand expiry syncs the store (same seam as Synth)', async () => {
    await enterReadyGrand(f);
    f.store.getState().playNote(60);
    f.runEngineSync();
    expect(f.store.getState().activeTones.has(60)).toBe(true);
    // The engine fires its estimated-decay expiry (real engine clears its
    // own active state first — ToneExpiryMap; fake just fires the callback).
    f.last()!.onToneExpired?.(60);
    const s = f.store.getState();
    expect(s.activeTones.has(60)).toBe(false);
    // Bookkeeping goes with the tone — no stale held/deferred entries.
    expect(s.heldKeys.has(60)).toBe(false);
    expect(s.pedalDeferred.has(60)).toBe(false);
  });
});

describe('grand retune-failure surfacing (TD-UI-030)', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('onRetuneFailed surfaces in the store as a non-fatal notice', async () => {
    await enterReadyGrand(f);
    f.last()!.onRetuneFailed?.(new Error('worklet fallback'));
    expect(f.store.getState().grandRetuneError).toBe('worklet fallback');
    // Non-fatal: engine stays Grand + ready.
    expect(f.store.getState().engine).toBe('grand');
    expect(f.store.getState().grandState).toBe('ready');
  });

  it('a successful retune (onRetune) clears a stale notice + re-syncs', async () => {
    await enterReadyGrand(f);
    f.last()!.onRetuneFailed?.(new Error('worklet fallback'));
    expect(f.store.getState().grandRetuneError).toBe('worklet fallback');
    f.last()!.onRetune?.();
    expect(f.store.getState().grandRetuneError).toBeNull();
  });
});

describe('grand load lifecycle', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('pick → load → ready, with unmute (user gesture = listening intent)', async () => {
    await enterReadyGrand(f);
    expect(f.store.getState().grandState).toBe('ready');
    expect(f.last()!.calls).toContain('load');
    expect(f.last()!.calls).toContain('unmute');
    expect(f.getCurrentEngine()).toBe(f.getGrandEngine());
  });

  it('load failure reverts to Synth with the error surfaced', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      f.store.getState().setEngine('grand');
      f.ensureGrandLoaded();
      f.last()!.settleLoad(new Error('payload fetch failed'));
      await Promise.resolve();
      await Promise.resolve();
      const s = f.store.getState();
      expect(s.engine).toBe('synth');
      expect(s.grandState).toBe('error');
      expect(s.grandError).toBe('payload fetch failed');
    } finally {
      errSpy.mockRestore();
    }
  });

  it('aborting a pick mid-load disposes the engine instead of going ready', async () => {
    f.store.getState().setEngine('grand');
    f.ensureGrandLoaded();
    // User changes their mind before the payload lands.
    f.store.getState().setEngine('synth');
    f.last()!.settleLoad();
    await Promise.resolve();
    await Promise.resolve();
    const calls = f.last()!.calls;
    expect(f.store.getState().grandState).not.toBe('ready');
    expect(calls).toContain('dispose');
    expect(calls).not.toContain('unmute');
  });

  it('a load that FAILS after an abort disposes too (catch-branch abort path)', async () => {
    f.store.getState().setEngine('grand');
    f.ensureGrandLoaded();
    f.store.getState().setEngine('synth'); // abort while in flight
    f.last()!.settleLoad(new Error('late failure'));
    await Promise.resolve();
    await Promise.resolve();
    const calls = f.last()!.calls;
    expect(f.store.getState().engine).toBe('synth');
    expect(calls).toContain('dispose');
    expect(f.store.getState().grandError).toBeNull(); // no stale banner
  });
});

describe('engine handoff (re-strike)', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('held notes re-strike on Grand after switching (synth not init → null engine)', async () => {
    f.store.getState().playNote(60);
    f.runEngineSync();
    expect(f.getCurrentEngine()).toBeNull(); // nothing loaded — no engine

    await enterReadyGrand(f);
    expect(f.last()!.calls).toContain('play:60');
  });

  it('leaving Grand stops tones, mutes the gate, and re-strikes on an INITIALIZED Synth', async () => {
    // Synth is initialized first (real app order: first gesture inits Synth).
    await f.initSynth();
    const synth = f.getSynthEngine();
    expect(f.lastSynth()).not.toBeNull();

    await enterReadyGrand(f);
    f.store.getState().playNote(64);
    f.runEngineSync();
    expect(f.last()!.calls).toContain('play:64');

    f.store.getState().setEngine('synth');
    f.runEngineSync();
    const calls = f.last()!.calls;
    expect(calls).toContain('stop:64');
    expect(calls).toContain('muteAgain');
    expect(calls).toContain('sustain:false');
    // Re-strike landed on the Synth engine, and it is the active engine.
    expect(f.lastSynth()!.calls).toContain('play:64');
    expect(f.getCurrentEngine()).toBe(synth);
  });

  it('routes volume and sustain onto the active engine', async () => {
    await enterReadyGrand(f);
    f.store.getState().setMasterVolume(0.8);
    f.store.getState().setInfiniteSustain(true);
    f.runEngineSync();
    const calls = f.last()!.calls;
    expect(calls).toContain('volume:0.8');
    expect(calls).toContain('sustain:true');
  });

  it('routes strike velocity from the tone config to the engine (M3 D13)', async () => {
    await enterReadyGrand(f);
    // playNote with velocity lands in the tone config and reaches playTone.
    f.store.getState().playNote(60, 100);
    f.runEngineSync();
    const calls = f.last()!.calls;
    expect(calls).toContain('play:60');
    expect(calls).toContain('vel:100');
    // Default velocity (keyboard clicks without Y-position sources etc.).
    f.store.getState().playNote(62);
    f.runEngineSync();
    expect(f.last()!.calls).toContain('vel:64');
  });
});

describe('engine-switch sustain matrix (M3 D15)', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('Grand pedal-down + switch to Synth: held tone re-strikes with sustain TRUE (documented sharp edge — Synth has no pedal-up message)', async () => {
    await f.initSynth();
    await enterReadyGrand(f);
    f.store.getState().setInfiniteSustain(true); // pedal down
    f.store.getState().playNote(60);
    f.runEngineSync();

    f.store.getState().setEngine('synth');
    f.runEngineSync();
    expect(f.last()!.calls).toContain('stop:60'); // outgoing: Grand stops the tone
    const synthCalls = f.lastSynth()!.calls;
    expect(synthCalls).toContain('play:60'); // incoming: re-strike
    expect(synthCalls).toContain('playsus:1'); // Codex 8: the re-struck tone itself sustains
    expect(synthCalls).toContain('sustain:true'); // tone sustains until stopNote
  });

  it('Synth ∞ Sustain + switch to Grand: engine gets pedal DOWN (setSustain true)', async () => {
    await f.initSynth();
    f.store.getState().setInfiniteSustain(true);
    f.store.getState().playNote(60);
    f.runEngineSync();

    await enterReadyGrand(f);
    const calls = f.last()!.calls;
    expect(calls).toContain('play:60');
    expect(calls).toContain('sustain:true'); // pedal pushed on the Grand engine
  });

  it('pedal off + held tone: both directions re-strike with sustain FALSE (damper applies on release)', async () => {
    await f.initSynth();
    await enterReadyGrand(f);
    f.store.getState().playNote(60);
    f.runEngineSync();
    expect(f.last()!.calls).toContain('sustain:false');

    f.store.getState().setEngine('synth');
    f.runEngineSync();
    const synthCalls = f.lastSynth()!.calls;
    expect(synthCalls).toContain('play:60');
    expect(synthCalls).toContain('playsus:0'); // the re-struck tone carries damper-on-release
    expect(synthCalls).toContain('sustain:false');
  });

  it('re-strikes a held tone when its strike identity changes (new playNote on same key)', async () => {
    await enterReadyGrand(f);
    f.store.getState().playNote(60, 100);
    f.runEngineSync();
    const eng = f.last()! as FakeGrand & { calls: string[] };
    const playsBefore = eng.calls.filter((c) => c === 'play:60').length;

    // Same key struck again while the tone is still active: new strike id →
    // the router must stop + replay (identity change), not no-op.
    f.store.getState().playNote(60, 40);
    f.runEngineSync();
    const playsAfter = eng.calls.filter((c) => c === 'play:60').length;
    const stops = eng.calls.filter((c) => c === 'stop:60').length;
    expect(playsAfter).toBe(playsBefore + 1);
    expect(stops).toBeGreaterThanOrEqual(1);
    expect(eng.calls).toContain('vel:40'); // new velocity reached the engine
  });
});

describe('grand retune (M2)', () => {
  let f: Fixture;
  beforeEach(async () => {
    f = await fresh();
  });

  it('debounces offset changes into one retune ~250ms after the last commit', async () => {
    vi.useFakeTimers();
    try {
      await enterReadyGrand(f);
      const callsBefore = f.last()!.calls.filter((c) => c === 'retune').length;
      const keys = f.store.getState().keys;
      f.store.setState({
        keys: keys.map((k) => (k.midiNote === 69 ? { ...k, centsOffset: 12.5 } : k)),
      });
      f.scheduleGrandRetune();
      f.store.setState({
        keys: keys.map((k) => (k.midiNote === 69 ? { ...k, centsOffset: -7 } : k)),
      });
      f.scheduleGrandRetune();
      vi.advanceTimersByTime(250);
      const retuneCalls = f.last()!.calls.filter((c) => c === 'retune').length;
      expect(retuneCalls).toBe(callsBefore + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not schedule a retune outside a ready Grand session', async () => {
    vi.useFakeTimers();
    try {
      // Synth engine, grandState idle — the scheduler must be a no-op: no
      // retune call lands anywhere. (The mock instance is shared across
      // tests in this file, so compare counts, not absolute values.)
      const retunesBefore = f.last()?.calls.filter((c) => c === 'retune').length ?? 0;
      f.scheduleGrandRetune();
      vi.advanceTimersByTime(300);
      expect(f.getCurrentEngine()).toBeNull();
      expect(f.last()?.calls.filter((c) => c === 'retune').length ?? 0).toBe(retunesBefore);
    } finally {
      vi.useRealTimers();
    }
  });

  it('onRetune fires runEngineSync → held tones re-strike (voices-lost recovery)', async () => {
    await enterReadyGrand(f);
    f.store.getState().playNote(64);
    f.runEngineSync();
    expect(f.last()!.calls).toContain('play:64');
    f.store.getState().setInfiniteSustain(true);
    f.runEngineSync();

    // Simulate the swap: voices died, engine cleared its bookkeeping (D10),
    // onRetune fires — the router must re-strike the held store tone.
    const eng = f.getGrandEngine() as unknown as { active: Set<number>; onRetune: (() => void) | null; calls: string[] };
    eng.active.clear();
    const playsBefore = eng.calls.filter((c) => c === 'play:64').length;
    eng.onRetune?.();
    expect(eng.calls.filter((c) => c === 'play:64').length).toBe(playsBefore + 1);
  });
});
