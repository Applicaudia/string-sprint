// Grand engine: main-thread adapter for the vendored open_grand physical
// concert-grand engine (src/vendor/grand/, NOTICE.md there). Satisfies the
// PianoEngine structural contract (see src/audio/pianoEngine.ts).
//
// The vendored fit machinery (.mjs + its JSON params, ~500KB) loads via
// dynamic import ONLY on first Grand activation — same deliberate runtime
// asset boundary as the wasm/bin fetches, so the initial JS bundle and a
// clean Synth session carry zero Grand bytes. Repo rule bans lazy
// .ts/.tsx loading in production; this is vendored .mjs payload code, the
// exception is recorded in docs/vibe-model/archive/grand-mode-learnings.md.
//
// Retune (M2): the model region of lune.bin is immutable post-init and the
// vendored worklet has no message-driven retune, so a cents change rebuilds
// the worklet node from a patched copy of the pristine parameters (see
// grandRetune.ts). Voices are lost on re-init — retune clears the active
// set + pedal and fires onRetune so the router re-strikes held tones.
//
// Types for the vendored JS live in src/vendor/grand-vendor.d.ts.
import { usePianoStore } from '@/store/pianoStore';
import { MIDI_A0, MIDI_C8 } from '@/types';
import { RetuneCoordinator, patchModelCents, validateBranchTable } from '@/audio/grandRetune';
import { clampVelocity, DEFAULT_VELOCITY } from '@/audio/velocity';
import { ToneExpiryMap } from '@/audio/toneExpiry';
import fitUrl from '@/vendor/grand/src/audio/model.json?url';

// Estimated physical decay window after a strike (TD-UI-010).
const GRAND_TONE_DECAY_MS = 60_000;

/** Expected retune abort (dispose/engine exit won the race) — not a user
 *  facing failure; the router filters it out of the retune-error notice. */
export class GrandRetuneCancelledError extends Error {}

const KEY = 0;
const HIT = 1;
const UP = 2;
const PEDAL = 3;

type VoicingMod = typeof import('@/vendor/grand/src/audio/voicing.mjs');
type ImageMod = typeof import('@/vendor/grand/src/audio/image.mjs');
type ScaleMod = typeof import('@/vendor/grand/src/audio/scale.mjs');
type SequenceMod = typeof import('@/vendor/grand/src/audio/sequence.mjs');

type MechImage = ReturnType<ImageMod['mechanismImage']>;

// TD-UI-060: the SW registers on window load; on the FIRST visit it may not
// control the page yet when a fast user enters Grand. Any payload fetch that
// bypasses an unclaimed SW never reaches the workbox runtime caches (they
// live in the SW), so offline re-entry would fail even though the fetch
// itself succeeded. Wait (bounded) for controller control before the
// payload fetches; skip entirely when the page has no register-sw script
// (dev server / non-PWA serving — controller would never arrive). Loads
// after the first always have a controller already and return immediately.
const SW_CONTROL_TIMEOUT_MS = 5_000;

async function waitForServiceWorkerControl(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  if (!document.querySelector('script[id="vite-plugin-pwa:register-sw"]')) return;
  if (navigator.serviceWorker.controller) return;
  await new Promise<void>((resolve) => {
    const done = (timedOut: boolean) => () => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', controllerArrived);
      if (timedOut) {
        // Proceed uncontrolled: payload fetches bypass the SW runtime caches,
        // so offline re-entry will miss them. Diagnosable, not silent.
        console.warn(
          `Grand: no service worker control after ${SW_CONTROL_TIMEOUT_MS}ms — fetching payload anyway; offline cache may miss it.`,
        );
      }
      resolve();
    };
    const controllerArrived = done(false);
    const timer = setTimeout(done(true), SW_CONTROL_TIMEOUT_MS);
    navigator.serviceWorker.addEventListener('controllerchange', controllerArrived);
  });
}

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  // ?v=<content revision> keys the SW runtime cache per engine build — a
  // re-vendored binary gets a fresh cache entry instead of serving a stale
  // blob under a stable filename (Codex M3-6).
  const res = await fetch(`${import.meta.env.BASE_URL}grand/${path}?v=${__GRAND_ASSET_REVISION__}`);
  if (!res.ok) throw new Error(`Grand asset unavailable: ${path}`);
  return res.arrayBuffer();
}

