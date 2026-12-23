// Engine router: the single authority for "which engine receives notes".
// Owns both engine singletons and reconciles store state onto the active
// engine in one pass (runEngineSync). App subscribes store slices and calls
// into this module — no React logic lives here, so the routing contract is
// unit-testable with fake engines (vi.mock the engine modules).
//
// Handoff = re-strike (contract note in pianoEngine.ts): when the active
// engine changes, all tones stop on the outgoing engine and the tone diff
// below re-strikes held notes on the incoming one — an audible re-attack,
// accepted M1 behavior.
import { usePianoStore } from '@/store/pianoStore';
import { AudioEngine } from '@/audio/audioEngine';
import { GrandEngine } from '@/audio/grandEngine';
import type { PianoEngine } from '@/audio/pianoEngine';

// --- Synth singleton (lazily created; wired to the store) ---

let synth: AudioEngine | null = null;
export function getSynthEngine(): AudioEngine {
  if (!synth) {
    synth = new AudioEngine();
    // Sync store when a tone's natural decay completes.
    synth.onToneExpired = (midi) => usePianoStore.getState().stopNote(midi);
  }
  return synth;
}

/** Shared in-flight init — dedupes concurrent init() calls (e.g. the
 *  first-gesture listener racing a sweep start). Cleared in finally so later
 *  calls re-run engine.init() (which resumes a suspended AudioContext). */
let synthInitPromise: Promise<void> | null = null;
export function initSynth(): Promise<void> {
  if (!synthInitPromise) {
    synthInitPromise = (async () => {
      await getSynthEngine().init();
      usePianoStore.getState().initAudio();
    })().finally(() => {
      synthInitPromise = null;
    });
  }
  return synthInitPromise;
}

// --- Grand singleton ---

let grand: GrandEngine | null = null;
export function getGrandEngine(): GrandEngine {
  if (!grand) {
    grand = new GrandEngine();
    // Retune clears voices — the router re-strikes held store tones
    // through the same diff path as an engine handoff, and the recovery
    // clears a stale retune-failure notice (TD-UI-030).
    grand.onRetune = () => {
      usePianoStore.getState().grandRetuneRecovered();
      runEngineSync();
    };
    // A failed retune keeps the old node — surface the reason as a non-fatal
    // notice instead of console-only silence (TD-UI-030).
    grand.onRetuneFailed = (err) => usePianoStore.getState().grandRetuneFailed(err.message);
    // Physical decay expiry (TD-UI-010): sync the store when a Grand tone's
    // estimated decay completes — same seam as the Synth wiring above.
    grand.onToneExpired = (midi) => usePianoStore.getState().stopNote(midi);
  }
  return grand;
}

/** Debounced retune scheduler (M2 D7): key-offset commits land at high
 *  frequency while the jog wheel drags; the physical model can only apply a
 *  new tuning by rebuilding the worklet node, so commits coalesce to one
 *  swap ~250ms after the last change. */
const RETUNE_DEBOUNCE_MS = 250;
let retuneTimer: ReturnType<typeof setTimeout> | null = null;
export function scheduleGrandRetune(): void {
  const s = usePianoStore.getState();
  if (s.engine !== 'grand' || s.grandState !== 'ready') return;
  if (retuneTimer) clearTimeout(retuneTimer);
  retuneTimer = setTimeout(() => {
    retuneTimer = null;
    const st = usePianoStore.getState();
    if (st.engine !== 'grand' || st.grandState !== 'ready') return;
    const cents = new Map<number, number>();
    for (const key of st.keys) {
      if (key.centsOffset !== 0) cents.set(key.midiNote, key.centsOffset);
    }
    getGrandEngine().retune(cents);
  }, RETUNE_DEBOUNCE_MS);
}

/** Engine currently receiving notes, or null before audio init / during the
 *  Grand payload load. Consumers outside the router (e.g. the sweep player's
 *  stop path) go through this — never a direct engine singleton. */
