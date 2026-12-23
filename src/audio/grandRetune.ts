// Grand retune math: patch cents deviations into a pristine lune.bin Model
// image. Pure functions — unit-testable without any audio backend.
//
// Blob layout (Model C struct, byte-verified against upstream piano.c and
// lune.bin's 3,069,792 bytes — see grand-mode-m2-notes.md):
//   curve[88]  @ 0        : 512B each — float freq; float gain[127]
//   branch[5][88] @ 45056 : 20B each  — int first; int n; float contact,
//                                       flight, life (strike layers j=0..4)
//   modes[125664] @ 53856 : 24B each  — float f; float q; float lx, ly, rx, ry
//
// Pitch lives ENTIRELY in modes[].f — upstream piano.c never reads
// curve[].freq (only .gain), so the curve patch below is a consistency
// no-op kept for byte fidelity. Per key i, the modes to patch are the UNION
// over the five strike layers j of branch[j][i].first .. first+n (velocity
// picks the layer — partial coverage would give velocity-dependent tuning).
// Patched values are absolute (scaled from the pristine copy), so
// overlapping ranges are idempotent.

const CURVE_OFFSET = 0;
const CURVE_STRIDE = 512;
const BRANCH_OFFSET = 45056;
const BRANCH_STRIDE = 20;
const BRANCH_COUNT = 5;
const KEYS = 88;
export const MODES_COUNT = 125664;
export const MODES_OFFSET = 53856;
export const MODES_STRIDE = 24;
export const MODEL_BYTES = MODES_OFFSET + MODES_COUNT * MODES_STRIDE;

/** MIDI A0 (21) is key index 0; C8 (108) is 87. */
function grandKeyIndex(midi: number): number | null {
  const i = midi - 21;
  return i >= 0 && i < KEYS ? i : null;
}

/** Validate a Model image before patching (defensive: a corrupt or
 *  wrong-fetched lune.bin must fail here, not corrupt an unrelated region
 *  of the copy). Throws on any violation. */
export function validateBranchTable(view: DataView): void {
  if (view.byteLength !== MODEL_BYTES) {
    throw new Error(`Grand model image has ${view.byteLength} bytes, expected ${MODEL_BYTES}`);
  }
  for (let j = 0; j < BRANCH_COUNT; j++) {
    for (let i = 0; i < KEYS; i++) {
      const base = BRANCH_OFFSET + (j * KEYS + i) * BRANCH_STRIDE;
      const first = view.getInt32(base, true);
      const n = view.getInt32(base + 4, true);
      if (first < 0) throw new Error(`Grand model branch[${j}][${i}].first negative: ${first}`);
      if (first % 4 !== 0) throw new Error(`Grand model branch[${j}][${i}].first not 4-aligned: ${first}`);
      if (n < 1) throw new Error(`Grand model branch[${j}][${i}].n < 1: ${n}`);
      if (first + n > MODES_COUNT) throw new Error(`Grand model branch[${j}][${i}] range out of table: ${first}+${n}`);
    }
  }
}

/** Patch cents deviations into a COPY of the pristine Model image.
 *  centsByMidi maps MIDI (21..108) → deviation from fitted pitch in cents.
 *  Returns the patched copy; the pristine buffer is never touched. */