/** Live event tuple: [offset, type, midi, value] */
type LiveEvent = [number, number, number, number];

/** Per-note fitted tuning from the vendored model.json: `[midi, centsDev]`
 *  rows (deviation from equal temperament, filtered to the 88 grand keys),
 *  sorted ascending — the row order the vendored `interp` walks.
 *  TD-UI-040: extracted from the already-fetched fit at load time so the
 *  UI can show the FITTED pitch instead of ET math. */
export type GrandTuningRows = Array<[number, number]>;

export function tuningCentsRows(fit: { tuning?: unknown }): GrandTuningRows {
  const rows = Array.isArray(fit.tuning) ? fit.tuning : [];
  const out: GrandTuningRows = [];
  for (const row of rows) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const [midi, cents] = row as unknown[];
    if (typeof midi !== 'number' || typeof cents !== 'number') continue;
    if (midi < MIDI_A0 || midi > MIDI_C8) continue;
    out.push([midi, cents]);
  }
  out.sort((a, b) => a[0] - b[0]);
  return out;
}

/** Fitted tuning deviation at `midi` in cents — an exact mirror of the
 *  vendored `voicing.mjs` `interp` (piecewise linear over the rows, clamped
 *  at the table ends): the table is sparse (~50 rows over 21..108), so
 *  midis BETWEEN rows play the interpolated value, not a row value. */
