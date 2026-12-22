import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { usePianoStore } from '@/store/pianoStore';
import { probeGrandCapability } from '@/audio/grandCapability';

// Capability probe (M4 D16/D18) runs ONCE at bootstrap, before React
// renders — synchronous, so the picker's first paint already knows. (Not in
// a render initializer: StrictMode double-invokes those; Codex M4 LOW 8.)
usePianoStore.getState().setGrandAvailable(probeGrandCapability());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
