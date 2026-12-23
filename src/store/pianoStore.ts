import { create } from 'zustand';
import {
  PianoKey,
  ToneConfig,
  PianoProfileName,
  RigaudParams,
  TuningSimPhase,
  StretchStrategy,
  TuningSimResults,
  AUDIO_CONFIG,
  PIANO_PROFILE_NAMES,
  NUM_KEYS,
  TUNING_SIM_CENTS_RANGE,
  SweepPhase,
  SweepRange,
  SWEEP_CONFIG,
  EngineId,
  GrandEngineState,
  MIDI_A0,
  MIDI_C8,
} from '@/types';
import { PIANO_B_PROFILES } from '@/bCoefficients/profiles';
import { clampVelocity, DEFAULT_VELOCITY } from '@/audio/velocity';
import type { HelpSectionId } from '@/components/helpContent';
import { generateProfile, DEFAULT_RIGAUD_PARAMS } from '@/bCoefficients/rigaud';
import { generateKeys, midiToFreq, keyIndexOf } from '@/model/pianoNotes';
import { computeTargets, computeResults } from '@/tuning/stretchTargets';
import {
  getStretchPreset,
  presetCentsForMidi,
  type StretchPresetId,
} from '@/tuning/referenceStretches';

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

interface PianoState {
  // Audio
  isAudioInitialized: boolean;
  masterVolume: number;
  sustainDuration: number;
  numPartials: number;

  // Tone engine selection (Synth default; Grand is capability-probe-gated)
  engine: EngineId;
  /** Grand payload lifecycle — drives the engine router during the async
   *  load window and powers the loading/error UX. */
  grandState: GrandEngineState;
  /** Human-readable reason for the last Grand load failure (null otherwise). */
  grandError: string | null;
  /** TD-UI-030: reason for the last Grand RETUNE failure (null otherwise).
   *  A failed retune keeps the old node — the engine stays playable, so this
   *  is a non-fatal notice, not the grandError fallback path. Cleared on the
   *  next successful retune and on engine/profile changes. */
  grandRetuneError: string | null;
  /** M4 D16/D18 capability probe result (wasm SIMD + AudioWorklet + secure
   *  context). null = not probed yet; false = probe failed (Grand option
   *  hidden, setEngine('grand') refused). Payload LOAD failures do NOT
   *  touch this — the option stays visible for retry (M1 contract). */
  grandAvailable: boolean | null;

  // Reference frequency
  referenceFreq: number;

  // B coefficients
  activeProfile: PianoProfileName;
  customParams: RigaudParams;
  useCustomProfile: boolean;

  // Piano keys
  keys: PianoKey[];

  // Selection
  selectedKeyId: number | null;

  // Active tones
  activeTones: Map<number, ToneConfig>;

  // Envelope mode
  infiniteSustain: boolean;
  /** Optional polyphony (epic D2/D4): when true, physical playNote strikes
   *  ADD to the sounding set (capped at AUDIO_CONFIG.MAX_POLYPHONY) instead
   *  of replacing the whole map. Defaults OFF every reload (no persistence
   *  convention, same as engine choice). Toggling never cuts sounding
   *  tones — only the next playNote consults the flag. */
  polyphonic: boolean;
  /** Keys physically held down (pointer or MIDI note-on, pedal not yet
   *  considered). Sustain-pedal semantics live in releaseNote. */
  heldKeys: Set<number>;
  /** Notes released while the sustain pedal (∞ Sustain) was down — kept
   *  sounding until the pedal lifts (released by setInfiniteSustain(false)). */
  pedalDeferred: Set<number>;

  // Tuning simulation — game phase
  tuningSimPhase: TuningSimPhase;
  tuningSimStretch: StretchStrategy;
  tuningSimTargets: number[];
  tuningSimUserCommits: Map<number, number>;
  tuningSimResults: TuningSimResults | null;
  tuningSimTargetMidi: number | null;
  tuningSimCompleted: Set<number>;

  // UI state
  isBCurveEditorOpen: boolean;
  isHelpOpen: boolean;
  helpInitialSection: HelpSectionId | null;