export function patchModelCents(pristine: ArrayBuffer, centsByMidi: Map<number, number>): ArrayBuffer {
  const out = pristine.slice(0);
  const view = new DataView(out);
  // Ratios and source values always read from the PRISTINE image, so
  // overlapping layer ranges can never scale twice (idempotent patch).
  const src = new DataView(pristine);
  validateBranchTable(src);
  const scaleAt = (midi: number) => Math.pow(2, (centsByMidi.get(midi) ?? 0) / 1200);
  for (let i = 0; i < KEYS; i++) {
    const midi = 21 + i;
    const ratio = scaleAt(midi);
    if (ratio === 1) continue;
    // Modes: all five strike layers, absolute values (idempotent on overlap).
    const seen = new Set<number>();
    for (let j = 0; j < BRANCH_COUNT; j++) {
      const base = BRANCH_OFFSET + (j * KEYS + i) * BRANCH_STRIDE;
      const first = src.getInt32(base, true);
      const n = src.getInt32(base + 4, true);
      for (let k = first; k < first + n; k++) {
        if (seen.has(k)) continue;
        seen.add(k);
        const modeBase = MODES_OFFSET + k * MODES_STRIDE;
        view.setFloat32(modeBase, src.getFloat32(modeBase, true) * ratio, true);
      }
    }
    // Curve freq: consistency only (synthesis never reads it).
    view.setFloat32(
      CURVE_OFFSET + i * CURVE_STRIDE,
      src.getFloat32(CURVE_OFFSET + i * CURVE_STRIDE, true) * ratio,
      true,
    );
  }
  return out;
}

function sameCents(a: Map<number, number>, b: Map<number, number> | null): boolean {
  if (!b) return false;
  if (a.size !== b.size) return false;
  for (const [midi, cents] of a) {
    if ((b.get(midi) ?? null) !== cents) return false;
  }
  return true;
}

/** Serialization core for Grand retunes (M2 D11): latest-wins, never drops.
 *  Requests arriving while a swap runs are PARKED and evaluated after it
 *  settles — including all-zero maps, so a reset-to-0 during an in-flight
 *  detune swap correctly schedules the return to pristine. */
export class RetuneCoordinator {
  private inFlight = false;
  private pending: Map<number, number> | null = null;
  private applied: Map<number, number> | null = null;
  /** Invalidate token: a settling swap from before invalidate() must not
   *  touch the flags of a newer request (or a fresh engine generation). */
  private seq = 0;

  constructor(
    private readonly doSwap: (effective: Map<number, number>) => Promise<void>,
    /** TD-UI-030: every doSwap rejection is forwarded here (the old node is
     *  kept and the console.error stays); callers decide what is user-facing
     *  (the engine filters its own expected cancellation). */
    private readonly onFailed?: (err: Error) => void,
  ) {}

  /** The currently applied non-zero offsets (null/empty = pristine). */
  get appliedCents(): Map<number, number> | null {
    return this.applied;
  }

  /** Apply a new cents request. Normalization (drop zeros / out-of-range)
   *  and the skip checks run at swap START — never while parked — so a
   *  request parked behind an in-flight swap is always evaluated against
   *  the state that swap produced. */
  request(centsByMidi: Map<number, number>): void {
    if (this.inFlight) {
      this.pending = centsByMidi;
      return;
    }
    this.start(centsByMidi);
  }

  /** Invalidate all in-flight/parked state (engine dispose). */
  invalidate(): void {
    this.seq++;
    this.inFlight = false;
    this.pending = null;
    this.applied = null;
  }

  private start(centsByMidi: Map<number, number>): void {
    const effective = new Map<number, number>();
    for (const [midi, cents] of centsByMidi) {
      if (grandKeyIndex(midi) !== null && cents !== 0) effective.set(midi, cents);
    }
    // All-zero after pristine (or a pristine swap): the patch would yield
    // identical bytes — skip the pointless rebuild.
    if (effective.size === 0 && (this.applied === null || this.applied.size === 0)) return;
    if (sameCents(effective, this.applied)) return;
    this.inFlight = true;
    const seq = ++this.seq;
    void this.doSwap(effective)
      .then(() => {
        // A swap invalidated by dispose/engine exit must not publish state —
        // same generation rule as the finally handler.
        if (seq === this.seq) this.applied = effective;
      })
      .catch((err: Error) => {
        // Old node kept — never leave a dead engine (D11 fallback path).
        console.error('Grand retune failed:', err);
        this.onFailed?.(err);
      })
      .finally(() => {
        // A swap invalidated by dispose/engine exit must not clobber the
        // flags of whatever owns the coordinator now.
        if (seq !== this.seq) return;
        this.inFlight = false;
        const parked = this.pending;
        this.pending = null;
        if (parked) this.start(parked);
      });
  }
}
