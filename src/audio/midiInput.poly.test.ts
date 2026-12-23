import { describe, it, expect, beforeEach } from 'vitest';
import { handleMidiMessage, type MidiOwnership } from '@/audio/midiInput';
import { usePianoStore } from '@/store/pianoStore';

// Epic: Optional Polyphony P2 — ZERO-CHANGE PROOF for MIDI input (plan D2):
// the existing M3 handler (channel-agnostic, last-owner release, aggregate
// pedal) drives the polyphonic store unmodified. Two-controller style tests
// against the REAL store (not a mock) so the additive behavior is visible
// end to end.
//
// NOTE: production shares ONE ownership state across inputs — tests build it
// the same way (one heldByInput/pedalOwners pair, multiple inputIds).

/** Live store adapter: the handler reads sweepPhase/infiniteSustain per
 *  event, so it must see CURRENT state, not a getState() snapshot. */
const store = {
  get sweepPhase() {
    return usePianoStore.getState().sweepPhase;
  },
  get infiniteSustain() {
    return usePianoStore.getState().infiniteSustain;
  },
  playNote: (midi: number, velocity?: number, opts?: { physical?: boolean }) =>
    usePianoStore.getState().playNote(midi, velocity, opts),
  releaseNote: (midi: number) => usePianoStore.getState().releaseNote(midi),
  stopNote: (midi: number) => usePianoStore.getState().stopNote(midi),
  setInfiniteSustain: (on: boolean) => usePianoStore.getState().setInfiniteSustain(on),
};

let ownership: MidiOwnership;

const send = (bytes: number[], inputId: string) =>
  handleMidiMessage(new Uint8Array(bytes), store, { ...ownership, inputId });

beforeEach(() => {
  const s = usePianoStore.getState();
  s.stopAll();
  s.setInfiniteSustain(false);
  s.setPolyphonic(true);
  ownership = { inputId: 'ctrl1', heldByInput: new Map(), pedalOwners: new Set() };
});

describe('MIDI input drives the polyphonic store unchanged (two controllers)', () => {
  it('two controllers hold different notes: both sound; each release cuts only its own', () => {
    send([0x90, 60, 100], 'ctrl1');
    send([0x90, 64, 90], 'ctrl2');
    const tones = usePianoStore.getState().activeTones;
    expect(tones.size).toBe(2);
    expect(tones.has(60)).toBe(true);
    expect(tones.has(64)).toBe(true);

    send([0x80, 60, 0], 'ctrl1');
    expect(usePianoStore.getState().activeTones.has(60)).toBe(false);
    expect(usePianoStore.getState().activeTones.has(64)).toBe(true);
  });

  it('two controllers strike the SAME pitch: re-strike identity, release on last note-off', () => {
    send([0x90, 60, 100], 'ctrl1');
    send([0x90, 60, 80], 'ctrl2');
    // Same pitch struck twice → one tone (re-strike replaced it, not a clone).
    expect(usePianoStore.getState().activeTones.size).toBe(1);

    send([0x80, 60, 0], 'ctrl1');
    expect(usePianoStore.getState().activeTones.has(60)).toBe(true); // ctrl2 still holds

    send([0x80, 60, 0], 'ctrl2');
    expect(usePianoStore.getState().activeTones.has(60)).toBe(false);
  });

  it('MIDI pedal aggregate works with N polyphonic tones (CC64 down/up)', () => {
    send([0x90, 60, 100], 'ctrl1');
    send([0x90, 64, 90], 'ctrl2');
    send([0xb0, 64, 127], 'ctrl1'); // pedal down
    expect(usePianoStore.getState().infiniteSustain).toBe(true);

    send([0x80, 60, 0], 'ctrl1');
    send([0x80, 64, 0], 'ctrl2');
    // Pedal down: releases are deferred, tones keep sounding.
    expect(usePianoStore.getState().activeTones.size).toBe(2);
    expect(usePianoStore.getState().pedalDeferred.size).toBe(2);

    send([0xb0, 64, 0], 'ctrl1'); // pedal up (last owner)
    expect(usePianoStore.getState().infiniteSustain).toBe(false);
    expect(usePianoStore.getState().activeTones.size).toBe(0);
  });
});
