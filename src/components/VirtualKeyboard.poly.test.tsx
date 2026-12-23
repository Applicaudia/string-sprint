// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { fireEvent, render, screen, act } from '@testing-library/react';
import React from 'react';
import VirtualKeyboard from './VirtualKeyboard';
import { usePianoStore } from '@/store/pianoStore';

// Epic: Optional Polyphony P2 — N-key lighting + the keyboardHeldRef Map
// (Enter and Space are two independent physical keys; the old single-value
// ref lost the first hold when the second key activated, latching it under
// ∞ Sustain — same bug class as the M3/M4 per-pointer map).

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.selectKey(null);
  s.setInfiniteSustain(false);
  s.setPolyphonic(true);
});

describe('VirtualKeyboard polyphony lighting (aria-pressed)', () => {
  it('lights N sounding keys at once', () => {
    render(<VirtualKeyboard />);
    act(() => {
      for (const midi of [60, 64, 67]) {
        usePianoStore.getState().playNote(midi, 80, { physical: true });
      }
    });
    for (const midi of [60, 64, 67]) {
      const key = document.querySelector(`[data-midi="${midi}"]`)!;
      expect(key.getAttribute('aria-pressed')).toBe('true');
    }
    // A non-sounding key stays unpressed.
    expect(document.querySelector('[data-midi="65"]')!.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('VirtualKeyboard Enter/Space dual hold (keyboardHeldRef Map)', () => {
  it('holds two keys via Enter and Space independently; each keyup releases only its own', () => {
    render(<VirtualKeyboard />);
    const c4 = screen.getByRole('button', { name: 'Play C4' });
    const e4 = screen.getByRole('button', { name: 'Play E4' });

    // Hold C4 with Enter, then (focus moves) hold E4 with Space.
    fireEvent.keyDown(c4, { key: 'Enter' });
    fireEvent.keyDown(e4, { key: ' ' });
    const tones = usePianoStore.getState().activeTones;
    expect(tones.has(60)).toBe(true);
    expect(tones.has(64)).toBe(true);

    // Enter's keyup arrives on the now-focused E4 — it must release the key
    // Enter was holding (C4), not the focused one.
    fireEvent.keyUp(e4, { key: 'Enter' });
    expect(usePianoStore.getState().activeTones.has(60)).toBe(false);
    expect(usePianoStore.getState().activeTones.has(64)).toBe(true);

    // Space's keyup releases Space's key.
    fireEvent.keyUp(e4, { key: ' ' });
    expect(usePianoStore.getState().activeTones.has(64)).toBe(false);
  });

  it('releases every keyboard-held key on window blur', () => {
    render(<VirtualKeyboard />);
    const c4 = screen.getByRole('button', { name: 'Play C4' });
    const e4 = screen.getByRole('button', { name: 'Play E4' });

    fireEvent.keyDown(c4, { key: 'Enter' });
    fireEvent.keyDown(e4, { key: ' ' });
    expect(usePianoStore.getState().activeTones.size).toBe(2);

    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(usePianoStore.getState().activeTones.size).toBe(0);
    expect(usePianoStore.getState().heldKeys.size).toBe(0);
  });

  it('auto-repeat re-strikes but never steals ownership (Codex poly review P2)', () => {
    render(<VirtualKeyboard />);
    const c4 = screen.getByRole('button', { name: 'Play C4' });
    const e4 = screen.getByRole('button', { name: 'Play E4' });

    fireEvent.keyDown(c4, { key: 'Enter' }); // C4 held by Enter
    fireEvent.keyDown(e4, { key: ' ' }); // E4 held by Space
    // Enter auto-repeat lands on the now-focused E4 — must re-strike, not
    // overwrite Space's ownership.
    fireEvent.keyDown(e4, { key: 'Enter', repeat: true });

    fireEvent.keyUp(e4, { key: 'Enter' }); // releases what ENTER holds (C4)
    expect(usePianoStore.getState().activeTones.has(60)).toBe(false);
    expect(usePianoStore.getState().activeTones.has(64)).toBe(true); // Space's hold survives
  });

  it('window keyup backstop releases holds when focus left the key element', () => {
    render(<VirtualKeyboard />);
    const c4 = screen.getByRole('button', { name: 'Play C4' });
    fireEvent.keyDown(c4, { key: 'Enter' });
    expect(usePianoStore.getState().activeTones.has(60)).toBe(true);

    // Focus moved to another control mid-press: the keyup never reaches the
    // key element. The window-level backstop must still end the hold.
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' }));
    });
    expect(usePianoStore.getState().activeTones.has(60)).toBe(false);
    expect(usePianoStore.getState().heldKeys.size).toBe(0);
  });
});
