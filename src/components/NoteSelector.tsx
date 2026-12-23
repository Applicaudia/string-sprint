import { usePianoStore } from '@/store/pianoStore';
import { midiToFreq, midiToNoteName, keyIndexOf } from '@/model/pianoNotes';
import { centsToFreqRatio } from '@/audio/partialFreq';
import { getGrandEngine } from '@/audio/engineRouter';
import { DEFAULT_A4 } from '@/types';

export default function NoteSelector() {
  const selectedKeyId = usePianoStore((s) => s.selectedKeyId);
  const keys = usePianoStore((s) => s.keys);
  const numPartials = usePianoStore((s) => s.numPartials);
  const setNumPartials = usePianoStore((s) => s.setNumPartials);
  const activeTones = usePianoStore((s) => s.activeTones);
  const referenceFreq = usePianoStore((s) => s.referenceFreq);
  const grandActive = usePianoStore((s) => s.engine === 'grand');
  const grandState = usePianoStore((s) => s.grandState);

  const selectedKey = selectedKeyId !== null
    ? keys[keyIndexOf(selectedKeyId)]
    : null;

  // TD-UI-040: in Grand the engine plays its FITTED pitch — ET at a hard
  // 440 anchor (the vendored scale.mjs hardcodes 440) + the model's per-note
  // fitted cents + the key's cents offset via the retune patch. Show that
  // sum; user referenceFreq does NOT apply there (the model cannot retune to
  // it). Loading/not-loaded engine = fit unknown → ET(440) fallback.
  const grandReady = grandActive && grandState === 'ready';
  const fittedCents = grandReady
    ? getGrandEngine().fittedCents(selectedKey?.midiNote ?? -1)
    : 0;
  const noteName = selectedKey ? midiToNoteName(selectedKey.midiNote) : '--';
  const frequency = selectedKey
    ? (
        midiToFreq(selectedKey.midiNote, grandReady ? DEFAULT_A4 : referenceFreq) *
        centsToFreqRatio(fittedCents + selectedKey.centsOffset)
      ).toFixed(2)
    : '--';
  const bValue = selectedKey ? selectedKey.B.toFixed(6) : '--';
  const isToneActive = selectedKeyId !== null && activeTones.has(selectedKeyId);

  return (
    <div className="note-selector-card" data-testid="status-area">
      {/* Note + freq. Synth: ET math (referenceFreq + cents). Grand: the
          fitted pitch the engine actually plays, labeled so. */}
      <div className="note-selector-pitch">
        <span className="note-selector-name">{noteName}</span>
        <span className="note-selector-freq">
          {frequency} Hz{grandActive ? ' (fit)' : ''}
        </span>
      </div>

      {/* B value / PTA — Synth-only truth; the Grand engine has its own
          fitted model, so hide it rather than show an ignored number. */}
      {!grandActive && (
        <div className={`note-selector-b${isToneActive ? ' active' : ''}`}>
          {isToneActive ? 'PTA' : 'B'}: {bValue}
        </div>
      )}

      {/* Partials — a Synth oscillator-count control; meaningless for the
          physical Grand engine. */}
      {!grandActive && (
        <label className="note-selector-partials">
          <div className="note-selector-partials-header">
            <span>Partials</span>
            <span className="note-selector-partials-count">{numPartials}</span>
          </div>
          <input
            type="range"
            min={1}
            max={10}
            value={numPartials}
            onChange={(e) => setNumPartials(Number(e.target.value))}
            className="note-selector-partials-slider"
            aria-label="Number of partials"
          />
        </label>
      )}
    </div>
  );
}
