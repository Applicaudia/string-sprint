// SPIKE (M0, disposable): main-thread adapter for the vendored open_grand
// physical engine. NOT production code — M1 replaces this with the real
// engine seam. Loads the wasm/bin payload from /spike/ on first enable.
//
// The vendored fit machinery (.mjs + its JSON params, ~500KB) loads via
// dynamic import ONLY on first Grand activation — same deliberate runtime
// asset boundary as the wasm/bin fetches, so the initial JS bundle and a
// clean Synth session carry zero Grand bytes. Repo rule bans lazy
// .ts/.tsx loading in production; this is vendored .mjs payload code, the
// exception is recorded in docs/vibe-model/grand-mode-learnings.md.
//
// Types for the vendored JS live in ./grand-vendor.d.ts.
import { usePianoStore } from '@/store/pianoStore';
import fitUrl from '../../spike/grand/src/audio/model.json?url';

const KEY = 0;
const HIT = 1;
const UP = 2;
const PEDAL = 3;

type VoicingMod = typeof import('../../spike/grand/src/audio/voicing.mjs');
type ImageMod = typeof import('../../spike/grand/src/audio/image.mjs');
type ScaleMod = typeof import('../../spike/grand/src/audio/scale.mjs');
type SequenceMod = typeof import('../../spike/grand/src/audio/sequence.mjs');

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}spike/${path}`);
  if (!res.ok) throw new Error(`Grand spike asset unavailable: ${path}`);
  return res.arrayBuffer();
}

/** Live event tuple: [offset, type, midi, value, bottom?, caught?, checkSpeed?] */
type LiveEvent = [number, number, number, number];

export class GrandSpikeEngine {
  private ctx: AudioContext | null = null;
  private node: AudioWorkletNode | null = null;
  private vendor: {
    makeDSP: VoicingMod['makeDSP'];
    mechanismImage: ImageMod['mechanismImage'];
    scale: ScaleMod['scale'];
    blows: ScaleMod['blows'];
    settings: SequenceMod['settings'];
    playerGain: SequenceMod['playerGain'];
  } | null = null;
  private readonly active = new Set<number>();
  private sustain = false;
  private loadPromise: Promise<void> | null = null;
  /** Incremented by dispose(); an in-flight load that finishes against a
   *  newer generation tears down what it created instead of wiring live. */
  private loadGen = 0;

  get isLoaded(): boolean {
    return this.node !== null;
  }

  isToneActive(midi: number): boolean {
    return this.active.has(midi);
  }

  activeToneKeys(): number[] {
    return [...this.active];
  }

  async load(): Promise<void> {
    if (this.loadPromise) return this.loadPromise;
    const gen = this.loadGen;
    this.loadPromise = (async () => {
      // Dynamic imports: vendored fit machinery + JSON stay out of the
      // initial bundle (see file header).
      const [voicing, image, scaleMod, sequenceMod, mechanismBytes, luneCode, parameters, fitText] =
        await Promise.all([
          import('../../spike/grand/src/audio/voicing.mjs'),
          import('../../spike/grand/src/audio/image.mjs'),
          import('../../spike/grand/src/audio/scale.mjs'),
          import('../../spike/grand/src/audio/sequence.mjs'),
          fetchBytes('mechanism.wasm'),
          fetchBytes('lune.wasm').then((b) => WebAssembly.compile(b)),
          fetchBytes('lune.bin'),
          fetch(fitUrl).then((r) => {
            if (!r.ok) throw new Error('Grand spike model.json unavailable');
            return r.text();
          }),
        ]);
      this.vendor = {
        makeDSP: voicing.makeDSP,
        mechanismImage: image.mechanismImage,
        scale: scaleMod.scale,
        blows: scaleMod.blows,
        settings: sequenceMod.settings,
        playerGain: sequenceMod.playerGain,
      };
      const ctx = new AudioContext();
      // AudioWorklet requires a secure context (localhost or HTTPS) — on a
      // plain-HTTP LAN address the property is simply absent.
      if (!ctx.audioWorklet) {
        void ctx.close();
        throw new Error(
          'AudioWorklet unavailable — this page is not a secure context. Serve over HTTPS (npm run dev:lan) or use localhost.',
        );
      }
      const module = await WebAssembly.compile(mechanismBytes);
      // The string fit runs on the main thread (player.mjs fallback path).
      // Cost measured in spike S5.
      const { d } = this.vendor.makeDSP(module, this.vendor.scale, ctx.sampleRate, JSON.parse(fitText));
      const img = this.vendor.mechanismImage(module, d, ctx.sampleRate);
      const url = `${import.meta.env.BASE_URL}spike/grand-worklet.bundle.js`;
      await ctx.audioWorklet.addModule(url);
      const node = new AudioWorkletNode(ctx, 'concert-grand', {
        processorOptions: {
          module,
          image: img,
          lune: { code: luneCode, parameters, blows: this.vendor.blows },
        },
        outputChannelCount: [2],
      });
      // SPIKE SAFETY (user-reported speaker feedback incident): the node is
      // NEVER wired directly to the destination. All output passes through
      // a gain that defaults to 0; `unmuteForEarCheck()` must be called
      // explicitly (user action) before any sound can reach speakers.
      const outputGate = ctx.createGain();
      outputGate.gain.value = 0;
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      node.connect(outputGate);
      outputGate.connect(ctx.destination);
      node.connect(analyser); // pre-gate tap: measurable while gated
      if (gen !== this.loadGen) {
        // dispose() ran mid-load: tear down this generation's audio graph.
        void ctx.close();
        throw new Error('Grand spike load cancelled by dispose');
      }
      if (ctx.state === 'suspended') await ctx.resume();
      this.ctx = ctx;
      this.node = node;
      if (import.meta.env.DEV) {
        (window as unknown as Record<string, unknown>).__grandSpikeDebug = {
          ctx,
          node,
          analyser,
          outputGate,
          engine: this,
        };
      }
      this.pushVolume(usePianoVolume());
    })().catch((err) => {
      this.loadPromise = null;
      throw err;
    });
    return this.loadPromise;
  }

  playTone(midi: number, _config: unknown, infiniteSustain: boolean): void {
    if (!this.node || !this.vendor) return;
    // M3 decides real velocity/touch mapping; spike strikes at fixed speed.
    const speed = this.vendor.blows[64];
    this.send([
      [0, KEY, midi, 0],
      [0, HIT, midi, speed],
    ]);
    this.active.add(midi);
    this.setSustain(infiniteSustain);
  }

  stopTone(midi: number): void {
    if (!this.node) return;
    this.send([[0, UP, midi, 0]]);
    this.active.delete(midi);
  }

  setSustain(on: boolean): void {
    if (on === this.sustain) return;
    this.sustain = on;
    this.send([[0, PEDAL, 64, on ? 1 : 0]]);
  }

  setMasterVolume(volume: number): void {
    if (!this.node || !this.vendor) return;
    // Upstream fixed listening-gain curve; volume 0..1 → percent dial.
    this.sendSettings({ ...this.vendor.settings, gain: this.vendor.playerGain(Math.round(volume * 100)) });
  }

  /** Only path to audible output. Explicit, user-initiated (ear check).
   *  Ramps open over ~0.5s from near-silence so an already-playing tail
   *  fades in instead of stepping to unity. The engine's internal guard
   *  limiter (core.c linkedGain) caps peaks; the gate adds no gain. */
  unmuteForEarCheck(): void {
    const dbg = (window as unknown as Record<string, unknown>).__grandSpikeDebug as
      | { outputGate?: GainNode }
      | undefined;
    const gate = dbg?.outputGate;
    if (!gate || !this.ctx) return;
    const now = this.ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(Math.min(gate.gain.value, 0.001), now);
    gate.gain.linearRampToValueAtTime(1, now + 0.5);
  }

  /** Re-engage the silent gate (after an ear check). */
  muteAgain(): void {
    const dbg = (window as unknown as Record<string, unknown>).__grandSpikeDebug as
      | { outputGate?: GainNode }
      | undefined;
    const gate = dbg?.outputGate;
    if (!gate || !this.ctx) return;
    const now = this.ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(gate.gain.value, now);
    gate.gain.linearRampToValueAtTime(0, now + 0.2);
  }

  dispose(): void {
    this.loadGen++; // invalidates any in-flight load
    this.node?.port.postMessage({ type: 'dispose' });
    this.node?.disconnect();
    void this.ctx?.close();
    this.node = null;
    this.ctx = null;
    this.vendor = null;
    this.active.clear();
    this.sustain = false;
    // Allow a fresh load() after dispose.
    this.loadPromise = null;
    if (import.meta.env.DEV) {
      delete (window as unknown as Record<string, unknown>).__grandSpikeDebug;
    }
  }

  private send(events: LiveEvent[]): void {
    this.node?.port.postMessage({ type: 'live', events, source: 'keys' });
  }

  private sendSettings(value: SequenceMod['settings']): void {
    this.node?.port.postMessage({ type: 'settings', value });
  }

  private pushVolume(volume: number): void {
    if (!this.vendor) return;
    this.sendSettings({ ...this.vendor.settings, gain: this.vendor.playerGain(Math.round(volume * 100)) });
  }
}

// Current master volume from the store (avoids circular hook wiring in spike).
function usePianoVolume(): number {
  return usePianoStore.getState().masterVolume;
}

let instance: GrandSpikeEngine | null = null;
export function getGrandSpike(): GrandSpikeEngine {
  if (!instance) instance = new GrandSpikeEngine();
  return instance;
}
