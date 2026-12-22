// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, act } from '@testing-library/react';
import React from 'react';
import KeyboardMinimap from './KeyboardMinimap';
import { usePianoStore } from '@/store/pianoStore';
import { NUM_KEYS } from '@/types';
import { isBlackKey, midiAtIndex } from '@/model/pianoNotes';

// Epic: Optional Polyphony P2 — the minimap lights N sounding keys at once.
// It reads activeTones.has(midi) per cell, so this is expected to work free;
// the test proves it (regression guard for the polyphonic store change).

/** White-key index of a midi (mirrors the component's own layout loop). */
function whiteIndexOf(midi: number): number {
  let idx = 0;
  for (let i = 0; i < NUM_KEYS; i++) {
    const m = midiAtIndex(i);
    if (m === midi) return idx;
    if (!isBlackKey(m)) idx++;
  }
  return -1;
}

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.selectKey(null);
  s.setPolyphonic(true);
});

/** The active-cell style: accent-muted with that exact fallback rgb. */
function activeCells(container: HTMLElement): Element[] {
  return [...container.querySelectorAll('[role="slider"] > div')].filter((el) =>
    el.getAttribute('style')?.includes('rgba(74, 158, 255, 0.5)'),
  );
}

describe('KeyboardMinimap polyphony lighting', () => {
  it('lights N sounding keys at once', () => {
    const { container } = render(<KeyboardMinimap onJumpToNote={() => {}} />);
    expect(activeCells(container)).toHaveLength(0);

    act(() => {
      for (const midi of [60, 64, 67]) {
        usePianoStore.getState().playNote(midi, 80, { physical: true });
      }
    });
    const cells = activeCells(container);
    expect(cells).toHaveLength(3);

    // The lit cells sit at the white-key slots of exactly the sounding midis.
    let whiteCount = 0;
    for (let i = 0; i < NUM_KEYS; i++) if (!isBlackKey(midiAtIndex(i))) whiteCount++;
    const whiteKeyW = 320 / whiteCount; // component: totalWidth / whiteCount
    const litLefts = cells.map((el) =>
      Number(/left:\s*([\d.]+)px/.exec(el.getAttribute('style') ?? '')?.[1]),
    );
    for (const midi of [60, 64, 67]) {
      const expected = whiteIndexOf(midi) * whiteKeyW;
      expect(litLefts.some((left) => Math.abs(left - expected) < 0.5)).toBe(true);
    }
  });
});
