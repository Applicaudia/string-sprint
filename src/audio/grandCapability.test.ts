import { describe, it, expect } from 'vitest';
import {
  simdSupported,
  audioWorkletSupported,
  secureContextSupported,
  probeGrandCapability,
} from '@/audio/grandCapability';

// Capability probe contract (M4 D18 / plan R7): Grand requires wasm SIMD +
// AudioWorklet + secure context. Parts are injectable so tests can pin each
// requirement independently.

describe('grand capability probe', () => {
  it('SIMD prober validates in Node (V8 has v128)', () => {
    expect(simdSupported()).toBe(true);
  });

  it('SIMD probe fails closed on a validator that rejects the prober', () => {
    expect(simdSupported(() => false)).toBe(false);
    expect(simdSupported(() => { throw new Error('no wasm'); })).toBe(false);
  });

  it('audioWorklet is unsupported in Node (no OfflineAudioContext)', () => {
    expect(audioWorkletSupported()).toBe(false);
  });

  it('secure context reads the global flag with injection support', () => {
    expect(secureContextSupported(false)).toBe(false);
    expect(secureContextSupported(true)).toBe(true);
  });

  it('probe = AND of the three requirements', () => {
    expect(probeGrandCapability({ simd: true, audioWorklet: true, secure: true })).toBe(true);
    expect(probeGrandCapability({ simd: false, audioWorklet: true, secure: true })).toBe(false);
    expect(probeGrandCapability({ simd: true, audioWorklet: false, secure: true })).toBe(false);
    expect(probeGrandCapability({ simd: true, audioWorklet: true, secure: false })).toBe(false);
  });
});
