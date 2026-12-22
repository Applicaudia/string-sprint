// Type declarations for the vendored open_grand JS modules (src/vendor/grand/).
// The vendor tree is upstream .mjs kept verbatim (see NOTICE.md there) — these
// ambient declarations give the adapter (src/audio/grandEngine.ts) typed access.
declare module '*/vendor/grand/src/audio/voicing.mjs' {

  export function makeDSP(
    module: WebAssembly.Module,
    scale: unknown[],
    rate: number,
    fit?: unknown,
    color?: number,
    refine?: number,
  ): { d: unknown } & Record<string, unknown>;
}

declare module '*/vendor/grand/src/audio/image.mjs' {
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

declare module '*/vendor/grand/src/audio/scale.mjs' {
  export const scale: Record<string, number>[];
  export const blows: number[];
}

declare module '*/vendor/grand/src/audio/sequence.mjs' {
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

declare module '*/vendor/grand/src/audio/model.json' {
  const fit: Record<string, unknown>;

  export default fit;
}
