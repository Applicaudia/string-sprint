import { useEffect, useState } from 'react';
import { usePianoStore } from '@/store/pianoStore';
import { useAudioEngine } from '@/hooks/useAudioEngine';
import { getGrandSpike } from '@/spike/grandMode';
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
  const { getEngine, init } = useAudioEngine();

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

  const sweepPhase = usePianoStore((s) => s.sweepPhase);

  // SPIKE (M0): dev-only Grand-mode toggle (import.meta.env.DEV guard — the
  // plan forbids exposing the untested payload in production builds).
  // Disposable; M1 replaces with the real engine seam.
  const [grandSpikeOn, setGrandSpikeOn] = useState(false);
  const toggleGrandSpike = () => {
    if (grandSpikeOn) {
      const grand = getGrandSpike();
      for (const midi of grand.activeToneKeys()) grand.stopTone(midi);
      grand.setSustain(false);
      grand.muteAgain(); // never leave the speaker gate open between sessions
      setGrandSpikeOn(false);
      return;
    }
    void getGrandSpike()
      .load()
      .then(() => {
        // Hand off held notes: stop them on the Synth engine; the store
        // effect replays them on Grand (avoids stuck Synth notes).
        const synth = getEngine();
        for (const midi of synth.activeToneKeys()) synth.stopTone(midi);
        setGrandSpikeOn(true);
        // Human activation = listening intent. Ramp the output gate open
        // (0.5s fade-in). Automated verification stays silent by calling
        // muteAgain() right after enabling — see M0 notes S4.
        getGrandSpike().unmuteForEarCheck();
      })
      .catch((err: Error) => {
        console.error('Grand spike load failed:', err);
        alert(`Grand spike load failed: ${err.message}`);
      });
  };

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
      init().then(removeListeners).catch(() => {
        // Init failed — keep listeners attached so user can retry
      });
    };
    document.addEventListener('click', handler);
    document.addEventListener('keydown', handler);
    document.addEventListener('touchstart', handler);
    return removeListeners;
  }, [init]);

  // Sync activeTones → active engine (synth by default, grand spike when on)
  useEffect(() => {
    const engine = grandSpikeOn
      ? getGrandSpike()
      : isAudioInitialized
        ? getEngine()
        : null;
    if (!engine) return;
    const sustain = usePianoStore.getState().infiniteSustain;

    // Play tones that are in store but not in engine
    for (const [midi, config] of activeTones) {
      if (!engine.isToneActive(midi)) {
        const useSustain = config.infiniteSustain !== undefined ? config.infiniteSustain : sustain;
        engine.playTone(midi, config, useSustain);
      }
    }
    // Stop tones that are in engine but not in store
    for (const midi of engine.activeToneKeys()) {
      if (!activeTones.has(midi)) {
        engine.stopTone(midi);
      }
    }
  }, [activeTones, isAudioInitialized, getEngine, grandSpikeOn]);

  // Sync master volume → active engine
  useEffect(() => {
    if (grandSpikeOn) getGrandSpike().setMasterVolume(masterVolume);
    else if (isAudioInitialized) getEngine().setMasterVolume(masterVolume);
  }, [masterVolume, isAudioInitialized, getEngine, grandSpikeOn]);

  // Grand spike sustain follows the ∞ Sustain checkbox
  useEffect(() => {
    if (grandSpikeOn) getGrandSpike().setSustain(infiniteSustain);
  }, [infiniteSustain, grandSpikeOn]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', width: '100%', height: '100%', overflow: 'hidden' }}>
      <div
        id="fakepiano-app"
        className={
          sweepActive ? 'sweep-guard-active' : grandSpikeOn ? 'grand-active' : undefined
        }
        /* inert blocks Tab focus / Enter activation reaching background
           controls during a take (pointer-events alone misses keyboard).
           SweepTakeHud is a sibling of this div, so it stays interactive. */
        inert={sweepActive || undefined}
        style={{ flex: 1, minHeight: 0 }}
      >
        {/* Tuner area (Note info left, Jog wheel center, Step buttons right).
            Grand mode: no synth-only note/partial controls here — the strip
            names the active instrument instead. */}
        <section className="tuner-area" data-testid="tuner-area">
          {grandSpikeOn ? (
            <div className="grand-mode-strip" data-testid="grand-mode-strip">
              <span className="grand-mode-name">Concert Grand</span>
              <span className="grand-mode-detail">
                88-key acoustic model · synth-only controls hidden
              </span>
            </div>
          ) : (
            <>
              <NoteSelector />
              <CentsJogWheel />
            </>
          )}
        </section>

        {/* Controls bar — title, profile, volume, action buttons */}
        <section className="controls-bar" data-testid="controls-bar">
          <span className="controls-bar-title">Fake Piano</span>
          {!grandSpikeOn && <ProfilePicker />}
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
          <span style={{ flex: 1 }} />
          {!isPlaying && !grandSpikeOn && (
            <button
              onClick={resetTuning}
              className="controls-bar-btn"
            >
              Reset Tuning
            </button>
          )}
          {!grandSpikeOn && (
            <button
              onClick={toggleBCurveEditor}
              className={`controls-bar-btn${isBCurveEditorOpen ? ' active' : ''}`}
            >
              B Curve
            </button>
          )}
          {import.meta.env.DEV && (
            <button
              onClick={toggleGrandSpike}
              className={`controls-bar-btn${grandSpikeOn ? ' active' : ''}`}
              title={grandSpikeOn ? 'Exit Grand — back to the synth engine' : 'Switch to the Grand physical engine (M0 spike)'}
            >
              {grandSpikeOn ? 'Grand ✓' : 'Grand'}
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

        {/* Tuning sim area — M2 scope in Grand mode; hidden in the spike */}
        {!grandSpikeOn && (
          <section className="tuning-sim-area" data-testid="tuning-sim-area">
            <TuningSimPanel />
          </section>
        )}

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
        {!grandSpikeOn && <BasslineControls />}

        {/* Sweep take controls — Synth-only (plan R4); hidden in Grand */}
        {!grandSpikeOn && <SweepControls onStart={startSweep} />}

        {/* B Curve editor overlay */}
        {!grandSpikeOn && <BCurveEditor />}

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
