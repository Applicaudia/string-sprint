// Web MIDI input (M3 D13): MIDI controllers drive the app with real strike
// velocity. Velocity is a Grand-engine concept (calibrated hammer speed);
// Synth ignores it. Started from the first user gesture (permission prompt +
// audio init both need one); silently absent when unsupported/denied.
//
// Channel-agnostic: note-on/note-off on any channel play/release keys; CC64
// (sustain pedal) drives the store's ∞ Sustain, matching the checkbox.
// Messages never inject notes or cut store state while a sweep take runs
// (R4: takes are analytically isolated) — but physical bookkeeping
// (ownership) still updates, so nothing latches across the take.
//
// Hot-unplug (Codex M3-4): each input owns the notes it is holding and its
// pedal-down state. A pitch is released only when its LAST owner lets go
// (two controllers may hold the same note); the pedal lifts only when the
// last pedal owner disappears. A gone controller can never leave the app
// sustaining forever or holding phantom notes.
import { usePianoStore } from '@/store/pianoStore';
import {
  MIDI_COMMAND_MASK,
  MIDI_CONTROL_CHANGE,
  MIDI_DATA_BYTE_MAX,
  MIDI_NOTE_OFF,
  MIDI_NOTE_ON,
  MIDI_STATUS_BYTE_MIN,
  MIDI_CC_SUSTAIN_PEDAL,
  MIDI_SUSTAIN_ON_THRESHOLD,
} from '@/types/midi';

let started = false;

export function startMidiInput(): void {
  if (started) return;
  started = true;
  const nav = navigator as Navigator & {
    requestMIDIAccess?: (opts?: { sysex: boolean }) => Promise<MIDIAccess>;
  };
  if (!nav.requestMIDIAccess) return;
  nav
    .requestMIDIAccess({ sysex: false })
    .then((access) => {
      // input.id → the notes that input is physically holding; pedal owners
      // tracked in a set (the store's ∞ Sustain flag is shared with the
      // on-screen checkbox, so ownership must be tracked here).
      const heldByInput = new Map<string, Set<number>>();
      const pedalOwners = new Set<string>();

      const connect = (input: MIDIInput) => {
        input.onmidimessage = (e: MIDIMessageEvent) => {
          handleMidiMessage(e.data, usePianoStore.getState(), {
            inputId: input.id,
            heldByInput,
            pedalOwners,
          });
        };
      };
      const disconnect = (inputId: string) => {
        disconnectInput(
          inputId,
          usePianoStore.getState(),
          heldByInput,
          pedalOwners,
        );
      };
      const sync = () => {
        const connected = new Set<string>();
        for (const input of access.inputs.values()) {
          connected.add(input.id);
          connect(input);
        }
        for (const id of [...heldByInput.keys(), ...pedalOwners]) {
          if (!connected.has(id)) disconnect(id);
        }
      };
      sync();
      // Hot-plug: new devices get connected; gone devices release their state.
      access.onstatechange = sync;

      // Sweep-take end reconciliation (delta review): store writes are
      // skipped mid-take, so a pedal pressed (or lifted) during a take would
      // otherwise stay lost — a steady pedal sends no further events, and the
      // later pedal-up's transition gate would see no change. When a take
      // ends, recompute the aggregate pedal from ownership.
      let prevPhase = usePianoStore.getState().sweepPhase;
      usePianoStore.subscribe((s) => {
        // Update prevPhase FIRST: setInfiniteSustain notifies subscribers
        // synchronously, and a nested invocation seeing the same
        // non-idle→idle transition would recurse forever (Codex M4 MED 7).
        const wasTaking = prevPhase !== 'idle';
        prevPhase = s.sweepPhase;
        if (wasTaking && s.sweepPhase === 'idle') {
          usePianoStore.getState().setInfiniteSustain(pedalOwners.size > 0);
        }
      });
    })
    .catch(() => {
      // No access (denied / unsupported) — the app stays keyboard-driven.
      // A later page load retries; there is no access object to observe a
      // mid-session permission re-grant.
    });
}

interface MidiStoreApi {
  sweepPhase: string;
  infiniteSustain: boolean;
  playNote: (midi: number, velocity?: number, opts?: { physical?: boolean }) => void;
  releaseNote: (midi: number) => void;
  stopNote: (midi: number) => void;
  setInfiniteSustain: (on: boolean) => void;
}

/** Pure-ish hot-unplug path split out for unit testing (jsdom has no Web
 *  MIDI — implementation-gate follow-up): releases the input's owned notes
 *  (only pitches NO other input still holds), removes its bookkeeping, and
 *  lifts the pedal when the last pedal owner vanishes. Mid-take, store
 *  mutations are skipped (R4) — bookkeeping still clears, so nothing
 *  latches; the take-end reconcile in startMidiInput fixes the pedal. */
