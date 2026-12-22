import { AUDIO_CONFIG, ToneConfig } from '@/types';
import { partialFreq, centsToFreqRatio } from '@/audio/partialFreq';
import { partialAmplitude, scheduleDecayEnvelope, getRegisterEnvelope, TRAILING_SILENCE_S } from '@/audio/envelope';

interface ActiveTone {
  oscillators: OscillatorNode[];
  partialGains: GainNode[];
  envelopeGain: GainNode;
  cleanupTimeout: ReturnType<typeof setTimeout> | null;
  strike?: number;
}

/** Master gain for a polyphonic mix (Codex poly review P1): the user's
 *  volume divided by the sounding-voice count, so a chord sums to at most
 *  ~the single-voice level instead of N × (hard clipping — poisoned tuning
 *  measurements). Mono (count ≤ 1) is identical to the old behavior. */
export function polyphonicMasterGain(volume: number, voiceCount: number): number {
  return volume / Math.max(1, voiceCount);
}

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private tones: Map<number, ActiveTone> = new Map();
  /** User volume as last set by setMasterVolume (null until first sync). */
  private volume: number | null = null;

  /** Called when a tone's natural decay completes and the note should be
   *  removed from the store. Wired externally to keep engine store-agnostic. */
  onToneExpired: ((midi: number) => void) | null = null;

  get isInitialized(): boolean {
    return this.ctx !== null;
  }

  /** PianoEngine seam alias — init is the Synth load (idempotent, and
   *  effectively infallible: see the contract notes in pianoEngine.ts). */
  load(): Promise<void> {
    return this.init();
  }

  /** PianoEngine seam. Synth sustain is per-tone (each tone carries its own
   *  infiniteSustain flag from the store); the engine-global pedal is a
   *  Grand-engine concept — deliberate no-op here. */
  setSustain(_on: boolean): void {
    // no-op by contract
  }

  async init(): Promise<void> {
    if (this.ctx) {
      // Already created — just ensure it's running
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      return;
    }

    const ctx = new AudioContext();
    const gain = ctx.createGain();
    gain.connect(ctx.destination);
    // Pre-sync placeholder only: the real staging is applyMasterGain()
    // (polyphonicMasterGain), applied by runEngineSync's setMasterVolume
    // before any tone can play. The old 1/MAX_SIMULTANEOUS_TONES headroom
    // was always overwritten by that first sync.
    gain.gain.value = AUDIO_CONFIG.MAX_SIMULTANEOUS_TONES > 0
      ? 1 / AUDIO_CONFIG.MAX_SIMULTANEOUS_TONES
      : 1;

    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    // Only assign after successful initialization
    this.ctx = ctx;
    this.masterGain = gain;
  }

  playTone(midiNote: number, config: ToneConfig, infiniteSustain: boolean, _velocity?: number): void {
    if (!this.ctx || !this.masterGain) {
      return;
    }

    // Stop existing tone if already playing — stopTone clears its cleanup timeout
    if (this.tones.has(midiNote)) {
      this.stopTone(midiNote);
    }

    const now = this.ctx.currentTime;
    const envelopeGain = this.ctx.createGain();

    if (infiniteSustain) {
      // Classic behavior: attack ramp, hold forever
      envelopeGain.gain.setValueAtTime(0, now);
      envelopeGain.gain.linearRampToValueAtTime(1, now + AUDIO_CONFIG.ATTACK_S);
    } else {
      // Realistic decay: attack → exponential decay → trailing silence
      scheduleDecayEnvelope(envelopeGain.gain, now, midiNote);
    }

    envelopeGain.connect(this.masterGain);

    const centsRatio = centsToFreqRatio(config.centsOffset);
    const oscillators: OscillatorNode[] = [];
    const partialGains: GainNode[] = [];

    if (config.manualPartials) {
      for (const p of config.manualPartials) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = p.freq;

        const partialGain = this.ctx.createGain();
        partialGain.gain.value = p.amp;

        osc.connect(partialGain);
        partialGain.connect(envelopeGain);

        osc.start(now);
        oscillators.push(osc);
        partialGains.push(partialGain);
      }
    } else {
      const numPartials = Math.min(config.numPartials, AUDIO_CONFIG.MAX_PARTIALS);

      for (let n = 1; n <= numPartials; n++) {
        const freq = partialFreq(config.frequency, config.B, n) * centsRatio;
        const amp = partialAmplitude(n);

        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = freq;

        const partialGain = this.ctx.createGain();
        partialGain.gain.value = amp;

        osc.connect(partialGain);
        partialGain.connect(envelopeGain);

        osc.start(now);
        oscillators.push(osc);
        partialGains.push(partialGain);
      }
    }

    let cleanupTimeout: ReturnType<typeof setTimeout> | null = null;

    if (!infiniteSustain) {
      // Schedule cleanup after full envelope duration (attack + t60 + trailing ramp)
      const { t60, attackMs } = getRegisterEnvelope(midiNote);
      const totalMs = (attackMs + t60 + TRAILING_SILENCE_S) * 1000 + 10; // trailing ramp + margin
      const timeoutId = setTimeout(() => {
        // Disconnect oscillators (wrapped in try/catch for dispose safety)
        for (const osc of oscillators) {
          try { osc.stop(); } catch { /* already stopped */ }
          try { osc.disconnect(); } catch { /* already disconnected */ }
        }
        for (const pg of partialGains) {
          try { pg.disconnect(); } catch { /* already disconnected */ }
        }
        try { envelopeGain.disconnect(); } catch { /* already disconnected */ }

        // Remove from engine map (only if this timeout is still current)
        const current = this.tones.get(midiNote);
        if (current && current.cleanupTimeout === timeoutId) {
          this.tones.delete(midiNote);
          this.applyMasterGain();
        }

        // Sync store so the sync effect doesn't resurrect the note
        this.onToneExpired?.(midiNote);
      }, totalMs);
      cleanupTimeout = timeoutId;
    }

    this.tones.set(midiNote, { oscillators, partialGains, envelopeGain, cleanupTimeout, strike: config.strike });
    this.applyMasterGain();
  }

  toneStrikeId(midiNote: number): number | undefined {
    return this.tones.get(midiNote)?.strike;
  }

  stopTone(midiNote: number): void {
    if (!this.ctx) {
      return;
    }

    const tone = this.tones.get(midiNote);
    if (!tone) {
      return;
    }

    // Clear any pending decay cleanup timeout
    if (tone.cleanupTimeout !== null) {
      clearTimeout(tone.cleanupTimeout);
      tone.cleanupTimeout = null;
    }

    const now = this.ctx.currentTime;

    // Fade linearly to true zero over the damper-release window. Anchor at the
    // current value first so cancelling the decay automation causes no jump, then
    // ramp with a constant slope: an exponential release has a steep initial drop
    // (most of the level gone in the first time constant) that the ear hears as a
    // click, and it only approaches zero asymptotically so the hard oscillator
    // stop can still catch a non-zero level. A linear ramp has no steep drop and
    // lands on exactly 0, so the cutoff is silent.
    const gain = tone.envelopeGain.gain;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(gain.value, now);
    gain.linearRampToValueAtTime(0, now + AUDIO_CONFIG.DAMPER_RELEASE_S);

    const { oscillators, partialGains, envelopeGain } = tone;

    // Stop/disconnect only after the linear ramp has reached exactly 0.
    const cleanupMs = AUDIO_CONFIG.DAMPER_RELEASE_S * 1000 + 40;
    setTimeout(() => {
      for (const osc of oscillators) {
        try { osc.stop(); } catch { /* already stopped */ }
        try { osc.disconnect(); } catch { /* already disconnected */ }
      }
      for (const pg of partialGains) {
        try { pg.disconnect(); } catch { /* already disconnected */ }
      }
      try { envelopeGain.disconnect(); } catch { /* already disconnected */ }
    }, cleanupMs);

    this.tones.delete(midiNote);
    this.applyMasterGain();
  }

  stopAll(): void {
    const notes = Array.from(this.tones.keys());
    for (const midiNote of notes) {
      this.stopTone(midiNote);
    }
  }

  setMasterVolume(volume: number): void {
    this.volume = volume;
    this.applyMasterGain();
  }

  /** Recompute the master node gain for the current voice count — the
   *  polyphonic staging point (see polyphonicMasterGain). */
  private applyMasterGain(): void {
    if (!this.masterGain || this.volume === null) return;
    this.masterGain.gain.value = polyphonicMasterGain(this.volume, this.tones.size);
  }

  isToneActive(midiNote: number): boolean {
    return this.tones.has(midiNote);
  }

  activeToneKeys(): number[] {
    return Array.from(this.tones.keys());
  }

  dispose(): void {
    // Clear all pending cleanup timeouts before stopping
    for (const tone of this.tones.values()) {
      if (tone.cleanupTimeout !== null) {
        clearTimeout(tone.cleanupTimeout);
      }
    }
    this.stopAll();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.masterGain = null;
    this.tones.clear();
  }
}
