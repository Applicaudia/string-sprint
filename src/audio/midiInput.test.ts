import { describe, it, expect } from 'vitest';
import { handleMidiMessage, disconnectInput, type MidiOwnership } from '@/audio/midiInput';

// MIDI message handling contract (M3 D13 + Codex fix rounds): channel-agnostic,
// strict 3-byte framing with the status byte ≥ 0x80 (Codex re-review HIGH 1 —
// the handler takes the RAW bytes so framing runs under test), ownership-aware
// release/pedal for multi-controller setups (MED 4/5), sweep isolation with
// continued bookkeeping (MED 6 / R4). The hot-unplug disconnect path lives in
// startMidiInput's closure (needs a real MIDIAccess — jsdom has none); the
// ownership bookkeeping it consumes is exercised here.
//
// NOTE: production shares ONE ownership state across inputs — tests build it
// the same way (one heldByInput/pedalOwners pair, multiple inputIds).

interface StoreMock {
  calls: Array<[string, number, number?]>;
  sweepPhase: string;
  infiniteSustain: boolean;
  playNote: (midi: number, velocity?: number, opts?: { physical?: boolean }) => void;
  releaseNote: (midi: number) => void;
  stopNote: (midi: number) => void;
  setInfiniteSustain: (on: boolean) => void;
}

function makeStore(sweepPhase = 'idle'): StoreMock {
  const calls: Array<[string, number, number?]> = [];
  let sustain = false;
  return {
    calls,
    sweepPhase,
    get infiniteSustain() {
      return sustain;
    },
    playNote(midi, velocity) {
      calls.push(['play', midi, velocity]);
    },
    releaseNote(midi) {
      calls.push(['release', midi]);
    },
    stopNote(midi) {
      calls.push(['stop', midi]);
    },
    setInfiniteSustain(on) {
      sustain = on;
      calls.push(['sustain', on ? 1 : 0]);
    },
  };
}

function makeOwnership(): MidiOwnership {
  return { inputId: 'in1', heldByInput: new Map(), pedalOwners: new Set() };
}

let store: StoreMock;
let own: MidiOwnership;
const msg = (bytes: number[], inputId = 'in1') =>
  handleMidiMessage(new Uint8Array(bytes), store, { ...own, inputId });

