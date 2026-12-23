import { describe, it, expect, vi } from 'vitest';
import { GrandEngine } from '@/audio/grandEngine';

// TD-UI-010 engine-side expiry invariants. expireTone is private (accessed
// via the standard vitest cast seam) — the tests exist to pin the ORDERING
// and the worklet UP release, which the wiring-level tests can't see.

interface ExpirySeam {
  expireTone(midi: number): void;
  active: Set<number>;
  strikeIds: Map<number, number>;
  node: unknown;
  send(events: unknown[]): void;
}

function seam(engine: GrandEngine): ExpirySeam {
  return engine as unknown as ExpirySeam;
}

describe('GrandEngine tone expiry', () => {
  it('clears engine state BEFORE firing the store-sync callback (anti-resurrection ordering)', () => {
    const engine = new GrandEngine();
    const s = seam(engine);
    s.active.add(60);
    s.strikeIds.set(60, 7);
    engine.onToneExpired = (midi) => {
      expect(s.active.has(midi)).toBe(false);
      expect(s.strikeIds.has(midi)).toBe(false);
    };
    expect(() => s.expireTone(60)).not.toThrow();
    expect(engine.onToneExpired).not.toBeNull();
    expect(engine.isToneActive(60)).toBe(false);
    expect(engine.toneStrikeId(60)).toBeUndefined();
  });

  it('releases the worklet key state (UP) so a still-held physical key does not drift', () => {
    const engine = new GrandEngine();
    const s = seam(engine);
    const send = vi.fn();
    s.send = send;
    s.node = { port: { postMessage: vi.fn() } }; // non-null node: expiry sends UP
    s.active.add(60);
    s.expireTone(60);
    expect(send).toHaveBeenCalledWith([[0, 2, 60, 0]]); // UP
  });

  it('store-sync callback still fires when node is null (post-dispose timer)', () => {
    const engine = new GrandEngine();
    const s = seam(engine);
    const synced: number[] = [];
    engine.onToneExpired = (midi) => synced.push(midi);
    s.active.add(60);
    // node is null — send() no-ops internally; expiry must still sync.
    expect(() => s.expireTone(60)).not.toThrow();
    expect(synced).toEqual([60]);
    expect(engine.isToneActive(60)).toBe(false);
  });
});
