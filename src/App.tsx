import { useEffect } from 'react';
import { usePianoStore } from '@/store/pianoStore';
import { useAudioEngine } from '@/hooks/useAudioEngine';
import { ensureGrandLoaded, runEngineSync, scheduleGrandRetune } from '@/audio/engineRouter';
import { startMidiInput } from '@/audio/midiInput';
import VirtualKeyboard from '@/components/VirtualKeyboard';
import KeyboardMinimap from '@/components/KeyboardMinimap';
import BasslineControls from '@/components/BasslineControls';
import HelpSheet from '@/components/HelpSheet';
import NoteSelector from '@/components/NoteSelector';
import CentsJogWheel from '@/components/CentsJogWheel';
import ProfilePicker from '@/components/ProfilePicker';
import BCurveEditor from '@/components/BCurveEditor';
import PTAWizard from '@/components/PTAWizard';
import { usePTAStore } from '@/store/ptaStore';
import { useSweepPlayer } from '@/hooks/useSweepPlayer';
import SweepControls from '@/components/SweepControls';
import SweepTakeHud from '@/components/SweepTakeHud';
import TuningSimPanel from '@/components/TuningSimPanel';
import TuningSimResultsPanel from '@/components/TuningSimResultsPanel';

export default function App() {
  const isAudioInitialized = usePianoStore((s) => s.isAudioInitialized);
  const ptaActive = usePTAStore((s) => s.ptaActive);
  const { init } = useAudioEngine();

  const masterVolume = usePianoStore((s) => s.masterVolume);
  const activeTones = usePianoStore((s) => s.activeTones);
  const isBCurveEditorOpen = usePianoStore((s) => s.isBCurveEditorOpen);
  const tuningSimPhase = usePianoStore((s) => s.tuningSimPhase);
  const resetTuning = usePianoStore((s) => s.resetTuning);
  const toggleBCurveEditor = usePianoStore((s) => s.toggleBCurveEditor);
  const setMasterVolume = usePianoStore((s) => s.setMasterVolume);
  const openHelp = usePianoStore((s) => s.openHelp);

  const infiniteSustain = usePianoStore((s) => s.infiniteSustain);
  const setInfiniteSustain = usePianoStore((s) => s.setInfiniteSustain);

  // Optional polyphony (epic P2): checkbox next to ∞ Sustain, same pattern.
  const polyphonic = usePianoStore((s) => s.polyphonic);
  const setPolyphonic = usePianoStore((s) => s.setPolyphonic);

  const engine = usePianoStore((s) => s.engine);
  const grandState = usePianoStore((s) => s.grandState);
  const grandError = usePianoStore((s) => s.grandError);
  const grandRetuneError = usePianoStore((s) => s.grandRetuneError);

  const sweepPhase = usePianoStore((s) => s.sweepPhase);

  const grandActive = engine === 'grand';

  // Mounted exactly once at App top level — the hook owns the sequencer and
  // the pagehide/visibilitychange lifecycle (see useSweepPlayer.ts note).
  const { startSweep, stopSweep } = useSweepPlayer();

  const sweepActive = sweepPhase !== 'idle';
  const isPlaying = tuningSimPhase === 'playing';

  // One-shot listener: init AudioContext on first user gesture
  useEffect(() => {
    let removed = false;
    const removeListeners = () => {
      if (removed) return;
      removed = true;
      document.removeEventListener('click', handler);
      document.removeEventListener('keydown', handler);
      document.removeEventListener('touchstart', handler);
    };
    const handler = () => {
      init()
        .then(() => {
          // Same gesture initializes Web MIDI (permission prompt + hot-plug
          // connect). A MIDI note arriving before audio init is lost — Help
          // documents that the first interaction wakes everything up.
          startMidiInput();
          removeListeners();
        })
        .catch(() => {
          // Init failed — keep listeners attached so user can retry
        });
    };
    document.addEventListener('click', handler);
    document.addEventListener('keydown', handler);
    document.addEventListener('touchstart', handler);
    return removeListeners;
  }, [init]);

  // SINGLE engine-router effect: kicks the async Grand payload load when a
  // pick enters the loading state, then reconciles tones/sustain/volume onto
  // the store-selected engine (handoff on engine change = re-strike).
  useEffect(() => {
    ensureGrandLoaded();
    runEngineSync();
  }, [engine, grandState, activeTones, masterVolume, infiniteSustain, isAudioInitialized]);

  // Retune scheduling is its OWN effect (Codex M2-2): depending on note/
  // volume activity would restart the 250ms debounce on every strike and
  // starve the pending tuning. Only engine state + key offsets may re-arm it.
  const keys = usePianoStore((s) => s.keys);
  useEffect(() => {
    scheduleGrandRetune();
  }, [engine, grandState, keys]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div
        id="fakepiano-app"
        className={sweepActive ? 'sweep-guard-active' : undefined}
        /* inert blocks Tab focus / Enter activation reaching background
           controls during a take (pointer-events alone misses keyboard).
           SweepTakeHud is a sibling of this div, so it stays interactive. */
        inert={sweepActive || undefined}
        style={{ flex: 1, minHeight: 0 }}
      >
        {/* Tuner area (Note info left, Jog wheel center, Step buttons right).
            M2: identical in both engines — the jog wheel now drives the Grand
            engine's cents transform too. */}
        <section className="tuner-area" data-testid="tuner-area">
          <NoteSelector />
          <CentsJogWheel />
        </section>

        {/* Controls bar — title, profile/engine picker, volume, actions */}
        <section className="controls-bar" data-testid="controls-bar">
          <span className="controls-bar-title">Fake Piano</span>
          <ProfilePicker />
          <label className="controls-bar-volume">
            <span style={{ fontSize: 11, opacity: 0.7 }}>
              Vol {Math.round(masterVolume * 100)}%
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={masterVolume}
              onChange={(e) => setMasterVolume(Number(e.target.value))}
              style={{ width: 70 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={infiniteSustain}
              onChange={(e) => setInfiniteSustain(e.target.checked)}
            />
            <span style={{ opacity: 0.8 }}>∞ Sustain</span>
          </label>
          <label
            style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, cursor: 'pointer' }}
          >
            <input
              type="checkbox"
              checked={polyphonic}
              onChange={(e) => setPolyphonic(e.target.checked)}
              data-testid="polyphonic-checkbox"
              aria-label="Polyphonic"
            />
            <span style={{ opacity: 0.8 }}>Polyphonic</span>
          </label>
          <span style={{ flex: 1 }} />
          {/* Reset Tuning also lives in Grand since M2: offsets are
              load-bearing there (retune-to-pristine on reset). */}
          {!isPlaying && (
            <button
              onClick={resetTuning}
              className="controls-bar-btn"
            >
              Reset Tuning
            </button>
          )}
          {!grandActive && (
            <button
              onClick={toggleBCurveEditor}
              className={`controls-bar-btn${isBCurveEditorOpen ? ' active' : ''}`}
            >
              B Curve
            </button>
          )}
          <button
            onClick={() => openHelp()}
            className="controls-bar-btn"
            aria-label="Help"
            title="Help"
            style={{ minWidth: 28, padding: '5px 8px' }}
          >
            ?
          </button>
        </section>

        {/* Grand load failure — inline notice (store state, never alert()).
            The router has already reverted to Synth; this just says why. */}
        {grandError && (
          <div className="grand-error-notice" role="alert" data-testid="grand-error-notice">
            Grand engine unavailable: {grandError} — Synth engine active.
          </div>
        )}

        {/* Grand retune failure (TD-UI-030) — non-fatal: the old node is
            kept, the engine stays playable at the previous tuning. Cleared on
            the next successful retune (any key-offset change) and on engine
            / profile changes. */}
        {grandRetuneError && (
          <div className="grand-error-notice" role="status" data-testid="grand-retune-error-notice">
            Retune failed: {grandRetuneError} — previous tuning kept. Adjust a key offset to retry.
          </div>
        )}

        {/* Tuning sim area — playable in both engines since M2 (Grand game =
            tune keys back to the fitted piano's pitch). PTA wizard inside the
            panel is Synth-only and hides itself in Grand. */}
        <section className="tuning-sim-area" data-testid="tuning-sim-area">
          <TuningSimPanel />
        </section>

        {/* Keyboard minimap */}
        <div className="minimap-area" data-testid="minimap-area">
          <KeyboardMinimap
            onJumpToNote={(midi) => usePianoStore.getState().selectKey(midi)}
          />
        </div>

        {/* Virtual keyboard */}
        <div className="keyboard-area" data-testid="keyboard-area">
          <VirtualKeyboard />
        </div>

        {/* Bassline buttons — synth-only (custom tones); hidden in Grand */}
        {!grandActive && <BasslineControls />}

        {/* Sweep take controls — Synth-only (plan R4); hidden in Grand */}
        {!grandActive && <SweepControls onStart={startSweep} />}

        {/* B Curve editor overlay */}
        {!grandActive && <BCurveEditor />}

        {/* Help overlay */}
        <HelpSheet />

        {/* PTA wizard overlay */}
        {ptaActive && <PTAWizard />}

        {/* Results reveal overlay */}
        <TuningSimResultsPanel />
      </div>
      {/* Sweep take HUD — rendered OUTSIDE #fakepiano-app so the
          sweep-guard-active pointer-events: none guard cannot kill the
          abort button's interactivity. */}
      {sweepActive && <SweepTakeHud onAbort={stopSweep} />}
    </div>
  );
}
