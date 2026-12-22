// Grand-mode capability probe (M4 D18, plan R7): Grand (Model Sim) needs
// wasm SIMD + AudioWorklet + a secure context. The probe is SYNCHRONOUS
// (plan decision: no async window where the picker option flickers) and
// runs once at app start; the result lives in the store
// (`grandAvailable`) so both the ProfilePicker option and the
// setEngine('grand') guard read the SAME signal, and tests can inject a
// result instead of fighting the environment.
//
// Split from D16's wording at the planning gate: probe-FAILURE hides the
// Grand option; payload LOAD-failure keeps it visible (M1 retry contract —
// transient fetch errors must never permanently hide Grand).

const SIMD_PROBER = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8,
  0, 65, 0, 253, 15, 253, 98, 11,
]) as Uint8Array<ArrayBuffer>;

/** wasm v128 (SIMD) support — lune.wasm/mechanism.wasm are compiled with it. */
export function simdSupported(
  validate: (b: BufferSource) => boolean = (b) => WebAssembly.validate(b),
): boolean {
  try {
    return validate(SIMD_PROBER);
  } catch {
    return false;
  }
}

/** AudioWorklet availability (needs a real AudioContext — false in Node/jsdom). */
export function audioWorkletSupported(): boolean {
  try {
    const Ctx =
      (globalThis as { OfflineAudioContext?: new (c: number, l: number, r: number) => { audioWorklet?: unknown } })
        .OfflineAudioContext;
    if (!Ctx) return false;
    return 'audioWorklet' in new Ctx(1, 4410, 4410);
  } catch {
    return false;
  }
}

export function secureContextSupported(isSecureContext?: boolean): boolean {
  return isSecureContext ?? (typeof globalThis !== 'undefined' && globalThis.isSecureContext === true);
}

/** All three Grand requirements at once. Parts injectable for tests. */
export function probeGrandCapability(parts?: {
  simd?: boolean;
  audioWorklet?: boolean;
  secure?: boolean;
}): boolean {
  const simd = parts?.simd ?? simdSupported();
  const worklet = parts?.audioWorklet ?? audioWorkletSupported();
  const secure = parts?.secure ?? secureContextSupported();
  return simd && worklet && secure;
}
