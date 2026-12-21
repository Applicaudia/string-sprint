import { usePianoStore } from '@/store/pianoStore';
import { SWEEP_CONFIG } from '@/types';

interface SweepControlsProps {
  onStart: () => void;
}

/** Pre-take configuration bar for the 88-key sweep take. Rendered under the
 *  BasslineControls bar. Durations are frozen for the whole take (the store
 *  actions are no-ops while a take runs) — the sliders disable and their
 *  labels gain a "(locked)" suffix so the state is not colour-only. */
export default function SweepControls({ onStart }: SweepControlsProps) {
  const sweepPhase = usePianoStore((s) => s.sweepPhase);
  const sweepNoteDuration = usePianoStore((s) => s.sweepNoteDuration);
  const sweepPauseDuration = usePianoStore((s) => s.sweepPauseDuration);
  const setSweepNoteDuration = usePianoStore((s) => s.setSweepNoteDuration);
  const setSweepPauseDuration = usePianoStore((s) => s.setSweepPauseDuration);

  const locked = sweepPhase !== 'idle';

  const sliders = [
    {
      label: 'Note',
      value: sweepNoteDuration,
      set: setSweepNoteDuration,
      min: SWEEP_CONFIG.MIN_DURATION_S,
      max: SWEEP_CONFIG.MAX_DURATION_S,
      ariaLabel: 'Note duration in seconds',
    },
    {
      label: 'Gap',
      value: sweepPauseDuration,
      set: setSweepPauseDuration,
      min: SWEEP_CONFIG.MIN_PAUSE_S,
      max: SWEEP_CONFIG.MAX_PAUSE_S,
      ariaLabel: 'Pause between notes in seconds',
    },
  ] as const;

  return (
    <div className="sweep-bar" role="group" aria-label="88-key sweep player">
      <button
        type="button"
        onClick={onStart}
        onKeyDown={(e) => {
          // If the take HUD unmounts after an abort, focus restoration can land
          // back here while the user is still holding Enter — the HUD's
          // preventDefault protection died with it, so continued Enter
          // auto-repeat keydowns would re-activate Start and restart a sweep.
          // Suppress only the repeats; a single Enter press still activates.
          // Space needs no guard: native buttons activate on Space keyup and
          // auto-repeat Space keydowns do not synthesize clicks.
          if (e.key === 'Enter' && e.repeat) e.preventDefault();
        }}
        className="controls-bar-btn"
        style={{ flex: 1, padding: '8px 12px', fontSize: 13, fontWeight: 600 }}
        aria-label="Start 88-note sweep take, about 7 minutes at default settings"
      >
        {'▶ Sweep 88 Keys'}
      </button>
      {sliders.map(({ label, value, set, min, max, ariaLabel }) => (
        <label
          key={label}
          style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, whiteSpace: 'nowrap' }}
        >
          <span style={{ opacity: 0.6 }}>{label}</span>
          <span style={{ fontWeight: 600 }}>
            {`${value.toFixed(1)} s${locked ? ' (locked)' : ''}`}
          </span>
          <input
            type="range"
            min={min}
            max={max}
            step={SWEEP_CONFIG.STEP_S}
            value={value}
            onChange={(e) => set(Number(e.target.value))}
            disabled={locked}
            aria-label={ariaLabel}
            style={{ width: 60 }}
          />
        </label>
      ))}
    </div>
  );
}
