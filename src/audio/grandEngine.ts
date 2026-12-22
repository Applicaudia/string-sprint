// Grand engine: main-thread adapter for the vendored open_grand physical
// concert-grand engine (src/vendor/grand/, NOTICE.md there). Satisfies the
// PianoEngine structural contract (see src/audio/pianoEngine.ts).
//
// The vendored fit machinery (.mjs + its JSON params, ~500KB) loads via
// dynamic import ONLY on first Grand activation — same deliberate runtime
// asset boundary as the wasm/bin fetches, so the initial JS bundle and a
// clean Synth session carry zero Grand bytes. Repo rule bans lazy
// .ts/.tsx loading in production; this is vendored .mjs payload code, the
// exception is recorded in docs/vibe-model/grand-mode-learnings.md.
//
// Types for the vendored JS live in src/vendor/grand-vendor.d.ts.
import { usePianoStore } from '@/store/pianoStore';
import { MIDI_A0, MIDI_C8 } from '@/types';
import fitUrl from '@/vendor/grand/src/audio/model.json?url';

const KEY = 0;
const HIT = 1;
const UP = 2;
const PEDAL = 3;

type VoicingMod = typeof import('@/vendor/grand/src/audio/voicing.mjs');
type ImageMod = typeof import('@/vendor/grand/src/audio/image.mjs');
type ScaleMod = typeof import('@/vendor/grand/src/audio/scale.mjs');
type SequenceMod = typeof import('@/vendor/grand/src/audio/sequence.mjs');

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(`${import.meta.env.BASE_URL}grand/${path}`);
  if (!res.ok) throw new Error(`Grand asset unavailable: ${path}`);
  return res.arrayBuffer();
}

/** Live event tuple: [offset, type, midi, value] */
type LiveEvent = [number, number, number, number];

export class GrandEngine {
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
  // OUTPUT SAFETY (user-reported speaker-feedback incident, M0): the worklet
  // is NEVER wired to the destination except through this gain, which is
  // created at 0. Private fields — never a DEV-only debug global (a prod
  // build would then have no path to open the gate: a permanently silent
  // engine). unmuteForEarCheck() is the only path to audible output.
  private outputGate: GainNode | null = null;
  private analyser: AnalyserNode | null = null;

  get isLoaded(): boolean {
    return this.node !== null;
  }

