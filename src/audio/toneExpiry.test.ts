import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ToneExpiryMap } from '@/audio/toneExpiry';

// TD-UI-010: Grand decay-expiry timer map. Pure timer logic — fake timers,
// no audio backend.

describe('ToneExpiryMap', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function makeMap(onExpired: (midi: number) => void, decayMs = 1000) {
    return new ToneExpiryMap({ decayMs, onExpired });
  }

  it('fires onExpired after the decay and disarms', () => {
    const expired: number[] = [];
    const map = makeMap((m) => expired.push(m));
    map.arm(60);
    vi.advanceTimersByTime(999);
    expect(expired).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(expired).toEqual([60]);
    expect(map.isArmed(60)).toBe(false);
  });

  it('a re-strike resets the decay window', () => {
    const expired: number[] = [];
    const map = makeMap((m) => expired.push(m));
    map.arm(60);
    vi.advanceTimersByTime(800);
    map.arm(60); // re-strike
    vi.advanceTimersByTime(800);
    expect(expired).toEqual([]); // original window must not have fired
    vi.advanceTimersByTime(200);
    expect(expired).toEqual([60]);
  });

  it('clear cancels a pending expiry (stop before decay)', () => {
    const expired: number[] = [];
    const map = makeMap((m) => expired.push(m));
    map.arm(60);
    map.clear(60);
    vi.advanceTimersByTime(10_000);
    expect(expired).toEqual([]);
  });

  it('clearAll cancels every pending expiry', () => {
    const expired: number[] = [];
    const map = makeMap((m) => expired.push(m));
    map.arm(60);
    map.arm(62);
    map.arm(64);
    map.clearAll();
    vi.advanceTimersByTime(10_000);
    expect(expired).toEqual([]);
    expect(map.isArmed(60)).toBe(false);
  });

  it('notes expire independently', () => {
    const expired: number[] = [];
    const map = makeMap((m) => expired.push(m));
    map.arm(60);
    vi.advanceTimersByTime(1000);
    map.arm(62);
    expect(expired).toEqual([60]);
    vi.advanceTimersByTime(1000);
    expect(expired).toEqual([60, 62]);
  });
});
