import { usePianoStore } from '@/store/pianoStore';
import { PROFILE_LABELS } from '@/bCoefficients/profiles';
import { PianoProfileName, PIANO_PROFILE_NAMES } from '@/types';

const PROFILE_KEYS: PianoProfileName[] = Object.values(PIANO_PROFILE_NAMES);

/** Pseudo-profile value that selects the Grand physical engine. */
export const GRAND_PROFILE_VALUE = 'grand';

interface ProfilePickerProps {
  /** DEV-only spike: offer the Grand (Model Sim) engine entry. */
  showGrandOption?: boolean;
  grandActive?: boolean;
  onGrandPick?: () => void;
  onGrandExit?: () => void;
}

export default function ProfilePicker({
  showGrandOption = false,
  grandActive = false,
  onGrandPick,
  onGrandExit,
}: ProfilePickerProps) {
  const activeProfile = usePianoStore((s) => s.activeProfile);
  const setProfile = usePianoStore((s) => s.setProfile);

  return (
    <select
      value={grandActive ? GRAND_PROFILE_VALUE : activeProfile}
      onChange={(e) => {
        const value = e.target.value;
        if (value === GRAND_PROFILE_VALUE) {
          onGrandPick?.();
        } else {
          if (grandActive) onGrandExit?.();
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
        <option value={GRAND_PROFILE_VALUE}>Grand (Model Sim)</option>
      )}
      {PROFILE_KEYS.map((key) => (
        <option key={key} value={key}>
          {PROFILE_LABELS[key]}
        </option>
      ))}
    </select>
  );
}
