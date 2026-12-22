import { useCallback, useEffect, useRef } from 'react';
import {
  SweepSequencer,
  SweepSequencerCallbacks,
  sweepMidis,
} from '@/audio/sweepSequencer';
import { usePianoStore } from '@/store/pianoStore';
import { useAudioEngine } from '@/hooks/useAudioEngine';
import { ToneConfig } from '@/types';
import { keyIndexOf, midiToFreq } from '@/model/pianoNotes';

/**
 * Owns the single SweepSequencer instance for a sweep take.
 *
 * The sequencer (like the audio engine) is a module-level singleton: generation
 * isolation inside the sequencer makes a shared instance safe across mounts.
 */

let sequencerInstance: SweepSequencer | null = null;
function getSequencer(): SweepSequencer {
  if (!sequencerInstance) {
    sequencerInstance = new SweepSequencer();
  }
  return sequencerInstance;
}

/** Monotonic run token. startSweep claims it synchronously; stopSweep bumps it
 * so a continuation awaiting init()/wake-lock aborts instead of playing. */
let runToken = 0;
/** Token of the start whose init()/wake-lock window is in flight, or null —
 * makes a double-start (sequencer.isRunning still false) a no-op. Ownership
 * matters: a stale run's cleanup must never clear a newer run's claim. */
let startInFlightOwner: number | null = null;

export interface UseSweepPlayerResult {
  startSweep: () => void;
  stopSweep: () => void;
}

export function useSweepPlayer(): UseSweepPlayerResult {
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const { init, getEngine } = useAudioEngine();

  const releaseWakeLock = useCallback(() => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      sentinel.release().catch(() => {
        // Already released — nothing to do.
      });
    }
  }, []);

  /** Requests a sentinel owned by the CALLER (local to one invocation). It is
   * never written into the shared ref here — a stale run's late resolution
   * must not clobber the newer run's lock. */
  const requestWakeLock = useCallback(async (): Promise<WakeLockSentinel | null> => {
    if (!('wakeLock' in navigator)) return null;
    try {
      return await navigator.wakeLock.request('screen');
    } catch {
      // Wake lock is a nicety — silently continue without it.
      return null;
    }
  }, []);

  const stopSweep = useCallback(() => {
    // Invalidate any in-flight start continuation before tearing down.
    runToken += 1;
    startInFlightOwner = null;
    getSequencer().stop();
    const { sweepPhase, sweepMidi, stopNote, resetSweepTake } =
      usePianoStore.getState();
    // Damper fade: only the note currently held in the take needs the normal
    // release. Store removal alone can't stop the sound after App unmounts
    // (its activeTones sync effect is gone), so the engine is stopped directly.
    // Both stopNote and engine.stopTone are no-ops on absent tones, so a
    // sequencer-driven double release is harmless.
    if (sweepPhase === 'holding' && sweepMidi !== null) {
      stopNote(sweepMidi);
      getEngine().stopTone(sweepMidi);
    }
    resetSweepTake();
    releaseWakeLock();
  }, [getEngine, releaseWakeLock]);

  const startSweep = useCallback(() => {
    const sequencer = getSequencer();
    if (sequencer.isRunning || startInFlightOwner !== null) return;
    // Sweeps are Synth-only (plan R4): analytically clean tones with exact
    // cents offsets — the Grand physical model cannot produce them. The UI
    // hides the sweep controls in Grand; this guard covers any other caller.
    if (usePianoStore.getState().engine !== 'synth') return;

    // Claim the run synchronously: stopSweep/pagehide/unmount arriving while
    // init()/wake-lock are in flight bump runToken, and every await below
    // re-checks the claim before continuing.
    const token = ++runToken;
    startInFlightOwner = token;
    const isStale = () => token !== runToken;

    void (async () => {
      try {
        // Audio must start inside the user gesture BEFORE note 1 — losing the
        // first attack is the worst failure. init() is idempotent.
        await init();
        if (isStale()) return;
        // Engine recheck: the async init window leaves sweepPhase idle, so a
        // Grand pick during it would otherwise let the take start and route
        // its calibration tones through an engine that ignores cents (R4).
        if (usePianoStore.getState().engine !== 'synth') return;

        // Local to this invocation: only adopted into the shared ref below if
        // this run is still current; a stale run releases its own sentinel.
        const sentinel = await requestWakeLock();
        if (isStale() || usePianoStore.getState().engine !== 'synth') {
          sentinel?.release().catch(() => {
            // Already released — nothing to do.
          });
          return;
        }
        // Adopt: hand the sentinel to the shared ref (stopSweep's release
        // path owns it from here). Never leak a previous holder's lock.
        const previous = wakeLockRef.current;
        wakeLockRef.current = sentinel;
        previous?.release().catch(() => {
          // Already released — nothing to do.
        });

        // Token is validated — everything below is synchronous so settings
        // snapshot, ETA clock and playback scheduling begin together.
        const store = usePianoStore.getState();
        const timing = {
          durationS: store.sweepNoteDuration,
          pauseS: store.sweepPauseDuration,
        };
        // The take plays the key model, filtered by the selected range — the
        // sequencer walks this list, so the note count always matches it.
        const midis = sweepMidis(store.keys, store.sweepRange);
        store.stopAll(); // clear stray tones (incl. Crazy Strobe) before the take
        store.beginSweepTake();

        const callbacks: SweepSequencerCallbacks = {
          onStep: (step) => {
            usePianoStore.getState().setSweepTakeState(step);
          },
          attack: (midi) => {
            const s = usePianoStore.getState();
            const key = s.keys[keyIndexOf(midi)];
            if (!key) return; // Out of range — skip silently.
            const tone: ToneConfig = {
              frequency: midiToFreq(midi, s.referenceFreq),
              B: key.B,
              centsOffset: key.centsOffset,
              numPartials: s.numPartials,
              sustainDuration: s.sustainDuration,
              // Pinned false: the global ∞ Sustain checkbox must not turn note 1
              // into an endless drone (engine applies per-partial inharmonicity).
              infiniteSustain: false,
            };
            s.playCustomTone(midi, tone);
          },
          release: (midi) => {
            usePianoStore.getState().stopNote(midi);
          },
          onDone: () => {
            // Sequencer has already stopped itself — delegate to the same
            // teardown as stopSweep (every step there is idempotent).
            stopSweep();
          },
        };

        sequencer.start(timing, midis, callbacks);
      } catch {
        // Init/wake-lock failure: reset the take state so the sweep button
        // returns to a usable idle state; no error UI. Only a still-current
        // run may reset — a stale failure must not clobber a live take.
        if (!isStale()) {
          usePianoStore.getState().resetSweepTake();
        }
      } finally {
        // Only the owning invocation clears the flag; a stale run's cleanup
        // must never release a newer run's in-flight claim.
        if (startInFlightOwner === token) startInFlightOwner = null;
      }
    })();
  }, [init, requestWakeLock, stopSweep]);

  useEffect(() => {
    // A take never auto-resumes: any page-hidden event aborts it.
    const onPageHide = () => stopSweep();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopSweep();
    };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
      stopSweep();
    };
  }, [stopSweep]);

  return { startSweep, stopSweep };
}
