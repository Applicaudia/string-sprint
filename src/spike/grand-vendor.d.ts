// SPIKE (M0, disposable): type declarations for vendored open_grand JS.
// Production (M1) gives these modules real types or ports them to TS.
declare module '*/spike/grand/src/audio/voicing.mjs' {
  
  export function makeDSP(
    module: WebAssembly.Module,
    scale: unknown[],
    rate: number,
    fit?: unknown,
    color?: number,
    refine?: number,
  ): { d: unknown } & Record<string, unknown>;
}

declare module '*/spike/grand/src/audio/image.mjs' {
  export function mechanismImage(
    module: WebAssembly.Module,
    d: unknown,
    rate: number,
  ): {
    rate: number;
    size: number;
    spans: Uint32Array;
    data: Uint32Array;
  };
}

declare module '*/spike/grand/src/audio/scale.mjs' {
  export const scale: Record<string, number>[];
  export const blows: number[];
}

declare module '*/spike/grand/src/audio/sequence.mjs' {
  export const settings: {
    hall: number;
    concert: boolean;
    voice: number;
    mix: number;
    mechanical: number;
    gain: number;
  };
  export function playerGain(volume: number): number;
}

declare module '*/spike/grand/src/audio/model.json' {
  const fit: Record<string, unknown>;
  
  export default fit;
}
