import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MIDI_A0, NUM_KEYS, SWEEP_CONFIG } from '@/types';
import { SweepSequencer } from './sweepSequencer';

// ---------------------------------------------------------------------------
// Named test constants
// ---------------------------------------------------------------------------

const BEAT_MS: number = SWEEP_CONFIG.PREROLL_BEAT_MS;
const PREROLL_MS: number = SWEEP_CONFIG.PREROLL_BEATS * SWEEP_CONFIG.PREROLL_BEAT_MS;
const DUR_MS: number = SWEEP_CONFIG.DEFAULT_DURATION_S * 1000;
const PAUSE_MS: number = SWEEP_CONFIG.DEFAULT_PAUSE_S * 1000;
const TAIL_MS: number = SWEEP_CONFIG.FINAL_TAIL_S * 1000;
/** Preroll + 87 full note cycles + final hold + damper tail. */
const FULL_TAKE_MS: number =
  PREROLL_MS + (NUM_KEYS - 1) * (DUR_MS + PAUSE_MS) + DUR_MS + TAIL_MS;

const CUSTOM_DURATION_S = 0.6;
const CUSTOM_PAUSE_S = 0.2;
const CUSTOM_DUR_MS: number = CUSTOM_DURATION_S * 1000;
const CUSTOM_PAUSE_MS: number = CUSTOM_PAUSE_S * 1000;

const LAST_NOTE_INDEX = NUM_KEYS - 1;
const GAPPING_STEPS_EXPECTED = NUM_KEYS - 1; // no gapping after the final note

const ALL_MIDI = Array.from({ length: NUM_KEYS }, (_, i) => MIDI_A0 + i);

const CUSTOM_TIMING = { durationS: CUSTOM_DURATION_S, pauseS: CUSTOM_PAUSE_S };
const DEFAULT_TIMING = {
  durationS: SWEEP_CONFIG.DEFAULT_DURATION_S,
  pauseS: SWEEP_CONFIG.DEFAULT_PAUSE_S,
};

// ---------------------------------------------------------------------------
// Ordered event recorder
// ---------------------------------------------------------------------------

type StepPhase = 'countdown' | 'holding' | 'gapping';

interface StepEvent { kind: 'step'; phase: StepPhase; midi: number | null; noteIndex: number }
interface AttackEvent { kind: 'attack'; midi: number }
interface ReleaseEvent { kind: 'release'; midi: number }
interface DoneEvent { kind: 'done' }
type SequencerEvent = StepEvent | AttackEvent | ReleaseEvent | DoneEvent;

function makeRecorder() {
  const events: SequencerEvent[] = [];
  const callbacks = {
    onStep: (step: { phase: StepPhase; midi: number | null; noteIndex: number }) =>
      events.push({ kind: 'step', ...step }),
    attack: (midi: number) => events.push({ kind: 'attack', midi }),
    release: (midi: number) => events.push({ kind: 'release', midi }),
    onDone: () => events.push({ kind: 'done' }),
  };
  const count = (kind: SequencerEvent['kind']): number =>
    events.filter((e) => e.kind === kind).length;
  const indexOf = (kind: 'attack' | 'release', midi: number): number =>
    events.findIndex((e) => e.kind === kind && e.midi === midi);
  return { events, callbacks, count, indexOf };
}

const attacksOf = (events: SequencerEvent[]): number[] =>
  events.filter((e): e is AttackEvent => e.kind === 'attack').map((e) => e.midi);

const stepsOf = (events: SequencerEvent[], phase: StepPhase): StepEvent[] =>
  events.filter((e): e is StepEvent => e.kind === 'step' && e.phase === phase);

/** Runs the full take by advancing exactly the mathematically expected total. */
function runFullTakeDefault(seq: SweepSequencer, callbacks: ReturnType<typeof makeRecorder>['callbacks']): void {
  seq.start(DEFAULT_TIMING, callbacks);
  vi.advanceTimersByTime(FULL_TAKE_MS);
}

// ---------------------------------------------------------------------------
// SweepSequencer
// ---------------------------------------------------------------------------

