import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import SweepControls from './SweepControls';
import { usePianoStore } from '@/store/pianoStore';
import { SWEEP_CONFIG } from '@/types';

const realSetSweepNoteDuration = usePianoStore.getState().setSweepNoteDuration;
const realSetSweepPauseDuration = usePianoStore.getState().setSweepPauseDuration;
const realSetSweepRange = usePianoStore.getState().setSweepRange;

describe('SweepControls', () => {
  beforeEach(() => {
    usePianoStore.setState({
      sweepPhase: 'idle',
      sweepNoteDuration: SWEEP_CONFIG.DEFAULT_DURATION_S,
      sweepPauseDuration: SWEEP_CONFIG.DEFAULT_PAUSE_S,
      sweepRange: 'standard88',
      setSweepNoteDuration: realSetSweepNoteDuration,
      setSweepPauseDuration: realSetSweepPauseDuration,
      setSweepRange: realSetSweepRange,
    });
  });

  it('renders the sweep player group with the start button', () => {
    render(<SweepControls onStart={() => {}} />);

    expect(
      screen.getByRole('group', { name: '88-key sweep player' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Start 88-note sweep take, about 7 minutes',
      }),
    ).toBeInTheDocument();
    // The aria-label is the accessible name; the visible label text is also present.
    expect(
      screen.getByRole('button', {
        name: 'Start 88-note sweep take, about 7 minutes',
      }),
    ).toHaveTextContent('▶ Sweep 88 Keys');
  });

  it('shows the default durations', () => {
    render(<SweepControls onStart={() => {}} />);

    expect(
      screen.getByRole('slider', { name: 'Note duration in seconds' }),
    ).toHaveValue(String(SWEEP_CONFIG.DEFAULT_DURATION_S));
    expect(
      screen.getByRole('slider', { name: 'Pause between notes in seconds' }),
    ).toHaveValue(String(SWEEP_CONFIG.DEFAULT_PAUSE_S));
    expect(screen.getByText('3.0 s')).toBeInTheDocument();
    expect(screen.getByText('1.5 s')).toBeInTheDocument();
  });

  it('calls setSweepNoteDuration with the number when the note slider changes', () => {
    const setSweepNoteDuration = vi.fn();
    usePianoStore.setState({ setSweepNoteDuration });
    render(<SweepControls onStart={() => {}} />);

    fireEvent.change(
      screen.getByRole('slider', { name: 'Note duration in seconds' }),
      { target: { value: '2.4' } },
    );

    expect(setSweepNoteDuration).toHaveBeenCalledWith(2.4);
  });

  it('calls setSweepPauseDuration with the number when the pause slider changes', () => {
    const setSweepPauseDuration = vi.fn();
    usePianoStore.setState({ setSweepPauseDuration });
    render(<SweepControls onStart={() => {}} />);

    fireEvent.change(
      screen.getByRole('slider', { name: 'Pause between notes in seconds' }),
      { target: { value: '2.0' } },
    );

    expect(setSweepPauseDuration).toHaveBeenCalledWith(2);
  });

  it('round-trips slider changes through the real store actions', () => {
    render(<SweepControls onStart={() => {}} />);

    fireEvent.change(
      screen.getByRole('slider', { name: 'Note duration in seconds' }),
      { target: { value: '4.2' } },
    );
    fireEvent.change(
      screen.getByRole('slider', { name: 'Pause between notes in seconds' }),
      { target: { value: '0.8' } },
    );

    expect(usePianoStore.getState().sweepNoteDuration).toBe(4.2);
    expect(usePianoStore.getState().sweepPauseDuration).toBe(0.8);
  });

  it('calls onStart when the start button is clicked', () => {
    const onStart = vi.fn();
    render(<SweepControls onStart={onStart} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: 'Start 88-note sweep take, about 7 minutes',
      }),
    );

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('locks the sliders and labels the values while a take is running', () => {
    usePianoStore.setState({ sweepPhase: 'holding' });
    render(<SweepControls onStart={() => {}} />);

    const noteSlider = screen.getByRole('slider', {
      name: 'Note duration in seconds',
    });
    const pauseSlider = screen.getByRole('slider', {
      name: 'Pause between notes in seconds',
    });

    expect(noteSlider).toBeDisabled();
    expect(pauseSlider).toBeDisabled();
    // Values in use stay visible, marked as locked in text (not colour alone).
    expect(screen.getByText('3.0 s (locked)')).toBeInTheDocument();
    expect(screen.getByText('1.5 s (locked)')).toBeInTheDocument();
    expect(noteSlider).toHaveValue(String(SWEEP_CONFIG.DEFAULT_DURATION_S));
    expect(pauseSlider).toHaveValue(String(SWEEP_CONFIG.DEFAULT_PAUSE_S));
  });

  it('unlocks again when the take returns to idle', () => {
    usePianoStore.setState({ sweepPhase: 'gapping' });
    render(<SweepControls onStart={() => {}} />);
    expect(
      screen.getByRole('slider', { name: 'Note duration in seconds' }),
    ).toBeDisabled();

    act(() => {
      usePianoStore.setState({ sweepPhase: 'idle' });
    });

    expect(
      screen.getByRole('slider', { name: 'Note duration in seconds' }),
    ).toBeEnabled();
    expect(screen.getByText('3.0 s')).toBeInTheDocument();
  });

  it('renders the range select defaulting to the standard 88 keys', () => {
    render(<SweepControls onStart={() => {}} />);

    const range = screen.getByRole('combobox', { name: 'Sweep range' });
    expect(range).toBeEnabled();
    expect(range).toHaveValue('standard88');
    // The 88-key default is the owner's chosen default for tuner test takes.
    expect(
      screen.getByRole('group', { name: '88-key sweep player' }),
    ).toBeInTheDocument();
  });

  it('round-trips a range change through the real store action', () => {
    render(<SweepControls onStart={() => {}} />);

    fireEvent.change(screen.getByRole('combobox', { name: 'Sweep range' }), {
      target: { value: 'allKeys' },
    });

    expect(usePianoStore.getState().sweepRange).toBe('allKeys');
    // Copy tracks the merged key model (100 keys, MIDI 9-108, incl. sub-A0).
    expect(
      screen.getByRole('group', { name: '100-key sweep player' }),
    ).toBeInTheDocument();
    expect(screen.getByText('▶ Sweep 100 Keys')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: 'Start 100-note sweep take, about 8 minutes',
      }),
    ).toBeInTheDocument();
  });

  it('locks the range select while a take is running', () => {
    usePianoStore.setState({ sweepPhase: 'holding' });
    render(<SweepControls onStart={() => {}} />);

    expect(screen.getByRole('combobox', { name: 'Sweep range' })).toBeDisabled();
  });
});