  // Sweep take (sequential key player)
  sweepPhase: SweepPhase;
  /** MIDI note currently sounding in the take (null when none). */
  sweepMidi: number | null;
  /** 0-based index of the note the take is on (0..noteCount-1). */
  sweepNoteIndex: number;
  sweepNoteDuration: number;
  sweepPauseDuration: number;
  /** Which keys the take plays (see SweepRange). Frozen during a take. */
  sweepRange: SweepRange;
  /** Wall-clock ms timestamp of take start (drift-immune ETA source). */
  sweepStartedAt: number | null;
  /** Wall-clock ms timestamp of the last take-state change. */
  sweepPhaseChangedAt: number | null;

  /** Stretch preset currently applied to key centsOffsets (global key-offset
   *  state — reset by tuning-sim actions, not owned by the sweep). */
  appliedStretchPreset: StretchPresetId;
}

const DEFAULT_STRETCH_STRATEGY: StretchStrategy = { kind: 'equal' };

const DEFAULT_PIANO_STATE: PianoState = {
  isAudioInitialized: false,
  masterVolume: 0.5,
  sustainDuration: 2.0,
  numPartials: AUDIO_CONFIG.MAX_PARTIALS,
  engine: 'synth',
  grandState: 'idle',
  grandError: null,
  grandRetuneError: null,
  grandAvailable: null,
  referenceFreq: 440,
  activeProfile: PIANO_PROFILE_NAMES.UPRIGHT,
  customParams: { ...DEFAULT_RIGAUD_PARAMS[PIANO_PROFILE_NAMES.UPRIGHT] },
  useCustomProfile: false,
  keys: generateKeys(PIANO_B_PROFILES[PIANO_PROFILE_NAMES.UPRIGHT]),
  selectedKeyId: null,
  activeTones: new Map(),
  infiniteSustain: false,
  polyphonic: false,
  heldKeys: new Set(),
  pedalDeferred: new Set(),
  tuningSimPhase: 'idle',
  tuningSimStretch: DEFAULT_STRETCH_STRATEGY,
  tuningSimTargets: new Array(NUM_KEYS).fill(0),
  tuningSimUserCommits: new Map(),
  tuningSimResults: null,
  tuningSimTargetMidi: null,
  tuningSimCompleted: new Set(),
  isBCurveEditorOpen: false,
  isHelpOpen: false,
  helpInitialSection: null,
  sweepPhase: 'idle',
  sweepMidi: null,
  sweepNoteIndex: 0,
  sweepNoteDuration: SWEEP_CONFIG.DEFAULT_DURATION_S,
  sweepPauseDuration: SWEEP_CONFIG.DEFAULT_PAUSE_S,
  sweepRange: 'standard88',
  sweepStartedAt: null,
  sweepPhaseChangedAt: null,
  appliedStretchPreset: 'none',
};

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

