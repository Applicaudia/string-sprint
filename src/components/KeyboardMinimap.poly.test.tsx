// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import React from 'react';
import KeyboardMinimap from './KeyboardMinimap';
import { usePianoStore } from '@/store/pianoStore';

// Epic: Optional Polyphony P2 — the minimap lights N sounding keys at once.
// It reads activeTones.has(midi) per cell, so this is expected to work free;
// the test proves it (regression guard for the polyphonic store change).
// Lit = the cell's background carries the accent-muted fallback (white) or
// accent-dim fallback (black) — asserted via data-minimap-midi, no layout math.

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.selectKey(null);
  s.setPolyphonic(true);
});

function litMidis(container: HTMLElement): number[] {
  return [...container.querySelectorAll('[data-minimap-midi]')]
    .filter((el) => {
      const bg = el.getAttribute('style') ?? '';
      return bg.includes('rgba(74, 158, 255, 0.5)') || bg.includes('rgba(74, 158, 255, 0.7)');
    })
    .map((el) => Number(el.getAttribute('data-minimap-midi')));
}

describe('KeyboardMinimap polyphony lighting', () => {
  it('lights exactly the N sounding keys', () => {
    const { container } = render(<KeyboardMinimap onJumpToNote={() => {}} />);
    expect(litMidis(container)).toEqual([]);

    const chord = [60, 64, 61]; // white, white, black — exercises both cell types
    act(() => {
      for (const midi of chord) {
        usePianoStore.getState().playNote(midi, 80, { physical: true });
      }
    });
    expect(litMidis(container).sort((a, b) => a - b)).toEqual([60, 61, 64]);
  });
});
