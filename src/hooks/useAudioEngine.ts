import { getSynthEngine, initSynth } from '@/audio/engineRouter';

export function useAudioEngine() {
  // Thin delegation: the engine singletons live in engineRouter (the single
  // authority for "current engine") so every consumer shares one instance.
  return { getEngine: getSynthEngine, init: initSynth };
}
