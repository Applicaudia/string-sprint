// Centralized MIDI protocol constants (TypeScript guidelines §1 — no magic
// numbers). Used by the Web MIDI input path, its tests, and the virtual
// keyboard's velocity mapping.

// Channel-voice message status bytes (channel-agnostic — the channel nibble
// is masked off before comparison).
export const MIDI_COMMAND_MASK = 0xf0;
export const MIDI_NOTE_OFF = 0x80;
export const MIDI_NOTE_ON = 0x90;
export const MIDI_CONTROL_CHANGE = 0xb0;

// Byte-domain boundaries of the MIDI wire format.
export const MIDI_STATUS_BYTE_MIN = 0x80; // status bytes carry the high bit
export const MIDI_DATA_BYTE_MAX = 0x7f; // data bytes are 7-bit

// Continuous Controller #64 = sustain (hold) pedal. >= this value = down.
export const MIDI_CC_SUSTAIN_PEDAL = 64;
export const MIDI_SUSTAIN_ON_THRESHOLD = 64;

// Virtual-key pointer velocity mapping (M3 D13 fallback source): press
// depth 0..1 → 30..127, so plain clicks stay audible.
export const POINTER_VELOCITY_MIN = 30;
export const POINTER_VELOCITY_MAX = 127;