export function fittedTuningCents(rows: GrandTuningRows, midi: number): number {
  if (rows.length === 0) return 0;
  if (rows.length === 1) return rows[0][1];
  let j = 1;
  while (j < rows.length - 1 && midi > rows[j][0]) j++;
  const p = rows[j - 1];
  const r = rows[j];
  return p[1] + (r[1] - p[1]) * Math.min(1, Math.max(0, (midi - p[0]) / (r[0] - p[0])));
}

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
  /** Strike identity per sounding tone (router re-trigger support). */
  private readonly strikeIds = new Map<number, number>();
  // TD-UI-010: physical tones decay on their own and the vendored model has
  // no voice-end signal — estimate expiry per strike and sync the store via
  // onToneExpired (same seam as Synth). Generous constant: cutting an
  // audible bass tail would be an audible defect; a lingering highlight for
  // the difference is the lesser wrong (pre-TD-UI-010 it lingered forever).
  // Asymmetry vs Synth (deliberate, see pianoEngine.ts): ∞ Sustain does NOT
  // suppress this — in Grand it only holds dampers (pedal), it cannot keep
  // a physical string energized.
  private readonly expiries = new ToneExpiryMap({
    decayMs: GRAND_TONE_DECAY_MS,
    onExpired: (midi) => this.expireTone(midi),
  });
  /** Router-installed store sync on natural tone expiry. */
  onToneExpired: ((midi: number) => void) | null = null;
  /** Per-note fitted tuning rows (cents deviation from ET), extracted from
   *  the fetched model.json at load time. Empty until load succeeds. */
  private tuningRows: GrandTuningRows = [];

  /** Fitted tuning deviation for `midi` in cents (piecewise-linear between
   *  table rows, exactly what the engine plays). The engine actually plays
   *  ET(440) + this + the key's cents offset (retune patch), so the UI
   *  readout composes the same sum (TD-UI-040). */
  fittedCents(midi: number): number {
    return fittedTuningCents(this.tuningRows, midi);
  }

  private sustain = false;
  private loadPromise: Promise<void> | null = null;
  /** Incremented by dispose(); an in-flight load that finishes against a
   *  newer generation tears down what it created instead of wiring live.
   *  Retune swaps are generation-guarded with the same token. */
  private loadGen = 0;
  // OUTPUT SAFETY (user-reported speaker-feedback incident, M0): the worklet
  // is NEVER wired to the destination except through this gain, which is
  // created at 0. Private fields — never a DEV-only debug global (a prod
  // build would then have no path to open the gate: a permanently silent
  // engine). unmuteForEarCheck() is the only path to audible output.
  private outputGate: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  // Retained for retune node rebuilds (M2 D6): without these a cents change
  // would need a full re-load (refetch + refit).
  private pristineParams: ArrayBuffer | null = null;
  private luneCode: WebAssembly.Module | null = null;
  private mechModule: WebAssembly.Module | null = null;
  private mechImage: MechImage | null = null;
  // Retune serialization (D11): latest-wins, never drops — see
  // RetuneCoordinator in grandRetune.ts.
  private readonly retunes = new RetuneCoordinator((effective) => this.doSwap(effective), (err) =>
    this.handleRetuneFailure(err),
  );
  /** Fired after a successful retune swap: engine voices were cleared, so
   *  the router re-strikes held store tones (runEngineSync). */
  onRetune: (() => void) | null = null;
  /** TD-UI-030: fired on a retune swap failure (old node kept — the engine
   *  stays playable at the previous tuning). */
  onRetuneFailed: ((err: Error) => void) | null = null;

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
      // First-visit SW race (TD-UI-060): never fetch the payload before the
      // page is under SW control, or the runtime cache misses these bytes.
      await waitForServiceWorkerControl();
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
        const mechModule = await WebAssembly.compile(mechanismBytes);
        // Defensive: a corrupt lune.bin must fail at load, not at first patch.
        validateBranchTable(new DataView(parameters));
        // The string fit runs on the main thread (player.mjs fallback path).
        // Cost measured in spike S5 (~196ms total load incl. fit).
        const fit = JSON.parse(fitText) as { tuning?: unknown };
        this.tuningRows = tuningCentsRows(fit);
        const { d } = vendor.makeDSP(mechModule, vendor.scale, ctx.sampleRate, fit);
        const img = vendor.mechanismImage(mechModule, d, ctx.sampleRate);
        const url = `${import.meta.env.BASE_URL}grand/grand-worklet.bundle.js?v=${__GRAND_ASSET_REVISION__}`;
        await ctx.audioWorklet.addModule(url);
        // Output-safety graph first: gate at 0 + pre-gate analyser, then the
        // node is connected into it by connectNode().
        const outputGate = ctx.createGain();
        outputGate.gain.value = 0;
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        outputGate.connect(ctx.destination);
        const node = await this.connectNode(ctx, outputGate, analyser, {
          mechModule,
          img,
          luneCode,
          parameters,
          blows: vendor.blows,
        });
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
        this.pristineParams = parameters;
        this.luneCode = luneCode;
        this.mechModule = mechModule;
        this.mechImage = img;
        this.retunes.invalidate(); // fresh generation: pristine, nothing parked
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

  /** Retune the model to `centsByMidi` (MIDI 21..108 → cents deviation from
   *  the fitted pitch). No-op when not loaded; serialization, skip checks
   *  and latest-wins parking live in RetuneCoordinator (D11). */
  retune(centsByMidi: Map<number, number>): void {
    if (
      !this.node ||
      !this.ctx ||
      !this.pristineParams ||
      !this.luneCode ||
      !this.mechModule ||
      !this.mechImage ||
      !this.vendor
    ) {
      return;
    }
    this.retunes.request(centsByMidi);
  }

  /** Coordinator onFailed seam (TD-UI-030): expected aborts (dispose won the
   *  race) are not user-facing failures — only real swap failures reach
   *  onRetuneFailed. */
  private handleRetuneFailure(err: Error): void {
    if (err instanceof GrandRetuneCancelledError) return;
    this.onRetuneFailed?.(err);
  }

  /** Build a fresh node from patched parameters and swap it in (D11 order:
   *  build → connect → ack → dispose old). Called only by the coordinator;
   *  on success the voices are gone (D10 bookkeeping clear + onRetune). */
  private async doSwap(effective: Map<number, number>): Promise<void> {
    if (!this.ctx || !this.pristineParams || !this.luneCode || !this.mechModule || !this.mechImage || !this.vendor) {
      throw new Error('Grand retune without retained assets');
    }
    const gen = this.loadGen;
    const patched = patchModelCents(this.pristineParams, effective);
    const fresh = await this.connectNode(this.ctx, this.outputGate!, this.analyser!, {
      mechModule: this.mechModule,
      img: this.mechImage,
      luneCode: this.luneCode,
      parameters: patched,
      blows: this.vendor.blows,
    });
    if (gen !== this.loadGen) {
      // dispose() won the race: this swap must never publish. THROW (not
      // silent return) so the coordinator leaves its applied-state untouched.
      fresh.port.postMessage({ type: 'dispose' });
      fresh.disconnect();
      throw new GrandRetuneCancelledError('Grand retune cancelled by dispose');
    }
    const old = this.node;
    this.node = fresh;
    // D10: voices died with the old node — clear the bookkeeping or the
    // router's diff will consider held tones "already active" (no re-strike)
    // and setSustain will early-return (pedal desync).
    this.active.clear();
    this.strikeIds.clear();
    this.expiries.clearAll();
    this.sustain = false;
    // The fresh engine starts on vendored defaults — push current settings.
    this.pushVolume(usePianoStore.getState().masterVolume);
    if (old) {
      old.port.postMessage({ type: 'dispose' });
      old.disconnect();
    }
    this.onRetune?.();
  }

  /** Construct a worklet node, connect it into the given output gate +
   *  analyser, then await its ready acknowledgement (bounded; 'fallback'
   *  rejects). Owns the candidate until it resolves: on rejection the node
   *  is disposed so a failed swap never leaks a processor. */
  private async connectNode(
    ctx: AudioContext,
    outputGate: GainNode,
    analyser: AnalyserNode,
    assets: { mechModule: WebAssembly.Module; img: MechImage; luneCode: WebAssembly.Module; parameters: ArrayBuffer; blows: number[] },
  ): Promise<AudioWorkletNode> {
    const node = new AudioWorkletNode(ctx, 'concert-grand', {
      processorOptions: {
        module: assets.mechModule,
        image: assets.img,
        lune: { code: assets.luneCode, parameters: assets.parameters, blows: assets.blows },
      },
      outputChannelCount: [2],
    });
    try {
      node.connect(outputGate);
      node.connect(analyser); // pre-gate tap: measurable while gated
      // The vendored worklet signals liveness with {type:'ready'} once its
      // processor is constructed; a degraded setup posts 'fallback' instead.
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
      return node;
    } catch (err) {
      node.port.onmessage = null;
      node.port.postMessage({ type: 'dispose' });
      node.disconnect();
      throw err;
    }
  }

  playTone(midi: number, config: unknown, infiniteSustain: boolean, velocity?: number): void {
    const v = clampVelocity(velocity ?? DEFAULT_VELOCITY);
    if (!this.node || !this.vendor) return;
    // Defensive range check: the model is 88 keys (A0..C8). Synth-only tones
    // (custom partials, Crazy Strobe) must never reach the worklet.
    if (midi < MIDI_A0 || midi > MIDI_C8) return;
    // HIT carries a calibrated hammer SPEED in m/s: blows[v] = strike(60,v)
    // .speed from the vendor's touch model (lune.event converts speed back
    // to a velocity integer). clampVelocity keeps 1..127 — blows[0] = 0 is
    // the SILENT strike and must never be sent.
    const speed = this.vendor.blows[v];
    this.send([
      [0, KEY, midi, 0],
      [0, HIT, midi, speed],
    ]);
    this.active.add(midi);
    this.expiries.arm(midi);
    if (config && typeof config === 'object' && 'strike' in config) {
      const strike = (config as { strike?: number }).strike;
      if (strike !== undefined) this.strikeIds.set(midi, strike);
      else this.strikeIds.delete(midi);
    } else {
      this.strikeIds.delete(midi);
    }
    this.setSustain(infiniteSustain);
  }

  toneStrikeId(midi: number): number | undefined {
    return this.active.has(midi) ? this.strikeIds.get(midi) : undefined;
  }

  stopTone(midi: number): void {
    if (!this.node) return;
    this.send([[0, UP, midi, 0]]);
    this.active.delete(midi);
    this.strikeIds.delete(midi);
    this.expiries.clear(midi);
  }

  /** Natural decay expiry (TD-UI-010): the tone is dead — release the
   *  worklet's key state too (UP; the decayed string is inaudible, and a
   *  physically-held key whose tone expired must not leave the model
   *  believing the key is still down), THEN clear engine state and sync the
   *  store. Ordering matters: engine state must be gone before stopNote, or
   *  a concurrent runEngineSync diff would resurrect the expired tone. */
  private expireTone(midi: number): void {
    this.send([[0, UP, midi, 0]]);
    this.active.delete(midi);
    this.strikeIds.delete(midi);
    this.onToneExpired?.(midi);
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
    this.loadGen++; // invalidates any in-flight load OR retune swap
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
    this.pristineParams = null;
    this.luneCode = null;
    this.mechModule = null;
    this.mechImage = null;
    this.retunes.invalidate();
    this.active.clear();
    this.strikeIds.clear();
    this.expiries.clearAll();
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