interface PianoActions {
  initAudio: () => void;
  /** Select the tone engine. Guards (M1 design P2/P3 + M4 D16/D18): Grand
   *  requires a capable browser (probe), a quiet offset-editing state (no
   *  sweep take / tuning sim running), and is refused while a load is
   *  already in flight. */
  setEngine: (engine: EngineId) => void;
  /** Router callbacks for the async Grand payload load. */
  grandLoadSucceeded: () => void;
  grandLoadFailed: (message: string) => void;
  /** TD-UI-030: non-fatal retune-failure notice (old node kept, engine
   *  playable); cleared by grandRetuneRecovered on the next success. */
  grandRetuneFailed: (message: string) => void;
  grandRetuneRecovered: () => void;
  /** Capability probe result (grandCapability.ts), injected once at app
   *  start; tests inject directly. */
  setGrandAvailable: (available: boolean) => void;
  setProfile: (name: PianoProfileName) => void;
  selectKey: (midi: number | null) => void;
  playNote: (midi: number, velocity?: number, opts?: { physical?: boolean }) => void;
  playCustomTone: (midi: number, config: ToneConfig) => void;
  /** Physical key release (pointer up, MIDI note-off): with the sustain
   *  pedal down the note is DEFERRED (keeps sounding) instead of stopped. */
  releaseNote: (midi: number) => void;
  stopNote: (midi: number) => void;
  stopAll: () => void;
  setCentsOffset: (midi: number, cents: number) => void;
  setMasterVolume: (v: number) => void;
  setNumPartials: (n: number) => void;
  setInfiniteSustain: (value: boolean) => void;
  /** Optional polyphony checkbox (epic D4: no persistence — OFF per reload).
   *  Toggling never cuts sounding tones. */
  setPolyphonic: (value: boolean) => void;
  setCustomParam: (key: keyof RigaudParams, value: number) => void;
  setUseCustomProfile: (use: boolean) => void;
  toggleBCurveEditor: () => void;
  openHelp: (section?: HelpSectionId) => void;
  closeHelp: () => void;
  startTuningSim: () => void;
  stopTuningSim: () => void;
  commitNote: (midi: number) => void;
  revealResults: () => void;
  backToPlaying: () => void;
  randomizeUncommitted: () => void;
  setTuningSimTarget: (midi: number) => void;
  resetTuning: () => void;
  setReferenceFreq: (freq: number) => void;
  setSweepNoteDuration: (s: number) => void;
  setSweepPauseDuration: (s: number) => void;
  setSweepRange: (range: SweepRange) => void;
  setSweepTakeState: (state: { phase: SweepPhase; midi: number | null; noteIndex: number }) => void;
  beginSweepTake: () => void;
  resetSweepTake: () => void;
  applyStretchPreset: (id: StretchPresetId) => void;
}

type PianoStore = PianoState & PianoActions;

// ---------------------------------------------------------------------------
// Selector: are the key offsets owned by a running take or the tuning sim?
// ---------------------------------------------------------------------------

/** True while a sweep take runs or the tuning sim owns the key offsets.
 *  Shared by the offset-editing store guards and the UI disabled states so
 *  controls and actions can never disagree. */
export function isOffsetEditingLocked(s: PianoState): boolean {
  return s.sweepPhase !== 'idle' || s.tuningSimPhase !== 'idle';
}

// ---------------------------------------------------------------------------
// Helper: regenerate keys preserving centsOffsets
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Strike identity: every playNote/playCustomTone bumps a module-level
// sequence so the router can re-trigger an already-sounding note when a new
// strike arrives (e.g. pedal swallowed the release, harder re-strike lands).
// ---------------------------------------------------------------------------

let strikeSeq = 0;

// ---------------------------------------------------------------------------
// Helper: oldest still-sounding tone for polyphony cap eviction (epic D1).
// playNote stamps monotonic strikes, so the just-struck tone always has the
// highest seq and can never evict itself.
// ---------------------------------------------------------------------------

function oldestSoundingMidi(tones: Map<number, ToneConfig>): number | null {
  let oldest: number | null = null;
  let oldestStrike = Infinity;
  for (const [midi, tone] of tones) {
    // `?? 0` is a dead defense (every activeTones writer stamps strike) —
    // kept because the semantics are right: missing strike = oldest.
    const strike = tone.strike ?? 0;
    if (strike < oldestStrike) {
      oldestStrike = strike;
      oldest = midi;
    }
  }
  return oldest;
}

// ---------------------------------------------------------------------------
// Helper: regenerate keys preserving centsOffsets
// ---------------------------------------------------------------------------

function regenerateKeys(
  bProfile: number[],
  prevKeys: PianoKey[],
  a4: number = 440,
): PianoKey[] {
  const offsets = new Map<number, number>();
  for (const k of prevKeys) {
    offsets.set(k.midiNote, k.centsOffset);
  }
  const fresh = generateKeys(bProfile, a4);
  return fresh.map((k) => ({
    ...k,
    centsOffset: offsets.get(k.midiNote) ?? 0,
  }));
}

// ---------------------------------------------------------------------------
// Helper: current B profile (preset or custom)
// ---------------------------------------------------------------------------