  /** Pre-gate spectrum tap for SILENT automated verification (analyser sits
   *  before the output gate, so RMS is measurable while the gate is closed).
   *  DEV-only: production code has no reason to touch audio internals. */
  getDebugTap(): { ctx: AudioContext; node: AudioWorkletNode; analyser: AnalyserNode } | null {
    if (!import.meta.env.DEV) return null;
    if (!this.ctx || !this.node || !this.analyser) return null;
    return { ctx: this.ctx, node: this.node, analyser: this.analyser };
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
          import('@/vendor/grand/src/audio/voicing.mjs'),
          import('@/vendor/grand/src/audio/image.mjs'),
          import('@/vendor/grand/src/audio/scale.mjs'),
          import('@/vendor/grand/src/audio/sequence.mjs'),
          fetchBytes('mechanism.wasm'),
          fetchBytes('lune.wasm').then((b) => WebAssembly.compile(b)),
          fetchBytes('lune.bin'),
          fetch(fitUrl).then((r) => {
            if (!r.ok) throw new Error('Grand model.json unavailable');
            return r.text();
          }),
        ]);
      const vendor = {
        makeDSP: voicing.makeDSP,
        mechanismImage: image.mechanismImage,
        scale: scaleMod.scale,
        blows: scaleMod.blows,
        settings: sequenceMod.settings,
        playerGain: sequenceMod.playerGain,
      };
      const ctx = new AudioContext();
      try {
        // AudioWorklet requires a secure context (localhost or HTTPS) — on a
        // plain-HTTP LAN address the property is simply absent.
        if (!ctx.audioWorklet) {
          throw new Error(
            'AudioWorklet unavailable — this page is not a secure context. Serve over HTTPS (npm run dev:lan) or use localhost.',
          );
        }
        const module = await WebAssembly.compile(mechanismBytes);
        // The string fit runs on the main thread (player.mjs fallback path).
        // Cost measured in spike S5 (~196ms total load incl. fit).
        const { d } = vendor.makeDSP(module, vendor.scale, ctx.sampleRate, JSON.parse(fitText));
        const img = vendor.mechanismImage(module, d, ctx.sampleRate);
        const url = `${import.meta.env.BASE_URL}grand/grand-worklet.bundle.js`;
        await ctx.audioWorklet.addModule(url);
        const node = new AudioWorkletNode(ctx, 'concert-grand', {
          processorOptions: {
            module,
            image: img,
            lune: { code: luneCode, parameters, blows: vendor.blows },
          },
          outputChannelCount: [2],
        });
        // The vendored worklet signals liveness with {type:'ready'} once its
        // processor is constructed; a degraded setup posts 'fallback'
        // instead. Await one or the other (bounded) — without this, a dead
        // processor would look like a ready engine with silent output.
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(
            () => reject(new Error('Grand worklet did not signal ready')),
            5000,
          );
          node.port.onmessage = (e: MessageEvent) => {
            const type = (e.data as { type?: string } | null)?.type;
            if (type === 'ready') {
              clearTimeout(timeout);
              resolve();
            } else if (type === 'fallback') {
              clearTimeout(timeout);
              reject(new Error('Grand worklet reported a fallback (processor unavailable)'));
            }
          };
        });
        const outputGate = ctx.createGain();
        outputGate.gain.value = 0;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        node.connect(outputGate);
        outputGate.connect(ctx.destination);
        node.connect(analyser); // pre-gate tap: measurable while gated
        if (ctx.state === 'suspended') await ctx.resume();
        // Generation re-validation AFTER the last await: a dispose() during
        // the resume must not publish this generation's audio graph.
        if (gen !== this.loadGen) {
          throw new Error('Grand load cancelled by dispose');
        }
        // Publish only now — every field above stayed local on failure.
        this.vendor = vendor;
        this.ctx = ctx;
        this.node = node;
        this.outputGate = outputGate;
        this.analyser = analyser;
        this.pushVolume(usePianoStore.getState().masterVolume);
      } catch (err) {
        // Close the locally owned context on ANY failure path — a leaked
        // AudioContext would eat one of the browser's finite slots.
        void ctx.close();
        throw err;
      }
    })().catch((err) => {
      // Only a load that still owns the current generation may clear the
      // shared promise slot — a stale failure must not unlock a newer load.
      if (gen === this.loadGen) this.loadPromise = null;
      throw err;
    });
    return this.loadPromise;
  }

  playTone(midi: number, _config: unknown, infiniteSustain: boolean): void {
    if (!this.node || !this.vendor) return;
    // Defensive range check: the model is 88 keys (A0..C8). Synth-only tones
    // (custom partials, Crazy Strobe) must never reach the worklet.
    if (midi < MIDI_A0 || midi > MIDI_C8) return;
    // M3 decides real velocity/touch mapping; strikes at fixed hammer speed.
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

  /** Only path to audible output. Explicit, user-initiated (engine pick).
   *  Ramps open over ~0.5s from near-silence so an already-playing tail
   *  fades in instead of stepping to unity. The engine's internal guard
   *  limiter (core.c linkedGain) caps peaks; the gate adds no gain. */
  unmuteForEarCheck(): void {
    const gate = this.outputGate;
    if (!gate || !this.ctx) return;
    const now = this.ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(Math.min(gate.gain.value, 0.001), now);
    gate.gain.linearRampToValueAtTime(1, now + 0.5);
  }

  /** Re-engage the silent gate (after an ear check / on engine exit). */
  muteAgain(): void {
    const gate = this.outputGate;
    if (!gate || !this.ctx) return;
    const now = this.ctx.currentTime;
    gate.gain.cancelScheduledValues(now);
    gate.gain.setValueAtTime(gate.gain.value, now);
    gate.gain.linearRampToValueAtTime(0, now + 0.2);
  }

  dispose(): void {
    this.loadGen++; // invalidates any in-flight load
    // Self-mute BEFORE anything else: closing the context is async, so a
    // synchronous gate drop guarantees no audible output survives dispose.
    this.muteAgain();
    this.node?.port.postMessage({ type: 'dispose' });
    this.node?.disconnect();
    void this.ctx?.close();
    this.node = null;
    this.ctx = null;
    this.vendor = null;
    this.outputGate = null;
    this.analyser = null;
    this.active.clear();
    this.sustain = false;
    // Allow a fresh load() after dispose.
    this.loadPromise = null;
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