export function disconnectInput(
  inputId: string,
  store: Pick<MidiStoreApi, 'sweepPhase' | 'stopNote' | 'setInfiniteSustain'>,
  heldByInput: Map<string, Set<number>>,
  pedalOwners: Set<string>,
): void {
  const idle = store.sweepPhase === 'idle';
  const held = heldByInput.get(inputId);
  if (held) {
    for (const midi of held) {
      // Release only if NO other input still holds the pitch.
      const stillHeld = [...heldByInput.entries()].some(
        ([id, keys]) => id !== inputId && keys.has(midi),
      );
      if (!stillHeld && idle) store.stopNote(midi);
    }
    heldByInput.delete(inputId);
  }
  if (pedalOwners.delete(inputId) && pedalOwners.size === 0 && idle) {
    // Last pedal owner gone: lift the pedal. There is no way to
    // distinguish the on-screen checkbox from a MIDI pedal, so lifting
    // unconditionally is the safe choice (a gone controller must not
    // leave the app sustaining forever).
    store.setInfiniteSustain(false);
  }
}

export interface MidiOwnership {
  inputId: string;
  heldByInput: Map<string, Set<number>>;
  pedalOwners: Set<string>;
}

/** Pure-ish handler split out for unit testing (jsdom has no Web MIDI).
 *  Takes the raw message bytes so the framing rules run in tests too.
 *  Ownership bookkeeping (heldByInput/pedalOwners) is updated here so the
 *  disconnect path knows what to release; a pitch/pedal mutation reaches the
 *  store only when its LAST owner changes state. */
export function handleMidiMessage(
  data: Uint8Array | null,
  store: MidiStoreApi,
  ownership: MidiOwnership,
): void {
  // Strict framing: the supported messages are 3 bytes — status byte with
  // the high bit set (≥ 0x80), two 7-bit data bytes (< 0x80). Anything else
  // is dropped. (Codex re-review HIGH 1: the status byte is NOT a data byte
  // — note-on 0x90 = 144 must pass.)
  if (!data || data.length !== 3) return;
  const [status, d1, d2] = data;
  if (status < MIDI_STATUS_BYTE_MIN || d1 > MIDI_DATA_BYTE_MAX || d2 > MIDI_DATA_BYTE_MAX) return;
  const command = status & MIDI_COMMAND_MASK;

  const sweepTake = store.sweepPhase !== 'idle';
  if (command === MIDI_NOTE_ON && d2 > 0) {
    const held = ownership.heldByInput.get(ownership.inputId) ?? new Set<number>();
    held.add(d1);
    ownership.heldByInput.set(ownership.inputId, held);
    if (!sweepTake) store.playNote(d1, d2, { physical: true });
  } else if (command === MIDI_NOTE_OFF || (command === MIDI_NOTE_ON && d2 === 0)) {
    // Note-off (or velocity-0 note-on). Bookkeeping always updates; the
    // store release happens only when no OTHER input still holds the pitch,
    // and is skipped entirely mid-take (R4).
    const held = ownership.heldByInput.get(ownership.inputId);
    held?.delete(d1);
    if (held && held.size === 0) ownership.heldByInput.delete(ownership.inputId);
    if (sweepTake) return;
    const stillHeld = [...ownership.heldByInput.entries()].some(
      ([id, keys]) => id !== ownership.inputId && keys.has(d1),
    );
    if (!stillHeld) store.releaseNote(d1);
  } else if (command === MIDI_CONTROL_CHANGE && d1 === MIDI_CC_SUSTAIN_PEDAL) {
    // Sustain pedal: >= 64 = down. The store flag reflects the AGGREGATE:
    // sustain stays on while ANY MIDI pedal is down (Codex re-review MED 5).
    if (d2 >= MIDI_SUSTAIN_ON_THRESHOLD) {
      ownership.pedalOwners.add(ownership.inputId);
      if (!sweepTake && !store.infiniteSustain) store.setInfiniteSustain(true);
    } else {
      ownership.pedalOwners.delete(ownership.inputId);
      // Write only on an aggregate TRANSITION — redundant store writes would
      // re-lift/re-press the shared ∞ Sustain flag on every duplicate event.
      const next = ownership.pedalOwners.size > 0;
      if (!sweepTake && next !== store.infiniteSustain) store.setInfiniteSustain(next);
    }
  }
  // Everything else (program change, other CCs, …) is ignored. Mid-take,
  // store mutations above are skipped but bookkeeping still advances, so no
  // ownership state latches across a take; the store-subscription in
  // startMidiInput reconciles the aggregate pedal the moment the take ends.
}