describe('MIDI input handling', () => {
  it('note-on with velocity plays physically and tracks ownership', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0x90, 60, 100]);
    expect(store.calls).toEqual([['play', 60, 100]]);
    expect(own.heldByInput.get('in1')).toEqual(new Set([60]));
  });

  it('is channel-agnostic (channel 15 behaves like channel 0)', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0x9f, 60, 80]);
    expect(store.calls).toEqual([['play', 60, 80]]);
    msg([0x8f, 60, 0]);
    expect(store.calls[1]).toEqual(['release', 60]);
  });

  it('strict framing: malformed frames are dropped (status < 0x80, wrong length, data > 127)', () => {
    store = makeStore();
    own = makeOwnership();
    handleMidiMessage(new Uint8Array([0x90, 60]), store, own); // 2 bytes
    handleMidiMessage(new Uint8Array([0x40, 60, 100]), store, own); // status < 0x80 (Codex HIGH 1 regression guard)
    handleMidiMessage(new Uint8Array([0x90, 200, 100]), store, own); // data byte > 127
    handleMidiMessage(null, store, own); // no data
    expect(store.calls).toEqual([]);
  });

  it('note-off goes through releaseNote; velocity-0 note-on counts as note-off', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0x80, 60, 64]);
    expect(store.calls).toEqual([['release', 60]]);
    msg([0x90, 60, 0]);
    expect(store.calls[1]).toEqual(['release', 60]);
  });

  it('sustain pedal: down sets sustain, up clears it', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0xb0, 64, 64]);
    msg([0xb0, 64, 63]);
    expect(store.calls).toEqual([['sustain', 1], ['sustain', 0]]);
    expect(own.pedalOwners.size).toBe(0);
  });

  it('a pitch is released only when its LAST holder lets go (shared ownership)', () => {
    store = makeStore();
    own = makeOwnership();
    // Two controllers share the production ownership state; both hold C4.
    own.heldByInput.set('in1', new Set([60]));
    own.heldByInput.set('in2', new Set([60]));
    msg([0x80, 60, 0], 'in1');
    expect(store.calls).toEqual([]); // in2 still holds it — no store release
    msg([0x80, 60, 0], 'in2');
    expect(store.calls).toEqual([['release', 60]]);
  });

  it('pedal reflects the AGGREGATE: lifting one pedal keeps sustain while another is down', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0xb0, 64, 127], 'in1');
    msg([0xb0, 64, 127], 'in2');
    expect(store.calls).toEqual([['sustain', 1]]);
    msg([0xb0, 64, 0], 'in1');
    expect(store.calls).toEqual([['sustain', 1]]); // in2 still down
    msg([0xb0, 64, 0], 'in2');
    expect(store.calls).toEqual([['sustain', 1], ['sustain', 0]]);
  });

  it('sweep take: no store mutations, but ownership bookkeeping still advances (R4 + MED 6)', () => {
    store = makeStore('holding');
    own = makeOwnership();
    msg([0x90, 60, 100]); // note-on — must not inject
    msg([0xb0, 64, 127]); // pedal — must not latch store state
    msg([0x80, 60, 0]); // note-off — bookkeeping only
    msg([0xb0, 64, 0]); // pedal up — bookkeeping only
    expect(store.calls).toEqual([]);
    expect(own.heldByInput.size).toBe(0); // tracked, not latched
    expect(own.pedalOwners.size).toBe(0);
  });

  it('unrelated CC/other messages are ignored', () => {
    store = makeStore();
    own = makeOwnership();
    msg([0xb0, 7, 100]); // volume CC
    msg([0xc0, 0, 0]); // program change
    expect(store.calls).toEqual([]);
  });
});

describe('disconnectInput (hot-unplug)', () => {
  it('releases a shared pitch only when the LAST holder disconnects', () => {
    store = makeStore();
    own = makeOwnership();
    own.heldByInput.set('in1', new Set([60]));
    own.heldByInput.set('in2', new Set([60]));
    disconnectInput('in1', store, own.heldByInput, own.pedalOwners);
    expect(store.calls).toEqual([]); // in2 still holds C4
    expect(own.heldByInput.has('in1')).toBe(false);
    disconnectInput('in2', store, own.heldByInput, own.pedalOwners);
    expect(store.calls).toEqual([['stop', 60]]);
    expect(own.heldByInput.size).toBe(0);
  });

  it('lifts the pedal only when the LAST pedal owner disconnects', () => {
    store = makeStore();
    own = makeOwnership();
    own.pedalOwners.add('in1');
    own.pedalOwners.add('in2');
    disconnectInput('in1', store, own.heldByInput, own.pedalOwners);
    expect(store.calls).toEqual([]); // in2 still owns the pedal
    disconnectInput('in2', store, own.heldByInput, own.pedalOwners);
    expect(store.calls).toEqual([['sustain', 0]]);
    expect(own.pedalOwners.size).toBe(0);
  });

  it('mid-take: clears bookkeeping but mutates NO store state (R4)', () => {
    store = makeStore('holding');
    own = makeOwnership();
    own.heldByInput.set('in1', new Set([60]));
    own.pedalOwners.add('in1');
    disconnectInput('in1', store, own.heldByInput, own.pedalOwners);
    expect(store.calls).toEqual([]); // no stopNote, no pedal lift mid-take
    expect(own.heldByInput.size).toBe(0); // bookkeeping cleared — nothing latches
    expect(own.pedalOwners.size).toBe(0);
  });
});
