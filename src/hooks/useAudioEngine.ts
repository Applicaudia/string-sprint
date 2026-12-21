import { useCallback } from 'react';
import { AudioEngine } from '@/audio/audioEngine';
import { usePianoStore } from '@/store/pianoStore';

let engineInstance: AudioEngine | null = null;
/** Shared in-flight init — dedupes truly-concurrent init() calls (e.g. the
 *  App.tsx first-gesture listener racing a sweep start). Cleared in finally so
 *  later calls re-run engine.init() (which resumes a suspended AudioContext)
 *  and failures can retry. */
let initPromise: Promise<void> | null = null;

function getEngine(): AudioEngine {
  if (!engineInstance) {
    engineInstance = new AudioEngine();
    // Wire callback so engine can sync store when tone naturally decays
    engineInstance.onToneExpired = (midi) =>
      usePianoStore.getState().stopNote(midi);
  }
  return engineInstance;
}

export function useAudioEngine() {
  const init = useCallback((): Promise<void> => {
    if (!initPromise) {
      initPromise = (async () => {
        const engine = getEngine();
        await engine.init();
        usePianoStore.getState().initAudio();
      })().finally(() => {
        initPromise = null;
      });
    }
    return initPromise;
  }, []);

  return { getEngine, init };
}