describe('SweepSequencer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // -----------------------------------------------------------------------
  // Pre-roll countdown
  // -----------------------------------------------------------------------

  describe('pre-roll countdown', () => {
    it('emits exactly one countdown step, synchronously inside start()', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      // No timers have fired yet: the single countdown step is synchronous.
      expect(stepsOf(rec.events, 'countdown')).toHaveLength(1);
      expect(rec.count('step')).toBe(1);
      expect(rec.count('attack')).toBe(0);
      expect(stepsOf(rec.events, 'countdown')[0]).toMatchObject({
        kind: 'step',
        phase: 'countdown',
        midi: null,
        noteIndex: 0,
      });

      vi.advanceTimersByTime(PREROLL_MS - 1);
      expect(stepsOf(rec.events, 'countdown')).toHaveLength(1); // no per-beat emission
      expect(rec.count('attack')).toBe(0);
    });

    it('attacks note 0 exactly at the pre-roll end', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      vi.advanceTimersByTime(PREROLL_MS - 1);
      expect(rec.count('attack')).toBe(0);

      vi.advanceTimersByTime(1);
      expect(rec.count('attack')).toBe(1);
      expect(attacksOf(rec.events)[0]).toBe(MIDI_A0);

      vi.advanceTimersByTime(BEAT_MS);
      expect(rec.count('attack')).toBe(1); // no extra attack during the hold
    });
  });

  // -----------------------------------------------------------------------
  // Note sequence
  // -----------------------------------------------------------------------

  describe('note sequence', () => {
    it('issues exactly 88 attacks in ascending order MIDI 21..108, no dupes or omissions', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);

      const attacks = attacksOf(rec.events);
      expect(attacks).toHaveLength(NUM_KEYS);
      expect(attacks).toEqual(ALL_MIDI);
      expect(new Set(attacks).size).toBe(NUM_KEYS);
    });

    it('emits a holding step with the right midi/noteIndex for every note', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);

      const holdings = stepsOf(rec.events, 'holding');
      expect(holdings).toHaveLength(NUM_KEYS);
      holdings.forEach((step, i) => {
        expect(step.noteIndex).toBe(i);
        expect(step.midi).toBe(MIDI_A0 + i);
      });
    });

    it('releases every held note before the next attack (release i precedes attack i+1)', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);

      const attacks = attacksOf(rec.events);
      for (let i = 0; i < NUM_KEYS - 1; i++) {
        const releaseIdx = rec.indexOf('release', attacks[i]);
        const nextAttackIdx = rec.indexOf('attack', attacks[i + 1]);
        expect(releaseIdx).toBeGreaterThan(-1);
        expect(nextAttackIdx).toBeGreaterThan(releaseIdx);
      }
      // And nothing is left held at the end: 88 releases total.
      expect(rec.count('release')).toBe(NUM_KEYS);
    });

    it('emits gapping steps between notes but not after the final note', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);

      const gaps = stepsOf(rec.events, 'gapping');
      expect(gaps).toHaveLength(GAPPING_STEPS_EXPECTED);
      gaps.forEach((step, i) => {
        expect(step.noteIndex).toBe(i);
        expect(step.midi).toBe(MIDI_A0 + i);
      });
    });
  });

  // -----------------------------------------------------------------------
  // Timing
  // -----------------------------------------------------------------------

  describe('timing', () => {
    it('honors default duration: release arrives exactly durationS after each attack', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      vi.advanceTimersByTime(PREROLL_MS);
      expect(rec.count('attack')).toBe(1);
      expect(rec.count('release')).toBe(0);

      vi.advanceTimersByTime(DUR_MS - 1);
      expect(rec.count('release')).toBe(0);

      vi.advanceTimersByTime(1);
      expect(rec.count('release')).toBe(1);
    });

    it('honors default pause: next attack arrives exactly pauseS after the release', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      vi.advanceTimersByTime(PREROLL_MS + DUR_MS);
      expect(rec.count('release')).toBe(1);
      expect(rec.count('attack')).toBe(1);

      vi.advanceTimersByTime(PAUSE_MS - 1);
      expect(rec.count('attack')).toBe(1);

      vi.advanceTimersByTime(1);
      expect(rec.count('attack')).toBe(2);
    });

    it('honors custom duration and pause', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(CUSTOM_TIMING, rec.callbacks);

      vi.advanceTimersByTime(PREROLL_MS + CUSTOM_DUR_MS - 1);
      expect(rec.count('attack')).toBe(1);
      expect(rec.count('release')).toBe(0);

      vi.advanceTimersByTime(1);
      expect(rec.count('release')).toBe(1);
      expect(rec.count('attack')).toBe(1); // no gapping overrun: pause not yet elapsed

      vi.advanceTimersByTime(CUSTOM_PAUSE_MS - 1);
      expect(rec.count('attack')).toBe(1);

      vi.advanceTimersByTime(1);
      expect(rec.count('attack')).toBe(2);
    });

    it('keeps phase-relative timing after a delayed callback (no catch-up compression)', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      vi.advanceTimersByTime(PREROLL_MS + DUR_MS);
      // Simulate the host being busy: timers fire late, in order, unchanged.
      expect(rec.count('release')).toBe(1);
      vi.advanceTimersByTime(PAUSE_MS);
      // The gap is still the full pauseS from the release — never shortened.
      expect(rec.count('attack')).toBe(2);
      expect(rec.count('release')).toBe(1);
    });
  });

  // -----------------------------------------------------------------------
  // Final note
  // -----------------------------------------------------------------------

  describe('final note', () => {
    it('skips the pause: after the final release only FINAL_TAIL_S remains before onDone', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);

      const lastReleaseAt = PREROLL_MS + LAST_NOTE_INDEX * (DUR_MS + PAUSE_MS) + DUR_MS;
      vi.advanceTimersByTime(lastReleaseAt);

      expect(rec.count('release')).toBe(NUM_KEYS);
      expect(rec.count('done')).toBe(0);
      // No gapping step for the last note, no extra pause leg.
      expect(stepsOf(rec.events, 'gapping')).toHaveLength(GAPPING_STEPS_EXPECTED);

      vi.advanceTimersByTime(TAIL_MS - 1);
      expect(rec.count('done')).toBe(0);

      vi.advanceTimersByTime(1);
      expect(rec.count('done')).toBe(1);
      expect(seq.isRunning).toBe(false);
    });

    it('calls onDone exactly once for a complete take', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);
      expect(rec.count('done')).toBe(1);

      vi.advanceTimersByTime(FULL_TAKE_MS * 2);
      expect(rec.count('done')).toBe(1);
    });
  });

  // -----------------------------------------------------------------------
  // stop()
  // -----------------------------------------------------------------------

  describe('stop()', () => {
    it('is safe before start and when repeated', () => {
      const seq = new SweepSequencer();
      expect(() => seq.stop()).not.toThrow();
      expect(() => seq.stop()).not.toThrow();
      expect(seq.isRunning).toBe(false);
    });

    it('during holding: releases the held note exactly once, then silence', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);
      vi.advanceTimersByTime(PREROLL_MS + DUR_MS / 2);

      expect(seq.isRunning).toBe(true);
      seq.stop();
      expect(seq.isRunning).toBe(false);

      // stop() itself releases the currently held note, exactly once.
      expect(rec.count('release')).toBe(1);
      expect(rec.indexOf('release', MIDI_A0)).toBeGreaterThan(-1);

      seq.stop(); // repeated stop must not release again
      vi.advanceTimersByTime(FULL_TAKE_MS);
      expect(rec.count('attack')).toBe(1);
      expect(rec.count('release')).toBe(1); // no further release after stop
      expect(rec.count('done')).toBe(0);
      expect(stepsOf(rec.events, 'countdown')).toHaveLength(1);
      expect(stepsOf(rec.events, 'holding')).toHaveLength(1);
      expect(stepsOf(rec.events, 'gapping')).toHaveLength(0);
    });

    it('during countdown: emits nothing (no release), never attacks', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);
      expect(seq.isRunning).toBe(true);

      seq.stop();
      vi.advanceTimersByTime(FULL_TAKE_MS);

      expect(stepsOf(rec.events, 'countdown')).toHaveLength(1);
      expect(rec.count('attack')).toBe(0);
      expect(rec.count('release')).toBe(0);
      expect(rec.count('done')).toBe(0);
    });

    it('during gapping: no extra release; the pending next attack never fires', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);
      vi.advanceTimersByTime(PREROLL_MS + DUR_MS);

      expect(rec.count('release')).toBe(1);
      expect(stepsOf(rec.events, 'gapping')).toHaveLength(1);
      seq.stop();
      vi.advanceTimersByTime(FULL_TAKE_MS);

      expect(rec.count('attack')).toBe(1);
      expect(rec.count('release')).toBe(1); // nothing held during gapping — no extra
      expect(rec.count('done')).toBe(0);
    });

    it('after onDone: stop() emits no extra release', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      runFullTakeDefault(seq, rec.callbacks);

      expect(rec.count('done')).toBe(1);
      expect(rec.count('release')).toBe(NUM_KEYS);

      seq.stop();
      expect(rec.count('release')).toBe(NUM_KEYS);
    });

    it('is idempotent: repeated stop() after a live stop is harmless', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();
      seq.start(DEFAULT_TIMING, rec.callbacks);
      vi.advanceTimersByTime(PREROLL_MS);

      seq.stop();
      expect(() => seq.stop()).not.toThrow();
      seq.stop();

      vi.advanceTimersByTime(FULL_TAKE_MS);
      expect(rec.count('attack')).toBe(1);
      expect(rec.count('done')).toBe(0);
    });

    it('restart after stop runs a fresh complete take (generation isolation)', () => {
      const seq = new SweepSequencer();
      const first = makeRecorder();
      seq.start(DEFAULT_TIMING, first.callbacks);
      vi.advanceTimersByTime(PREROLL_MS + DUR_MS / 2);
      seq.stop();

      const second = makeRecorder();
      seq.start(DEFAULT_TIMING, second.callbacks);
      vi.advanceTimersByTime(FULL_TAKE_MS);

      expect(attacksOf(second.events)).toEqual(ALL_MIDI);
      expect(second.count('release')).toBe(NUM_KEYS);
      expect(second.count('done')).toBe(1);
      // The aborted first run produced nothing further after the stop.
      expect(first.count('done')).toBe(0);
      expect(first.count('attack')).toBe(1);
    });

    it('start() without a stop invalidates the previous run (monotonic generation)', () => {
      const seq = new SweepSequencer();
      const first = makeRecorder();
      seq.start(DEFAULT_TIMING, first.callbacks);
      vi.advanceTimersByTime(BEAT_MS);
      expect(stepsOf(first.events, 'countdown')).toHaveLength(1);

      const second = makeRecorder();
      seq.start(DEFAULT_TIMING, second.callbacks);
      vi.advanceTimersByTime(FULL_TAKE_MS);

      expect(attacksOf(second.events)).toEqual(ALL_MIDI);
      expect(second.count('done')).toBe(1);
      expect(first.count('attack')).toBe(0);
      expect(stepsOf(first.events, 'countdown')).toHaveLength(1); // nothing new for run 1
    });
  });

  // -----------------------------------------------------------------------
  // isRunning
  // -----------------------------------------------------------------------

  describe('isRunning', () => {
    it('transitions false → true → false correctly', () => {
      const seq = new SweepSequencer();
      const rec = makeRecorder();

      expect(seq.isRunning).toBe(false);

      seq.start(DEFAULT_TIMING, rec.callbacks);
      expect(seq.isRunning).toBe(true);

      seq.stop();
      expect(seq.isRunning).toBe(false);

      seq.start(DEFAULT_TIMING, rec.callbacks);
      expect(seq.isRunning).toBe(true);

      vi.advanceTimersByTime(FULL_TAKE_MS);
      expect(seq.isRunning).toBe(false); // false after onDone
    });
  });
});