function currentBProfile(state: PianoState): number[] {
  return state.useCustomProfile
    ? generateProfile(state.customParams)
    : PIANO_B_PROFILES[state.activeProfile];
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const usePianoStore = create<PianoStore>()((set, get) => ({
  ...DEFAULT_PIANO_STATE,

  initAudio: () => {
    set({ isAudioInitialized: true });
  },

  setEngine: (engine: EngineId) => {
    if (engine === get().engine) return;
    if (engine === 'grand') {
      // Capability gate (M4 D16/D18, replaces the M1 DEV flag): Grand
      // enters only when the browser probed capable (wasm SIMD +
      // AudioWorklet + secure context — grandCapability.ts). Probe-FAIL =
      // option hidden, engine entry refused; payload LOAD-failure is the
      // separate grandState 'error' path, which keeps the option visible
      // (M1 retry contract). DEV builds default-probe like prod; tests
      // inject the result via setGrandAvailable.
      if (get().grandAvailable !== true) return;
      // Sweep takes stay Synth-only (R4). The tuning game IS allowed in
      // Grand since M2 (offsets drive the engine's cents transform), so the
      // old tuningSimPhase pick-block is gone.
      if (get().sweepPhase !== 'idle') return;
      // Atomic tone drop: Grand renders only the 88 standard keys — a
      // sustained sub-A0 tone or a Synth-only custom tone (e.g. Crazy
      // Strobe) would survive the handoff as an unplayable stuck entry.
      // Ghost-key invariant (epic P1, review round 2): the tones the
      // handoff drops lose their heldKeys/pedalDeferred bookkeeping too —
      // same stale-entry class the playNote/playCustomTone paths fix.
      const heldKeys = new Set(get().heldKeys);
      const pedalDeferred = new Set(get().pedalDeferred);
      const activeTones = new Map<number, ToneConfig>();
      for (const [midi, tone] of get().activeTones) {
        if (midi >= MIDI_A0 && midi <= MIDI_C8) activeTones.set(midi, tone);
        else {
          heldKeys.delete(midi);
          pedalDeferred.delete(midi);
        }
      }
      // A sub-A0 selection would be a silent, editable dead key in Grand.
      const selectedKeyId = get().selectedKeyId;
      const clampedSelection =
        selectedKeyId !== null && selectedKeyId < MIDI_A0 ? MIDI_A0 : selectedKeyId;
      set({
        engine,
        grandState: 'loading',
        grandError: null,
        grandRetuneError: null,
        activeTones,
        heldKeys,
        pedalDeferred,
        ...(clampedSelection !== selectedKeyId ? { selectedKeyId: clampedSelection } : {}),
      });
    } else {
      set({ engine, grandState: 'idle', grandError: null, grandRetuneError: null });
    }
  },

  grandLoadSucceeded: () => {
    if (get().engine !== 'grand' || get().grandState !== 'loading') return;
    set({ grandState: 'ready' });
  },

  grandLoadFailed: (message: string) => {
    if (get().engine !== 'grand') return;
    // Graceful fallback: Synth stays usable, reason surfaces in the UI.
    // Leaving Grand always clears the retune notice too (TD-UI-030).
    set({ engine: 'synth', grandState: 'error', grandError: message, grandRetuneError: null });
  },

  /** TD-UI-030: a failed retune keeps the old node (engine playable) — the
   *  reason surfaces as a non-fatal inline notice, cleared on the next
   *  successful retune. */
  grandRetuneFailed: (message: string) => {
    if (get().engine !== 'grand') return;
    set({ grandRetuneError: message });
  },

  grandRetuneRecovered: () => {
    if (get().grandRetuneError === null) return;
    set({ grandRetuneError: null });
  },
  setGrandAvailable: (available: boolean) => {
    set({ grandAvailable: available });
  },

  setProfile: (name: PianoProfileName) => {
    const { keys, useCustomProfile } = get();
    // Picking a profile while Grand is active exits Grand in the SAME set —
    // no render frame may show profile X running on the Grand engine.
    // grandError always clears: a stale failure banner must not outlive the
    // session that caused it.
    const engineReset: Partial<PianoState> = get().engine === 'grand'
      ? { engine: 'synth', grandState: 'idle', grandError: null, grandRetuneError: null }
      : { grandError: null, grandRetuneError: null };
    if (useCustomProfile) {
      const bProfile = generateProfile(DEFAULT_RIGAUD_PARAMS[name]);
      set({
        activeProfile: name,
        customParams: { ...DEFAULT_RIGAUD_PARAMS[name] },
        keys: regenerateKeys(bProfile, keys, get().referenceFreq),
        ...engineReset,
      });
    } else {
      const bProfile = PIANO_B_PROFILES[name];
      set({
        activeProfile: name,
        customParams: { ...DEFAULT_RIGAUD_PARAMS[name] },
        keys: regenerateKeys(bProfile, keys, get().referenceFreq),
        ...engineReset,
      });
    }
  },

  selectKey: (midi: number | null) => {
    // Grand exposes only the 88 standard keys — clamping here keeps the
    // roving tabindex and the minimap from landing on a dead sub-A0 key.
    const { engine } = get();
    if (midi !== null && engine === 'grand' && midi < MIDI_A0) midi = MIDI_A0;
    set({ selectedKeyId: midi });
  },

  playNote: (
    midi: number,
    velocity = DEFAULT_VELOCITY,
    { physical = false }: { physical?: boolean } = {},
  ) => {
    const { keys, numPartials, sustainDuration, referenceFreq, infiniteSustain, engine, polyphonic } = get();
    const keyIndex = keyIndexOf(midi);
    const key = keys[keyIndex];
    if (!key) return;
    // Grand mode exposes 88 keys: sub-A0 keys are dead (M1 design D3) and
    // notes above C8 have no string either — both would be phantom tones
    // (in the store, silent in the engine).
    if (engine === 'grand' && (midi < MIDI_A0 || midi > MIDI_C8)) return;

    const tone: ToneConfig = {
      frequency: midiToFreq(midi, referenceFreq),
      B: key.B,
      centsOffset: key.centsOffset,
      numPartials,
      sustainDuration,
      infiniteSustain: Boolean(infiniteSustain),
      velocity: clampVelocity(velocity),
      strike: ++strikeSeq,
    };

    // Held-keys bookkeeping (both modes): a new strike supersedes any
    // previous press of this key — ONLY a physical press acquires held-key
    // ownership (a programmatic retrigger — jog wheel, basslines — must
    // never become an un-stoppable "held" tone under ∞ Sustain; Codex
    // re-review HIGH 3). A new strike also clears any stale deferred-release
    // entry for the key (Codex re-review HIGH 2: re-strike while the pedal
    // is down must not inherit the previous press's pending release, or
    // lifting the pedal would cut the physically-held re-strike).
    const heldKeys = new Set(get().heldKeys);
    if (physical) heldKeys.add(midi);
    const pedalDeferred = new Set(get().pedalDeferred);
    pedalDeferred.delete(midi);

    if (polyphonic) {
      // Polyphonic (epic P1, owner D1): the strike ADDS to the sounding set
      // instead of replacing it. On overflow the OLDEST still-sounding tone
      // is evicted (smallest strike seq — see oldestSoundingMidi).
      const nextTones = new Map(get().activeTones);
      nextTones.set(midi, tone);
      const evicted: number[] = [];
      while (nextTones.size > AUDIO_CONFIG.MAX_POLYPHONY) {
        const oldest = oldestSoundingMidi(nextTones);
        if (oldest === null) break;
        nextTones.delete(oldest);
        evicted.push(oldest);
      }
      // Ghost-key fix: an evicted tone leaves NO held/pedal bookkeeping —
      // the entries exist to manage that tone's release, and the tone is
      // gone. A stale pedalDeferred entry would otherwise cut an unrelated
      // tone later struck at the same key when the pedal lifts (audible
      // ghost); a stale heldKeys entry would grow pedalDeferred on release.
      for (const evictedMidi of evicted) {
        heldKeys.delete(evictedMidi);
        pedalDeferred.delete(evictedMidi);
      }
      set({ activeTones: nextTones, heldKeys, pedalDeferred });
      return;
    }

    // Monophonic: stop any existing tone, play only the new one.
    // Ghost-key fix (epic P1, unconditional — pre-existing bug, becomes
    // audible under polyphony): every previously sounding key other than
    // the struck one just lost its tone — its held/pedal bookkeeping goes
    // with it (same stale-entry ghost as the eviction path above).
    const nextTones = new Map<number, ToneConfig>([[midi, tone]]);
    for (const prevMidi of get().activeTones.keys()) {
      if (prevMidi !== midi) {
        heldKeys.delete(prevMidi);
        pedalDeferred.delete(prevMidi);
      }
    }
    set({ activeTones: nextTones, heldKeys, pedalDeferred });
  },

  releaseNote: (midi: number) => {
    const { heldKeys, pedalDeferred, infiniteSustain } = get();
    if (!heldKeys.has(midi) && !pedalDeferred.has(midi) && !get().activeTones.has(midi)) return;
    const nextHeld = new Set(heldKeys);
    nextHeld.delete(midi);
    if (infiniteSustain) {
      // Pedal down: the note keeps sounding; its release is deferred until
      // the pedal lifts (setInfiniteSustain(false)).
      const nextDeferred = new Set(pedalDeferred);
      nextDeferred.add(midi);
      set({ heldKeys: nextHeld, pedalDeferred: nextDeferred });
    } else {
      const nextDeferred = new Set(pedalDeferred);
      nextDeferred.delete(midi);
      const nextTones = new Map(get().activeTones);
      nextTones.delete(midi);
      set({ heldKeys: nextHeld, pedalDeferred: nextDeferred, activeTones: nextTones });
    }
  },

  playCustomTone: (midi: number, config: ToneConfig) => {
    // Synth-only: basslines/Crazy Strobe produce analytically exact custom
    // partial tones the physical Grand engine cannot render (it ignores the
    // config and strikes its fitted pitch). The UI hides those controls in
    // Grand — this store guard covers any other caller (gating lives in
    // state mutations, not just visibility).
    if (get().engine === 'grand') return;
    // Monophonic: stop any existing tone, play only the new one. Ghost-key
    // fix (epic P1, unconditional): the replace evicts every previous
    // tone — its key's held/pedal bookkeeping goes with it, so a stale
    // deferral can never cut this custom tone on pedal-up.
    const heldKeys = new Set(get().heldKeys);
    const pedalDeferred = new Set(get().pedalDeferred);
    for (const prevMidi of get().activeTones.keys()) {
      heldKeys.delete(prevMidi);
      pedalDeferred.delete(prevMidi);
    }
    set({
      activeTones: new Map([[midi, { ...config, strike: ++strikeSeq }]]),
      heldKeys,
      pedalDeferred,
    });
  },

  stopNote: (midi: number) => {
    const { activeTones, heldKeys, pedalDeferred } = get();
    if (!activeTones.has(midi) && !heldKeys.has(midi) && !pedalDeferred.has(midi)) return;
    const nextTones = new Map(activeTones);
    nextTones.delete(midi);
    const nextHeld = new Set(heldKeys);
    nextHeld.delete(midi);
    const nextDeferred = new Set(pedalDeferred);
    nextDeferred.delete(midi);
    set({ activeTones: nextTones, heldKeys: nextHeld, pedalDeferred: nextDeferred });
  },

  stopAll: () => {
    set({ activeTones: new Map(), heldKeys: new Set(), pedalDeferred: new Set() });
  },

  setCentsOffset: (midi: number, cents: number) => {
    const { keys } = get();
    const keyIndex = keyIndexOf(midi);
    if (keyIndex < 0 || keyIndex >= NUM_KEYS) return;
    const nextKeys = [...keys];
    nextKeys[keyIndex] = { ...nextKeys[keyIndex], centsOffset: cents };
    set({ keys: nextKeys });
  },

  setMasterVolume: (v: number) => {
    set({ masterVolume: v });
  },

  setNumPartials: (n: number) => {
    set({ numPartials: n });
  },

  setInfiniteSustain: (value: boolean) => {
    if (!value) {
      // Pedal up (or checkbox off): release the deferred notes AND the
      // legacy checkbox-sustained tones — but NOT physically held keys
      // (they keep sounding until their own release).
      const { activeTones, pedalDeferred, heldKeys } = get();
      const nextTones = new Map(activeTones);
      let changed = pedalDeferred.size > 0;
      for (const midi of pedalDeferred) {
        if (heldKeys.has(midi)) continue; // re-struck while deferred — it is held again
        nextTones.delete(midi);
      }
      for (const [midi, config] of activeTones) {
        if (config.infiniteSustain === true && !config.manualPartials && !heldKeys.has(midi)) {
          nextTones.delete(midi);
          changed = true;
        }
      }
      set({
        infiniteSustain: value,
        pedalDeferred: new Set(),
        ...(changed ? { activeTones: nextTones } : {}),
      });
    } else {
      set({ infiniteSustain: value });
    }
  },

  setPolyphonic: (value: boolean) => {
    // Flag flip ONLY (epic D4): toggling never cuts sounding tones — the
    // next playNote consults the flag (OFF → whole-map replace, ON →
    // additive insert). heldKeys/pedalDeferred are physical-press state and
    // stay untouched.
    set({ polyphonic: value });
  },

  setCustomParam: (paramKey: keyof RigaudParams, value: number) => {
    const { customParams, useCustomProfile, keys } = get();
    const nextParams = { ...customParams, [paramKey]: value };
    if (useCustomProfile) {
      const bProfile = generateProfile(nextParams);
      set({
        customParams: nextParams,
        keys: regenerateKeys(bProfile, keys, get().referenceFreq),
      });
    } else {
      set({ customParams: nextParams });
    }
  },

  setUseCustomProfile: (use: boolean) => {
    const { customParams, keys } = get();
    if (use) {
      const bProfile = generateProfile(customParams);
      set({
        useCustomProfile: true,
        keys: regenerateKeys(bProfile, keys, get().referenceFreq),
      });
    } else {
      const { activeProfile } = get();
      const bProfile = PIANO_B_PROFILES[activeProfile];
      set({
        useCustomProfile: false,
        keys: regenerateKeys(bProfile, keys, get().referenceFreq),
      });
    }
  },

  toggleBCurveEditor: () => {
    set((s) => ({ isBCurveEditorOpen: !s.isBCurveEditorOpen }));
  },

  openHelp: (section) => {
    set({ isHelpOpen: true, helpInitialSection: section ?? null });
  },

  closeHelp: () => {
    set({ isHelpOpen: false, helpInitialSection: null });
  },

  // ---------------------------------------------------------------------------
  // Tuning simulation game actions
  // ---------------------------------------------------------------------------

  startTuningSim: () => {
    const { keys, engine } = get();
    const bProfile = currentBProfile(get());
    const stretch: StretchStrategy = { kind: 'equal' };
    const targets = computeTargets(stretch, bProfile);
    // Grand mode exposes only the 88 standard keys — sub-A0 keys are dead
    // there, so the game must not randomize (or count) them in that mode.
    const inGameScope = (midi: number) => engine !== 'grand' || midi >= MIDI_A0;
    const nextKeys = keys.map((k) => ({
      ...k,
      centsOffset: inGameScope(k.midiNote)
        ? (Math.random() * 2 - 1) * TUNING_SIM_CENTS_RANGE
        : 0,
    }));
    set({
      tuningSimPhase: 'playing',
      tuningSimStretch: stretch,
      tuningSimTargets: targets,
      tuningSimUserCommits: new Map(),
      tuningSimResults: null,
      tuningSimCompleted: new Set(),
      tuningSimTargetMidi: null,
      // Sim randomizes all offsets, so any preset attribution is stale.
      appliedStretchPreset: 'none',
      keys: nextKeys,
    });
  },

  stopTuningSim: () => {
    const { keys } = get();
    const nextKeys = keys.map((k) => ({ ...k, centsOffset: 0 }));
    set({
      tuningSimPhase: 'idle',
      tuningSimTargets: new Array(NUM_KEYS).fill(0),
      tuningSimUserCommits: new Map(),
      tuningSimResults: null,
      tuningSimCompleted: new Set(),
      tuningSimTargetMidi: null,
      keys: nextKeys,
      appliedStretchPreset: 'none',
    });
  },

  commitNote: (midi: number) => {
    const { keys, tuningSimCompleted, tuningSimUserCommits } = get();
    const keyIndex = keyIndexOf(midi);
    if (keyIndex < 0 || keyIndex >= NUM_KEYS) return;

    const centsOffset = keys[keyIndex].centsOffset;
    const nextCommits = new Map(tuningSimUserCommits);
    nextCommits.set(midi, centsOffset);
    const nextCompleted = new Set(tuningSimCompleted);
    nextCompleted.add(midi);
    set({
      tuningSimUserCommits: nextCommits,
      tuningSimCompleted: nextCompleted,
    });
  },

  revealResults: () => {
    const { tuningSimUserCommits, tuningSimTargets } = get();
    const results = computeResults(tuningSimUserCommits, tuningSimTargets);
    set({
      tuningSimResults: results,
      tuningSimPhase: 'revealed',
    });
  },

  backToPlaying: () => {
    set({
      tuningSimPhase: 'playing',
      tuningSimResults: null,
    });
  },

  randomizeUncommitted: () => {
    const { keys, tuningSimCompleted, engine } = get();
    const inGameScope = (midi: number) => engine !== 'grand' || midi >= MIDI_A0;
    const nextKeys = keys.map((k) => {
      if (tuningSimCompleted.has(k.midiNote) || !inGameScope(k.midiNote)) return k;
      return {
        ...k,
        centsOffset: (Math.random() * 2 - 1) * TUNING_SIM_CENTS_RANGE,
      };
    });
    set({ keys: nextKeys });
  },

  setTuningSimTarget: (midi: number) => {
    set({ tuningSimTargetMidi: midi });
  },

  resetTuning: () => {
    const { keys } = get();
    const nextKeys = keys.map((k) => ({ ...k, centsOffset: 0 }));
    set({ keys: nextKeys, appliedStretchPreset: 'none' });
  },

  setReferenceFreq: (freq: number) => {
    if (!Number.isFinite(freq) || freq <= 0) return;
    const { keys } = get();
    const bProfile = currentBProfile(get());
    set({
      referenceFreq: freq,
      keys: regenerateKeys(bProfile, keys, freq),
    });
  },

  // ---------------------------------------------------------------------------
  // Sweep take actions
  // ---------------------------------------------------------------------------

  setSweepNoteDuration: (s: number) => {
    // Settings are committed for the whole take — frozen while it runs.
    if (get().sweepPhase !== 'idle') return;
    const clamped = Math.min(
      SWEEP_CONFIG.MAX_DURATION_S,
      Math.max(SWEEP_CONFIG.MIN_DURATION_S, s),
    );
    set({ sweepNoteDuration: clamped });
  },

  setSweepPauseDuration: (s: number) => {
    if (get().sweepPhase !== 'idle') return;
    const clamped = Math.min(
      SWEEP_CONFIG.MAX_PAUSE_S,
      Math.max(SWEEP_CONFIG.MIN_PAUSE_S, s),
    );
    set({ sweepPauseDuration: clamped });
  },

  setSweepRange: (range) => {
    // Settings are committed for the whole take — frozen while it runs.
    if (get().sweepPhase !== 'idle') return;
    set({ sweepRange: range });
  },

  setSweepTakeState: ({ phase, midi, noteIndex }) => {
    set({
      sweepPhase: phase,
      sweepMidi: midi,
      sweepNoteIndex: noteIndex,
      sweepPhaseChangedAt: Date.now(),
    });
  },

  beginSweepTake: () => {
    set({ sweepStartedAt: Date.now() });
  },

  resetSweepTake: () => {
    set({
      sweepPhase: 'idle',
      sweepMidi: null,
      sweepNoteIndex: 0,
      sweepStartedAt: null,
      sweepPhaseChangedAt: null,
    });
  },

  // ---------------------------------------------------------------------------
  // Reference stretch presets
  // ---------------------------------------------------------------------------

  applyStretchPreset: (id: StretchPresetId) => {
    const { keys } = get();
    // Frozen while a sweep take runs or the tuning sim owns the offsets.
    if (isOffsetEditingLocked(get())) return;
    const preset = getStretchPreset(id);
    const nextKeys = keys.map((k) => ({
      ...k,
      centsOffset: presetCentsForMidi(preset, k.midiNote),
    }));
    // One atomic set: offsets + label move together, and re-applying the same
    // id deliberately rewrites offsets (manual edits between applies).
    set({ keys: nextKeys, appliedStretchPreset: id });
  },
}));
