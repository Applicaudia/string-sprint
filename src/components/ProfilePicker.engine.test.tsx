import { beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ProfilePicker from '@/components/ProfilePicker';
import { usePianoStore } from '@/store/pianoStore';

// Picker gating (M1-4/M1-8): the picker is dumb and store-backed — the Grand
// entry exists in DEV, is blocked mid-game, and profile picks exit Grand.

function reset() {
  usePianoStore.setState({
    engine: 'synth',
    grandState: 'idle',
    grandError: null,
    grandAvailable: true, // M4 gate lift: tests simulate a capable browser
    tuningSimPhase: 'idle',
    sweepPhase: 'idle',
  });
}

describe('ProfilePicker engine gating', () => {
  beforeEach(reset);

  it('offers the Grand entry and picks it through the store', () => {
    render(<ProfilePicker />);
    const picker = screen.getByTestId('profile-picker');
    const option = picker.querySelector('option[value="grand"]');
    expect(option).not.toBeNull();
    expect(option!.textContent).toBe('Grand (Model Sim)');
    fireEvent.change(picker, { target: { value: 'grand' } });
    expect(usePianoStore.getState().engine).toBe('grand');
    expect(usePianoStore.getState().grandState).toBe('loading');
  });

  it('blocks the Grand entry while a sweep take runs (but allows the tuning game)', () => {
    usePianoStore.setState({ sweepPhase: 'holding' });
    render(<ProfilePicker />);
    const picker = screen.getByTestId('profile-picker');
    const option = picker.querySelector('option[value="grand"]') as HTMLOptionElement;
    expect(option.disabled).toBe(true);
    fireEvent.change(picker, { target: { value: 'grand' } });
    expect(usePianoStore.getState().engine).toBe('synth');

    // Game + Grand is legal (M2): the option must be genuinely selectable —
    // a change event can force a disabled option, so assert enabled first.
    act(() => {
      usePianoStore.setState({ sweepPhase: 'idle', tuningSimPhase: 'playing' });
    });
    expect(
      (screen.getByTestId('profile-picker').querySelector('option[value="grand"]') as HTMLOptionElement)
        .disabled,
    ).toBe(false);
    fireEvent.change(screen.getByTestId('profile-picker'), { target: { value: 'grand' } });
    expect(usePianoStore.getState().engine).toBe('grand');
  });

  it('shows the loading label while the payload fetches', () => {
    usePianoStore.setState({ engine: 'grand', grandState: 'loading' });
    render(<ProfilePicker />);
    const option = screen.getByTestId('profile-picker').querySelector('option[value="grand"]');
    expect(option!.textContent).toBe('Grand (loading…)');
  });

  it('picking a profile exits Grand via the atomic store action', () => {
    usePianoStore.setState({ engine: 'grand', grandState: 'ready' });
    render(<ProfilePicker />);
    fireEvent.change(screen.getByTestId('profile-picker'), { target: { value: 'concertGrand' } });
    const s = usePianoStore.getState();
    expect(s.engine).toBe('synth');
    expect(s.grandState).toBe('idle');
    expect(s.activeProfile).toBe('concertGrand');
  });
});
