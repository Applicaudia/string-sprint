// Strike velocity (MIDI convention, M3 D13): keyboard Y-position and MIDI
// input both supply it; the Grand engine maps it to a calibrated hammer speed
// (blows table). Synth ignores it — engine asymmetry (PianoEngine contract
// note). Single source of truth for the default and clamping: blows[0] = 0 is
// the SILENT strike, so 0 must never reach the engine.
export const DEFAULT_VELOCITY = 64;
export const MIN_VELOCITY = 1;
export const MAX_VELOCITY = 127;

export function clampVelocity(v: number): number {
  if (!Number.isFinite(v)) return DEFAULT_VELOCITY;
  return Math.min(MAX_VELOCITY, Math.max(MIN_VELOCITY, Math.round(v)));
}