let active: PianoEngine | null = null;
export function getCurrentEngine(): PianoEngine | null {
  return active;
}

/** One sync pass: resolve the store-selected engine, hand off on change, then
 *  diff tones / sustain / volume onto it. Idempotent. */
export function runEngineSync(): void {
  const s = usePianoStore.getState();
  const target =
    s.engine === 'grand'
      ? s.grandState === 'ready'
        ? getGrandEngine()
        : null
      : s.isAudioInitialized
        ? getSynthEngine()
        : null;
  if (target !== active) {
    const prev = active;
    active = target;
    if (prev) {
      for (const midi of prev.activeToneKeys()) prev.stopTone(midi);
      if (prev instanceof GrandEngine && target !== prev) {
        prev.setSustain(false);
        prev.muteAgain(); // never leave the speaker gate open between sessions
      }
    }
  }
  if (!target) return;
  for (const [midi, config] of s.activeTones) {
    if (!target.isToneActive(midi)) {
      const sustain = config.infiniteSustain !== undefined ? config.infiniteSustain : s.infiniteSustain;
      target.playTone(midi, config, sustain, config.velocity);
    } else if (
      config.strike !== undefined &&
      target.toneStrikeId(midi) !== config.strike
    ) {
      // New strike identity on an already-sounding note (pedal swallowed the
      // release, harder re-strike landed): stop + re-strike so the new hammer
      // speed actually reaches the engine.
      target.stopTone(midi);
      const sustain = config.infiniteSustain !== undefined ? config.infiniteSustain : s.infiniteSustain;
      target.playTone(midi, config, sustain, config.velocity);
    }
  }
  for (const midi of target.activeToneKeys()) {
    if (!s.activeTones.has(midi)) target.stopTone(midi);
  }
  target.setSustain(s.infiniteSustain);
  target.setMasterVolume(s.masterVolume);
}

/** One activation in flight at a time: the router effect re-runs on every
 *  store change during the loading window, and each ensureGrandLoaded call
 *  would otherwise chain ANOTHER completion handler (multiple unmutes).
 *  Reset by both completion paths and by an aborting pick. */
let activationInFlight = false;

/** Kick the async Grand payload load when a pick put the store into the
 *  loading state. load() dedupes concurrent calls; the results are
 *  generation-guarded: if a later pick aborted back to Synth, the loaded
 *  engine is disposed instead of flipping store state. */
export function ensureGrandLoaded(): void {
  const s = usePianoStore.getState();
  if (s.engine !== 'grand' || s.grandState !== 'loading' || activationInFlight) return;
  activationInFlight = true;
  void getGrandEngine()
    .load()
    .then(() => {
      activationInFlight = false;
      const st = usePianoStore.getState();
      if (st.engine !== 'grand') {
        getGrandEngine().dispose();
        return;
      }
      st.grandLoadSucceeded();
      // Initial retune (gate finding 4): offsets changed while the payload
      // loaded (or pre-existing offsets) must be applied to the fresh engine;
      // the debounce dedupes with any change that follows.
      scheduleGrandRetune();
      // The pick was a user gesture = listening intent: ramp the output gate
      // open (0.5s fade-in). Automated verification stays silent by calling
      // muteAgain() right after enabling (M0 notes S4).
      getGrandEngine().unmuteForEarCheck();
    })
    .catch((err: Error) => {
      activationInFlight = false;
      const st = usePianoStore.getState();
      if (st.engine !== 'grand') {
        getGrandEngine().dispose();
        return;
      }
      console.error('Grand engine load failed:', err);
      st.grandLoadFailed(err.message);
    });
}

// DEV-only verification handle. NOTE: the output gate does NOT live here —
// it is a private engine field (a prod build would otherwise have no path to
// open it). This handle exists so silent automated verification can reach the
// pre-gate analyser tap.
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__grandEngineDebug = {
    getGrandEngine,
    getSynthEngine,
    getCurrentEngine,
    store: usePianoStore,
  };
}
