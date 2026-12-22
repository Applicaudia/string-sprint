// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import React from 'react';
import NoteSelector from './NoteSelector';
import { usePianoStore } from '@/store/pianoStore';

// Epic: Optional Polyphony P2 — NoteSelector's PTA indicator follows the
// selected key among N sounding tones (reads activeTones.has(selectedKeyId),
// expected free — regression guard for the polyphonic store change).

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.selectKey(null);
  s.setPolyphonic(true);
});

describe('NoteSelector polyphony lighting', () => {
  it('shows the PTA indicator for the selected key among N sounding tones', () => {
    render(<NoteSelector />);
    act(() => {
      for (const midi of [60, 64, 67]) {
        usePianoStore.getState().playNote(midi, 80, { physical: true });
      }
      usePianoStore.getState().selectKey(64);
    });

    // Selected key is one of the sounding keys → PTA (tone active).
    const indicator = screen.getByText(/^PTA:/);
    expect(indicator.className).toContain('active');

    // Selected key is NOT sounding → plain B.
    act(() => {
      usePianoStore.getState().selectKey(65);
    });
    expect(screen.getByText(/^B:/).className).not.toContain('active');
  });
});
