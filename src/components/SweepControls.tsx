import { isOffsetEditingLocked, usePianoStore } from '@/store/pianoStore';
import { isSweepRange, SWEEP_CONFIG } from '@/types';
import { sweepMidis } from '@/audio/sweepSequencer';
import { STRETCH_PRESETS } from '@/tuning/referenceStretches';

interface SweepControlsProps {
  onStart: () => void;
}

/** Pre-take configuration bar for the sweep take. Rendered under the
 *  BasslineControls bar. Durations, key range, and stretch preset are frozen
 *  for the whole take (the store actions are no-ops while a take runs) — the
 *  controls disable and the slider values gain a "(locked)" suffix so the
 *  state is not colour-only. Stretch is additionally locked while the tuning
 *  sim owns the offsets (its apply action is a no-op then too). */
export default function SweepControls({ onStart }: SweepControlsProps) {
  const sweepPhase = usePianoStore((s) => s.sweepPhase);
  const sweepNoteDuration = usePianoStore((s) => s.sweepNoteDuration);
  const sweepPauseDuration = usePianoStore((s) => s.sweepPauseDuration);
  const sweepRange = usePianoStore((s) => s.sweepRange);
  const appliedStretchPreset = usePianoStore((s) => s.appliedStretchPreset);
  // Stretch writes key offsets, which the tuning sim owns — same lock as the
  // store guard. Range is legal during a sim by design and keeps its own lock.
  const stretchLocked = usePianoStore(isOffsetEditingLocked);
  const setSweepNoteDuration = usePianoStore((s) => s.setSweepNoteDuration);
  const setSweepPauseDuration = usePianoStore((s) => s.setSweepPauseDuration);
  const setSweepRange = usePianoStore((s) => s.setSweepRange);
  const applyStretchPreset = usePianoStore((s) => s.applyStretchPreset);
  const keys = usePianoStore((s) => s.keys);

  const locked = sweepPhase !== 'idle';

  // Note count and duration live from the key model + selected range, so the
  // start button's copy always matches what a take will actually play.
  const midis = sweepMidis(keys, sweepRange);
  const totalNotes = midis.length;
  const totalMinutes = Math.round(
    (totalNotes * sweepNoteDuration +
      (totalNotes - 1) * sweepPauseDuration +
      (SWEEP_CONFIG.PREROLL_BEATS * SWEEP_CONFIG.PREROLL_BEAT_MS) / 1000 +
      SWEEP_CONFIG.FINAL_TAIL_S) /
      60,
  );
  const allKeysCount = keys.length;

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

  const startLabel = `Start ${totalNotes}-note sweep take, about ${totalMinutes} minutes`;

  return (
    <div className="sweep-bar" role="group" aria-label={`${totalNotes}-key sweep player`}>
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
        aria-label={startLabel}
      >
        {`▶ Sweep ${totalNotes} Keys`}
      </button>
      <label
        style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, whiteSpace: 'nowrap' }}
      >
        <span style={{ opacity: 0.6 }}>Range</span>
        <select
          value={sweepRange}
          onChange={(e) => {
            const value = e.target.value;
            if (isSweepRange(value)) setSweepRange(value);
          }}
          disabled={locked}
          aria-label="Sweep range"
          style={{ fontSize: 12, padding: '2px 4px' }}
        >
          <option value="standard88">Standard 88 (A0–C8)</option>
          <option value="allKeys">All keys ({allKeysCount})</option>
        </select>
      </label>
      <label
        style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, whiteSpace: 'nowrap' }}
      >
        <span style={{ opacity: 0.6 }}>Stretch</span>
        <select
          value={appliedStretchPreset}
          onChange={(e) => {
            const preset = STRETCH_PRESETS.find((p) => p.id === e.target.value);
            if (preset) applyStretchPreset(preset.id);
          }}
          disabled={stretchLocked}
          aria-label="Reference stretch"
          style={{ fontSize: 12, padding: '2px 4px' }}
        >
          {STRETCH_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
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
