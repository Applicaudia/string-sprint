import { MIDI_A0, MIDI_C8, PianoKey, SWEEP_CONFIG, SweepRange } from '@/types';

// ---------------------------------------------------------------------------
// Sweep take (sequential key player for tuner test recordings)
// ---------------------------------------------------------------------------

/** Ordered MIDI list a sweep take plays for the given key range. Derived from
 *  the live key model so the count always tracks it: 'standard88' filters to
 *  the 88 standard tuning keys A0..C8, 'allKeys' keeps every key (100 in the
 *  current model, including the sub-A0 A-1 extension). */
export function sweepMidis(keys: PianoKey[], range: SweepRange): number[] {
  const inModel = keys.map((k) => k.midiNote);
  if (range === 'allKeys') return inModel;
  return inModel.filter((m) => m >= MIDI_A0 && m <= MIDI_C8);
}

/** One visual step of a sweep take, delivered via `onStep`.
 *  'countdown' = pre-roll beat before the first note (midi null);
 *  'holding' = a key is down; 'gapping' = key released, waiting before next. */
export interface SweepTakeStep {
  phase: 'countdown' | 'holding' | 'gapping';
  midi: number | null;
  /** 0..midis.length-1 for holding/gapping; 0 for countdown. */
  noteIndex: number;
}

export interface SweepSequencerCallbacks {
  onStep: (step: SweepTakeStep) => void;
  attack: (midi: number) => void;
  release: (midi: number) => void;
  onDone: () => void;
}

export interface SweepTiming {
  durationS: number;
  pauseS: number;
}

/**
 * Framework-free scheduler for one sweep take over a caller-provided key list.
 *
 * The take is list-driven: `start()` receives the ordered MIDI notes to play
 * (see `sweepMidis`), so the note count always matches the key model and the
 * selected range. Timing is phase-relative chained setTimeout: each timer
 * schedules the next leg from the moment it fires, so a delayed callback
 * shifts the following phase rather than compressing it. No rAF, no
 * audio-library dependency.
 *
 * Rapid stop/restart is safe: every run captures a generation number, and a
 * stale callback is a no-op. The sequencer tracks the currently attacked,
 * not-yet-released note, so stop() releases it exactly once — abort knowledge
 * lives here, not in the caller.
 */
export class SweepSequencer {
  private generation = 0;
  private running = false;
  private heldMidi: number | null = null;
  private callbacks: SweepSequencerCallbacks | null = null;

  get isRunning(): boolean {
    return this.running;
  }

  /** Begin a take over `midis` (in order), invalidating any previous run. */
  start(
    timing: SweepTiming,
    midis: number[],
    callbacks: SweepSequencerCallbacks,
  ): void {
    this.stop(); // releases a held note from a prior run, bumps generation

    const gen = this.generation;
    this.running = true;
    this.callbacks = callbacks;

    const schedule = (fn: () => void, delayMs: number): void => {
      setTimeout(() => {
        if (this.generation !== gen) return; // stale run — no-op
        fn();
      }, delayMs);
    };

    // Pre-roll countdown: emitted exactly once, synchronously, so consumers
    // (settings lock, ETA, HUD numeral) engage at t = 0. The HUD derives the
    // 3-2-1 numeral from the phase timestamp; the first attack lands at the
    // pre-roll end.
    callbacks.onStep({ phase: 'countdown', midi: null, noteIndex: 0 });

    const prerollMs =
      SWEEP_CONFIG.PREROLL_BEATS * SWEEP_CONFIG.PREROLL_BEAT_MS;
    const durationMs = timing.durationS * 1000;
    const pauseMs = timing.pauseS * 1000;
    const tailMs = SWEEP_CONFIG.FINAL_TAIL_S * 1000;

    const startNote = (noteIndex: number, delayMs: number): void => {
      schedule(() => {
        const midi = midis[noteIndex];
        this.heldMidi = midi;
        callbacks.attack(midi);
        callbacks.onStep({ phase: 'holding', midi, noteIndex });

        schedule(() => {
          this.heldMidi = null;
          callbacks.release(midi);
          if (noteIndex === midis.length - 1) {
            // Final note: no gap — damper fade silence, then done.
            schedule(() => {
              this.running = false;
              callbacks.onDone();
            }, tailMs);
          } else {
            callbacks.onStep({ phase: 'gapping', midi, noteIndex });
            startNote(noteIndex + 1, pauseMs);
          }
        }, durationMs);
      }, delayMs);
    };

    // Only the first note waits out the pre-roll; the rest chain off the gap.
    startNote(0, prerollMs);
  }

  /** Cancel the current run (if any). Idempotent; safe before start.
   *  Releases the held note (if one is down and the run has not finished)
   *  exactly once; emits nothing otherwise. Does NOT emit onDone — callers
   *  handle state reset. */
  stop(): void {
    const held = this.heldMidi;
    this.heldMidi = null;
    this.generation++;
    this.running = false;
    if (held !== null) this.callbacks?.release(held);
  }
}
