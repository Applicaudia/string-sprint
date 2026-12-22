import { usePianoStore } from '@/store/pianoStore';
import { PROFILE_LABELS } from '@/bCoefficients/profiles';
import { PianoProfileName, PIANO_PROFILE_NAMES } from '@/types';

const PROFILE_KEYS: PianoProfileName[] = Object.values(PIANO_PROFILE_NAMES);

/** Pseudo-profile value that selects the Grand physical engine. */
export const GRAND_PROFILE_VALUE = 'grand';

export default function ProfilePicker() {
  const activeProfile = usePianoStore((s) => s.activeProfile);
  const engine = usePianoStore((s) => s.engine);
  const grandState = usePianoStore((s) => s.grandState);
  const sweepPhase = usePianoStore((s) => s.sweepPhase);
  const setEngine = usePianoStore((s) => s.setEngine);
  const setProfile = usePianoStore((s) => s.setProfile);

  const grandActive = engine === 'grand';
  // M4 D16/D18: the option shows when the browser PROBED capable (wasm
  // SIMD + AudioWorklet + secure context) — no DEV-build condition anymore.
  // Probe-failure hides it; payload load-failure keeps it (retry, M1
  // contract).
  const grandAvailable = usePianoStore((s) => s.grandAvailable);
  const showGrandOption = grandAvailable === true;
  // Sweep takes are Synth-only (R4): refuse the pick mid-take; the store
  // guards too — this disabled state is the visible half. The tuning game is
  // allowed in Grand since M2.
  const grandPickBlocked = sweepPhase !== 'idle';
  const grandLoading = grandActive && grandState === 'loading';

  return (
    <select
      value={grandActive ? GRAND_PROFILE_VALUE : activeProfile}
      onChange={(e) => {
        const value = e.target.value;
        if (value === GRAND_PROFILE_VALUE) {
          setEngine('grand');
        } else {
          setProfile(value as PianoProfileName);
        }
      }}
      data-testid="profile-picker"
      style={{
        background: 'var(--color-surface)',
        color: 'var(--color-text)',
        border: '1px solid var(--color-control-border, rgba(255, 255, 255, 0.15))',
        borderRadius: 6,
        padding: '6px 10px',
        fontSize: 14,
        fontFamily: 'inherit',
        cursor: 'pointer',
        appearance: 'auto',
        outline: 'none',
      }}
    >
      {showGrandOption && (
        <option value={GRAND_PROFILE_VALUE} disabled={grandPickBlocked}>
          {grandLoading ? 'Grand (loading…)' : 'Grand (Model Sim)'}
        </option>
      )}
      {PROFILE_KEYS.map((key) => (
        <option key={key} value={key}>
          {PROFILE_LABELS[key]}
        </option>
      ))}
    </select>
  );
}
