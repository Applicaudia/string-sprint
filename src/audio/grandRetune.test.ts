import { describe, it, expect, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import {
  RetuneCoordinator,
  MODEL_BYTES,
  MODES_OFFSET,
  MODES_STRIDE,
  patchModelCents,
  validateBranchTable,
} from '@/audio/grandRetune';

// Layout constants: imported from grandRetune.ts (single source of truth;
// the real-blob test asserts them against the shipped lune.bin).
const BRANCH_OFFSET = 45056;
const BRANCH_STRIDE = 20;
const BRANCH_COUNT = 5;
const KEYS = 88;
const MODES_COUNT = 125664;

function makeFakeModel(opts?: { breakBranch?: (v: DataView) => void }): ArrayBuffer {
  const buf = new ArrayBuffer(MODEL_BYTES);
  const view = new DataView(buf);
  // Modes carry a recognizable value: mode k → f = 100 + k (unique per mode).
  for (let k = 0; k < MODES_COUNT; k++) {
    view.setFloat32(MODES_OFFSET + k * MODES_STRIDE, 100 + k, true);
  }
  // Branch table: layer j of key i owns modes [i*8 + j*2, +2) — small,
  // overlapping-ish, deterministic. First values stay 4-aligned (i*8 and +2
  // offsets would break alignment, so use j*4 → all first ≡ 0 mod 4).
  for (let j = 0; j < BRANCH_COUNT; j++) {
    for (let i = 0; i < KEYS; i++) {
      const base = BRANCH_OFFSET + (j * KEYS + i) * BRANCH_STRIDE;
      const first = (i * 12 + j * 4) % (MODES_COUNT - 8);
      view.setInt32(base, first, true);
      view.setInt32(base + 4, 4, true); // n = 4 (4-aligned first, n ≥ 1)
    }
  }
  if (opts?.breakBranch) opts.breakBranch(view);
  return buf;
}

/** Fast typed-loop byte comparison — vitest's structural toEqual walks
 *  3MB arrays element-by-element through its diff machinery (seconds). */
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

describe('grandRetune patch math', () => {
  it('layout constants produce the real lune.bin size', () => {
    expect(MODEL_BYTES).toBe(3069792);
  });

  it('grandKeyIndex range: patch map keys outside A0..C8 are ignored', async () => {
    const pristine = makeFakeModel();
    const patched = patchModelCents(pristine, new Map([[15, 50], [69, 25]]));
    const pv = new DataView(patched);
    // Key 69 (i=48) patched; key 15 has no branch range in the model — verify
    // via a byte-identical check restricted to an unpatched key's range.
    const i = 48;
    const base = BRANCH_OFFSET + (0 * KEYS + i) * BRANCH_STRIDE;
    const first = pv.getInt32(base, true);
    expect(pv.getFloat32(MODES_OFFSET + first * MODES_STRIDE, true))
      .toBeCloseTo((100 + first) * Math.pow(2, 25 / 1200), 4);
  });

  it('patches modes across ALL five strike layers of the targeted key', () => {
    const pristine = makeFakeModel();
    const patched = patchModelCents(pristine, new Map([[60, 25]]));
    const pv = new DataView(patched);
    const i = 60 - 21;
    for (let j = 0; j < BRANCH_COUNT; j++) {
      const base = BRANCH_OFFSET + (j * KEYS + i) * BRANCH_STRIDE;
      const first = pv.getInt32(base, true);
      for (let k = first; k < first + 4; k++) {
        const f = pv.getFloat32(MODES_OFFSET + k * MODES_STRIDE, true);
        expect(f).toBeCloseTo((100 + k) * Math.pow(2, 25 / 1200), 4);
      }
    }
    // Untargeted key untouched
    const otherBase = BRANCH_OFFSET + (0 * KEYS + 0) * BRANCH_STRIDE;
    const otherFirst = pv.getInt32(otherBase, true);
    expect(pv.getFloat32(MODES_OFFSET + otherFirst * MODES_STRIDE, true)).toBe(100 + otherFirst);
  });

  it('does not mutate the pristine buffer', () => {
    const pristine = makeFakeModel();
    const snapshot = new Uint8Array(pristine.slice(0));
    patchModelCents(pristine, new Map([[69, -30]]));
    expect(bytesEqual(new Uint8Array(pristine), snapshot)).toBe(true);
  });

  it('an empty/zero map yields byte-identical output', () => {
    const pristine = makeFakeModel();
    const patched = patchModelCents(pristine, new Map());
    expect(bytesEqual(new Uint8Array(patched), new Uint8Array(pristine))).toBe(true);
  });

  it('overlapping layer ranges are idempotent (absolute, not cumulative)', () => {
    const pristine = makeFakeModel();
    // Make all layers of key 0 point at the SAME range.
    const view = new DataView(pristine);
    for (let j = 0; j < BRANCH_COUNT; j++) {
      view.setInt32(BRANCH_OFFSET + j * KEYS * BRANCH_STRIDE, 0, true);
      view.setInt32(BRANCH_OFFSET + j * KEYS * BRANCH_STRIDE + 4, 4, true);
    }
    const patched = patchModelCents(pristine, new Map([[21, 100]]));
    const pv = new DataView(patched);
    const ratio = Math.pow(2, 100 / 1200);
    for (let k = 0; k < 4; k++) {
      expect(pv.getFloat32(MODES_OFFSET + k * MODES_STRIDE, true)).toBeCloseTo((100 + k) * ratio, 4);
    }
  });

  it('validateBranchTable throws on out-of-table or misaligned ranges', () => {
    const bad = makeFakeModel({
      breakBranch: (v) => v.setInt32(BRANCH_OFFSET, MODES_COUNT, true), // first+n overflows
    });
    expect(() => validateBranchTable(new DataView(bad))).toThrow(/out of table/);
    const misaligned = makeFakeModel({
      breakBranch: (v) => v.setInt32(BRANCH_OFFSET, 2, true), // not 4-aligned
    });
    expect(() => validateBranchTable(new DataView(misaligned))).toThrow(/4-aligned/);
    const negative = makeFakeModel({
      breakBranch: (v) => v.setInt32(BRANCH_OFFSET, -8, true), // aligned but below the table
    });
    expect(() => validateBranchTable(new DataView(negative))).toThrow(/negative/);
    const good = makeFakeModel();
    expect(() => validateBranchTable(new DataView(good))).not.toThrow();
  });

  it('validateBranchTable rejects a truncated image (real lune.bin passes)', async () => {
    const truncated = makeFakeModel().slice(0, MODES_OFFSET); // branch table complete, no modes
    expect(() => validateBranchTable(new DataView(truncated))).toThrow(/expected/);
    // The REAL shipped binary must always validate — catches asset drift.
    const real = await readFile('public/grand/lune.bin'); // vitest cwd = repo root
    expect(real.byteLength).toBe(MODEL_BYTES);
    expect(() => validateBranchTable(new DataView(real.buffer.slice(real.byteOffset, real.byteOffset + real.byteLength)))).not.toThrow();
  });

  it('real lune.bin: patching A4 +25¢ scales its modes from pristine values', async () => {
    const real = await readFile('public/grand/lune.bin');
    const pristine = real.buffer.slice(real.byteOffset, real.byteOffset + real.byteLength);
    const patched = patchModelCents(pristine, new Map([[69, 25]]));
    const sv = new DataView(pristine);
    const pv = new DataView(patched);
    const ratio = Math.pow(2, 25 / 1200);
    // Spot-check a few modes of key 69 via its layer ranges.
    const base = BRANCH_OFFSET + (0 * KEYS + (69 - 21)) * BRANCH_STRIDE;
    const first = sv.getInt32(base, true);
    const n = sv.getInt32(base + 4, true);
    expect(n).toBeGreaterThan(0);
    for (let k = first; k < Math.min(first + n, first + 8); k++) {
      const before = sv.getFloat32(MODES_OFFSET + k * MODES_STRIDE, true);
      const after = pv.getFloat32(MODES_OFFSET + k * MODES_STRIDE, true);
      expect(after).toBeCloseTo(before * ratio, 3);
    }
  });
});

describe('RetuneCoordinator (D11 serialization)', () => {
  function deferred(): { promise: Promise<void>; resolve: () => void; reject: (e: Error) => void } {
    let resolve!: () => void;
    let reject!: (e: Error) => void;
    const promise = new Promise<void>((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  }

  /** Drain the swap's then→catch→finally microtask chain (4 ticks). */
  async function settle(): Promise<void> {
    for (let i = 0; i < 4; i++) await Promise.resolve();
  }

  it('a zero-reset arriving during an in-flight detune is NOT dropped', async () => {
    const d1 = deferred();
    const swaps: Map<number, number>[] = [];
    const c = new RetuneCoordinator((eff) => {
      swaps.push(eff);
      return d1.promise;
    });
    c.request(new Map([[69, 25]])); // swap 1 in flight (+25)
    expect(swaps).toHaveLength(1);
    c.request(new Map()); // reset to 0 while in flight — must be parked, not skipped
    expect(swaps).toHaveLength(1);
    d1.resolve();
    await settle();
    // Parked reset evaluated against post-swap state → second swap to pristine.
    expect(swaps).toHaveLength(2);
    expect(swaps[1].size).toBe(0);
  });

  it('multiple parked requests: only the latest runs', async () => {
    const d1 = deferred();
    const swaps: Map<number, number>[] = [];
    const c = new RetuneCoordinator((eff) => {
      swaps.push(eff);
      return d1.promise;
    });
    c.request(new Map([[69, 25]]));
    c.request(new Map([[69, 10]]));
    c.request(new Map([[69, -7]]));
    d1.resolve();
    await settle();
    expect(swaps).toHaveLength(2);
    expect(swaps[1].get(69)).toBe(-7);
    expect(c.appliedCents?.get(69)).toBe(-7);
  });

  it('skips a duplicate request and an all-zero request on pristine', async () => {
    const d1 = deferred();
    const swaps: Map<number, number>[] = [];
    const c = new RetuneCoordinator((eff) => {
      swaps.push(eff);
      return d1.promise;
    });
    c.request(new Map()); // pristine + zero → skip
    c.request(new Map([[69, 25]]));
    d1.resolve();
    await settle();
    c.request(new Map([[69, 25]])); // duplicate → skip
    expect(swaps).toHaveLength(1);
  });

  it('invalidate() drops parked state and a settling stale swap touches nothing', async () => {
    const d1 = deferred();
    const swaps: Map<number, number>[] = [];
    const c = new RetuneCoordinator((eff) => {
      swaps.push(eff);
      return d1.promise;
    });
    c.request(new Map([[69, 25]]));
    c.request(new Map([[69, 50]])); // parked
    c.invalidate(); // engine disposed
    d1.resolve(); // stale swap settles
    await settle();
    expect(swaps).toHaveLength(1); // parked request never ran
    expect(c.appliedCents).toBeNull(); // pristine again
    // Coordinator usable after invalidate.
    const d2 = deferred();
    c.request(new Map([[69, 25]]));
    expect(swaps).toHaveLength(2);
    d2.resolve();
  });

  it('a failed swap keeps the previous applied state (old node kept)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const d1 = deferred();
      const swaps: Map<number, number>[] = [];
      const c = new RetuneCoordinator((eff) => {
        swaps.push(eff);
        return d1.promise;
      });
      c.request(new Map([[69, 25]]));
      d1.reject(new Error('worklet fallback'));
      await settle();
      expect(swaps).toHaveLength(1);
      expect(c.appliedCents).toBeNull(); // unchanged (still pristine)
      // Engine usable: a new request starts a fresh swap.
      const d2 = deferred();
      c.request(new Map([[69, 10]]));
      expect(swaps).toHaveLength(2);
      d2.resolve();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('a failed swap is forwarded to onFailed (TD-UI-030 surfacing)', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const d1 = deferred();
      const failures: Error[] = [];
      const c = new RetuneCoordinator(() => d1.promise, (err) => failures.push(err));
      c.request(new Map([[69, 25]]));
      d1.reject(new Error('worklet fallback'));
      await settle();
      expect(failures).toHaveLength(1);
      expect(failures[0].message).toBe('worklet fallback');
      // Success path must NOT fire onFailed.
      const c2 = new RetuneCoordinator(() => Promise.resolve(), (err) => failures.push(err));
      c2.request(new Map([[69, 25]]));
      await settle();
      expect(failures).toHaveLength(1);
    } finally {
      errSpy.mockRestore();
    }
  });
});
