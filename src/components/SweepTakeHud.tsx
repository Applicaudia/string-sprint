import { useEffect, useMemo, useRef, useState } from 'react';
import { usePianoStore } from '@/store/pianoStore';
import { SWEEP_CONFIG } from '@/types';
import { sweepMidis } from '@/audio/sweepSequencer';
import { midiToNoteName } from '@/model/pianoNotes';
import { getStretchPreset } from '@/tuning/referenceStretches';

const TICK_MS = 250;
const RING_SIZE = 120;
/** Must match the `stroke-width` of `.sweep-hud-ring circle` in index.css. */
const RING_STROKE_WIDTH = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE_WIDTH) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Visually hidden (screen-reader-only) inline style for the live region. */
const srOnlyStyle: React.CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
};

function formatRemaining(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(s / 60);
  const seconds = s % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

interface SweepTakeHudProps {
  onAbort: () => void;
}

export default function SweepTakeHud({ onAbort }: SweepTakeHudProps) {
  const sweepPhase = usePianoStore((s) => s.sweepPhase);
  const sweepMidi = usePianoStore((s) => s.sweepMidi);
  const sweepNoteIndex = usePianoStore((s) => s.sweepNoteIndex);
  const sweepNoteDuration = usePianoStore((s) => s.sweepNoteDuration);
  const sweepPauseDuration = usePianoStore((s) => s.sweepPauseDuration);
  const sweepStartedAt = usePianoStore((s) => s.sweepStartedAt);
  const sweepPhaseChangedAt = usePianoStore((s) => s.sweepPhaseChangedAt);
  const keys = usePianoStore((s) => s.keys);
  const sweepRange = usePianoStore((s) => s.sweepRange);
  const appliedStretchPreset = usePianoStore((s) => s.appliedStretchPreset);

  // The take walks this list (same derivation as the sequencer start path), so
  // the progress text and ETA always match the key model and selected range.
  const midis = useMemo(() => sweepMidis(keys, sweepRange), [keys, sweepRange]);
  const totalNotes = midis.length;

  // Single 250 ms tick drives every Date.now()-derived number (countdowns, ETA).
  const [, setTick] = useState(0);
  const [holding, setHolding] = useState(false);

  const abortButtonRef = useRef<HTMLButtonElement>(null);
  const savedFocusRef = useRef<HTMLElement | null>(null);
  const holdTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** True while a hold (pointer or keyboard) is in progress, until it completes or cancels. */
  const holdActiveRef = useRef(false);

  // Tick loop: re-render every 250 ms so countdowns/ETA stay accurate.
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(id);
  }, []);

  // Focus management: capture focus on mount, focus abort button, restore on unmount.
  useEffect(() => {
    savedFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    abortButtonRef.current?.focus();
    return () => {
      savedFocusRef.current?.focus();
    };
  }, []);

  // Escape aborts immediately.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onAbort();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onAbort]);

  // Clear any pending hold timeout on unmount.
  useEffect(() => {
    return () => {
      if (holdTimeoutRef.current !== null) clearTimeout(holdTimeoutRef.current);
    };
  }, []);

  const startHold = () => {
    // Guard double-start: an in-progress hold is never restarted.
    if (holdActiveRef.current) return;
    holdActiveRef.current = true;
    setHolding(true);
    holdTimeoutRef.current = setTimeout(() => {
      holdTimeoutRef.current = null;
      holdActiveRef.current = false;
      setHolding(false);
      // Completed hold aborts exactly once (later pointerup/keyup are no-ops).
      onAbort();
    }, SWEEP_CONFIG.ABORT_HOLD_MS);
  };

  const cancelHold = () => {
    // Only an incomplete hold cancels; a completed hold already aborted.
    if (!holdActiveRef.current) return;
    holdActiveRef.current = false;
    if (holdTimeoutRef.current !== null) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
    setHolding(false);
  };

  const onHoldKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== ' ' && e.key !== 'Enter') return;
    // preventDefault on EVERY Space/Enter keydown (auto-repeats included) stops
    // the browser from synthesizing native click events at all.
    e.preventDefault();
    // Only the initial (non-repeat) keydown starts a hold; repeats do nothing.
    if (!e.repeat) startHold();
  };

  const onHoldKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') cancelHold();
  };

  const now = Date.now();
  const phaseElapsedMs =
    sweepPhaseChangedAt !== null ? Math.max(0, now - sweepPhaseChangedAt) : 0;

  // Giant numeral per phase.
  let countdown: number | null = null;
  if (sweepPhase === 'countdown') {
    const beat =
      SWEEP_CONFIG.PREROLL_BEATS - Math.floor(phaseElapsedMs / SWEEP_CONFIG.PREROLL_BEAT_MS);
    countdown = Math.max(1, beat);
  } else if (sweepPhase === 'gapping') {
    const remaining = Math.ceil(sweepPauseDuration - phaseElapsedMs / 1000);
    countdown = Math.max(0, remaining);
  }

  const noteName = sweepMidi !== null ? midiToNoteName(sweepMidi) : '';
  // Reference stretch suffix (e.g. "· Peterson STGD") shown only when a preset
  // is active; 'none' adds nothing to the base take/ETA line.
  const stretchLabel =
    appliedStretchPreset === 'none' ? '' : getStretchPreset(appliedStretchPreset).label;
  const nextNoteName =
    sweepNoteIndex + 1 < totalNotes ? midiToNoteName(midis[sweepNoteIndex + 1]) : '';

  // ETA: N held notes + N-1 gaps between them, plus pre-roll and damper tail.
  const totalSeconds =
    totalNotes * sweepNoteDuration +
    (totalNotes - 1) * sweepPauseDuration +
    (SWEEP_CONFIG.PREROLL_BEATS * SWEEP_CONFIG.PREROLL_BEAT_MS) / 1000 +
    SWEEP_CONFIG.FINAL_TAIL_S;
  const elapsedSeconds =
    sweepStartedAt !== null ? Math.max(0, (now - sweepStartedAt) / 1000) : 0;
  const remainingSeconds = Math.max(0, totalSeconds - elapsedSeconds);
  const takeMetaText = `TAKE ${sweepNoteIndex + 1} / ${totalNotes} · ${formatRemaining(remainingSeconds)}`;

  const ringVisible = sweepPhase === 'holding' || sweepPhase === 'gapping';

  return (
    <div className="sweep-hud" role="dialog" aria-modal="true" aria-label="Sweep take in progress">
      <div className="sweep-hud-center">
        {countdown !== null && <div className="sweep-hud-countdown">{countdown}</div>}
        {sweepPhase === 'holding' && <div className="sweep-hud-note">{noteName}</div>}
        {ringVisible && (
          <svg
            className="sweep-hud-ring"
            viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
            aria-hidden="true"
          >
            <circle
              key={sweepNoteIndex}
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill="none"
              stroke="var(--color-accent)"
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={sweepPhase === 'gapping' ? RING_CIRCUMFERENCE : 0}
              style={
                {
                  '--sweep-ring-circ': String(RING_CIRCUMFERENCE),
                  animationDuration: `${sweepNoteDuration}s`,
                  ...(sweepPhase === 'gapping' ? { animation: 'none' } : null),
                } as React.CSSProperties
              }
            />
          </svg>
        )}
        {sweepPhase === 'gapping' && nextNoteName !== '' && <div>Next: {nextNoteName}</div>}
      </div>
      <div className="sweep-hud-meta" role="timer">
        {`${takeMetaText}${stretchLabel !== '' ? ` · ${stretchLabel}` : ''}`}
      </div>
      <div aria-live="polite" style={srOnlyStyle}>
        {sweepPhase === 'holding' ? `${noteName}, note ${sweepNoteIndex + 1} of ${totalNotes}` : ''}
      </div>
      <button
        ref={abortButtonRef}
        type="button"
        className="sweep-hud-abort"
        aria-label="Abort sweep take (hold 1 second to abort; press Escape for instant abort)"
        title="Hold 1 second to abort — or press Escape"
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={onHoldKeyDown}
        onKeyUp={onHoldKeyUp}
        onBlur={cancelHold}
      >
        Abort Take
        {holding && <span className="sweep-hud-abort-fill" />}
      </button>
    </div>
  );
}
