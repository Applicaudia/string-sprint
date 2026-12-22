// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import App from './App';
import { usePianoStore } from '@/store/pianoStore';

// Epic: Optional Polyphony P2 — "Polyphonic" checkbox in the App controls
// bar, copying the ∞ Sustain label pattern.

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

beforeEach(() => {
  usePianoStore.getState().stopAll();
  usePianoStore.getState().setInfiniteSustain(false);
  usePianoStore.getState().setPolyphonic(false);
});

describe('App Polyphonic checkbox (controls bar)', () => {
  it('toggles the store polyphonic flag', () => {
    render(<App />);
    const checkbox = screen.getByTestId('polyphonic-checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(false); // D4: defaults OFF per reload

    fireEvent.click(checkbox);
    expect(usePianoStore.getState().polyphonic).toBe(true);
    expect(checkbox.checked).toBe(true);

    fireEvent.click(checkbox);
    expect(usePianoStore.getState().polyphonic).toBe(false);
  });

  it('sits next to ∞ Sustain in the controls bar with a label', () => {
    const { container } = render(<App />);
    const bar = container.querySelector('[data-testid="controls-bar"]')!;
    expect(bar.textContent).toContain('∞ Sustain');
    expect(bar.textContent).toContain('Polyphonic');
    // Accessible name (guidelines §16): the checkbox is labelled.
    expect(screen.getByLabelText('Polyphonic')).toBeTruthy();
  });
});
