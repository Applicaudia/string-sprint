// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import NoteSelector from './NoteSelector';
import { usePianoStore } from '@/store/pianoStore';
import { midiToFreq } from '@/model/pianoNotes';
import { centsToFreqRatio } from '@/audio/partialFreq';

// TD-UI-040: in Grand the readout shows the FITTED pitch (model.json tuning
// + the key's cents offset), labeled "(fit)"; in Synth it stays the ET sum.
// engineRouter is mocked so no audio backend is needed.

const fittedCents = vi.fn<(midi: number) => number>(() => 0);
vi.mock('@/audio/engineRouter', () => ({
  getGrandEngine: () => ({ fittedCents: (midi: number) => fittedCents(midi) }),
}));

function freqText(midi: number, cents: number): string {
  return `${(midiToFreq(midi) * centsToFreqRatio(cents)).toFixed(2)} Hz`;
}

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.selectKey(null);
  s.setEngine('synth');
  fittedCents.mockReset().mockReturnValue(0);
});

describe('NoteSelector fitted-Hz readout (TD-UI-040)', () => {
  it('Synth shows the ET sum without a marker', () => {
    usePianoStore.getState().selectKey(60);
    render(<NoteSelector />);
    const freq = screen.getByText(/Hz/);
    expect(freq.textContent).not.toContain('(fit)');
    expect(freq.textContent).not.toContain('(ET)');
    expect(freq.textContent).toContain(freqText(60, 0));
  });

  it('Grand shows ET × (fitted + cents offset), labeled "(fit)"', () => {
    usePianoStore.getState().setEngine('grand'); // grandAvailable defaults truthy via probe injection? guard below
    if (usePianoStore.getState().engine !== 'grand') {
      usePianoStore.getState().setGrandAvailable(true);
      usePianoStore.getState().setEngine('grand');
    }
    usePianoStore.getState().grandLoadSucceeded(); // → ready (fit loaded)
    fittedCents.mockReturnValue(-28.3);
    usePianoStore.getState().selectKey(21);
    usePianoStore.getState().setCentsOffset(21, 5);
    render(<NoteSelector />);
    const freq = screen.getByText(/Hz/);
    expect(freq.textContent).toContain('(fit)');
    const expected = (midiToFreq(21) * centsToFreqRatio(-28.3 + 5)).toFixed(2);
    expect(freq.textContent).toContain(`${expected} Hz (fit)`);
  });

  it('Grand during loading (fit unknown) falls back to the ET sum', () => {
    usePianoStore.getState().setGrandAvailable(true);
    usePianoStore.getState().setEngine('grand');
    expect(usePianoStore.getState().grandState).toBe('loading');
    usePianoStore.getState().selectKey(60);
    render(<NoteSelector />);
    const freq = screen.getByText(/Hz/);
    expect(freq.textContent).toContain('(fit)');
    expect(freq.textContent).toContain(freqText(60, 0));
  });
});
