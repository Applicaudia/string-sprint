import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import SweepTakeHud from './SweepTakeHud';
import { usePianoStore } from '@/store/pianoStore';
import { getStretchPreset, STRETCH_PRESETS } from '@/tuning/referenceStretches';

/** Base meta line: "TAKE n / total · m:ss" (no stretch suffix). */
const BASE_META_PATTERN = /^TAKE \d+ \/ \d+ · \d+:\d{2}$/;
const META_WITH_LABEL_PATTERN = (label: string) =>
  new RegExp(`^TAKE \\d+ \\/ \\d+ · \\d+:\\d{2} · ${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

describe('SweepTakeHud reference stretch meta line', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePianoStore.setState({ sweepPhase: 'holding', appliedStretchPreset: 'none' });
  });

  it('shows the base take/ETA line with no stretch suffix when the preset is none', () => {
    render(<SweepTakeHud onAbort={() => {}} />);

    const meta = screen.getByRole('timer');
    expect(meta.textContent).toMatch(BASE_META_PATTERN);
    // The 'None' preset label must never appear as a suffix.
    expect(meta.textContent).not.toContain(getStretchPreset('none').label);
  });

  it('appends the active preset label after the base meta when a preset is active', () => {
    usePianoStore.setState({ appliedStretchPreset: 'railsback' });
    render(<SweepTakeHud onAbort={() => {}} />);

    const meta = screen.getByRole('timer');
    // Label comes verbatim from STRETCH_PRESETS, not a copy in the HUD.
    const railsback = STRETCH_PRESETS.find((p) => p.id === 'railsback');
    expect(railsback).toBeDefined();
    expect(meta.textContent).toMatch(META_WITH_LABEL_PATTERN(railsback!.label));
    // Base content is still present, followed by the suffix.
    expect(meta.textContent).toMatch(/^TAKE \d+ \/ \d+ · \d+:\d{2} · /);
  });

  it('matches the label exactly, including Peterson multi-word labels', () => {
    const preset = getStretchPreset('petersonStgd');
    usePianoStore.setState({ appliedStretchPreset: 'petersonStgd' });
    render(<SweepTakeHud onAbort={() => {}} />);

    expect(screen.getByRole('timer').textContent).toMatch(
      META_WITH_LABEL_PATTERN(preset.label),
    );
    // No truncation or partial label: the full text is base + " · " + label.
    const meta = screen.getByRole('timer').textContent ?? '';
    expect(meta.endsWith(`· ${preset.label}`)).toBe(true);
    expect(meta.includes(`${preset.label} `)).toBe(false);
  });

  it('follows preset changes while the HUD is open (suffix swaps with the store)', () => {
    usePianoStore.setState({ appliedStretchPreset: 'railsback' });
    render(<SweepTakeHud onAbort={() => {}} />);

    const railsbackLabel = getStretchPreset('railsback').label;
    const petersonLabel = getStretchPreset('petersonAvrg').label;
    expect(screen.getByRole('timer').textContent).toContain(railsbackLabel);

    act(() => {
      usePianoStore.setState({ appliedStretchPreset: 'petersonAvrg' });
    });

    const meta = screen.getByRole('timer').textContent ?? '';
    expect(meta).toContain(petersonLabel);
    expect(meta).not.toContain(railsbackLabel);
  });
});
