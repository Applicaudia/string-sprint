import { useRef, useEffect, useCallback, useState } from 'react';
import { usePianoStore } from '@/store/pianoStore';
import { POINTER_VELOCITY_MAX, POINTER_VELOCITY_MIN } from '@/types/midi';
import { midiToNoteName } from '@/model/pianoNotes';
import { computeKeyLayout, WHITE_KEY_WIDTH, BLACK_KEY_WIDTH } from '@/model/keyLayout';
import { MIDI_A0, MIDI_C8, MIDI_LOWEST } from '@/types';

const MIN_WHITE_HEIGHT = 100;
const MIN_BLACK_HEIGHT = 60;

// Hover-edge auto-pan (mouse only). See docs/hover-pan design in VirtualKeyboard.
const EDGE_ZONE = 28; // px from each edge that activates panning
const PAN_SPEED = 7; // px scrolled per animation frame
const DWELL_MS = 150; // hover dwell before panning starts (lets edge-key clicks win)

export default function VirtualKeyboard() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerDownRef = useRef(false);
  // Notes currently held by THIS component's input, released by the global
  // pointerup/pointercancel/blur reset so a cancelled or blurred press can
  // never leave a key physically held forever (Codex re-review MED 8, delta
  // review: per-pointer map survives multi-touch; keyboardHeldRef covers a
  // lost Enter/Space keyup on focus loss).
  const pressedByPointerRef = useRef(new Map<number, number>());
  // Piano keys currently held via Enter/Space activation → the PHYSICAL key
  // ('Enter' | ' ') holding each. Enter and Space are independent keys, so
  // two piano keys can be held at once; the old single-value ref lost the
  // first hold when the second key activated, latching it under ∞ Sustain
  // (same bug class as the per-pointer map above). Auto-repeat re-fires
  // keydown on the FOCUSED key — repeats re-strike but never take ownership
  // (see handleKeyDown), so keyup releases exactly what that physical key
  // activated, wherever focus has moved since.
  type PhysicalHoldKey = 'Enter' | ' ';
  const keyboardHeldRef = useRef(new Map<number, PhysicalHoldKey>());
  const lastClientXRef = useRef<number | null>(null);
  const [containerHeight, setContainerHeight] = useState(160);

  // Measure container and scale key heights
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const whiteKeyHeight = Math.max(MIN_WHITE_HEIGHT, containerHeight);
  const blackKeyHeight = Math.max(MIN_BLACK_HEIGHT, containerHeight * 0.6);

  const activeTones = usePianoStore((s) => s.activeTones);
  const selectedKeyId = usePianoStore((s) => s.selectedKeyId);
  const playNote = usePianoStore((s) => s.playNote);
  const releaseNote = usePianoStore((s) => s.releaseNote);
  const selectKey = usePianoStore((s) => s.selectKey);
  const tuningSimPhase = usePianoStore((s) => s.tuningSimPhase);
  const tuningSimCompleted = usePianoStore((s) => s.tuningSimCompleted);
  const tuningSimTargetMidi = usePianoStore((s) => s.tuningSimTargetMidi);
  const grandActive = usePianoStore((s) => s.engine === 'grand');

  const isPlaying = tuningSimPhase === 'playing';

  // Grand mode exposes the 88 standard tuning keys: sub-A0 keys are dead
  // (M1 design D3). Full disable = pointer, roving tabindex, arrow nav and
  // initial focus all clamp to A0; the store playNote guard is the backstop.
  const lowestKey = grandActive ? MIDI_A0 : MIDI_LOWEST;
  const isKeyDisabled = useCallback(
    (midi: number) => grandActive && midi < MIDI_A0,
    [grandActive],
  );
  // A selection below A0 is a dead tab stop in Grand — fall back to the
  // lowest live key for the roving tabindex (store selectKey clamps new
  // selections; this covers pre-existing sub-A0 selections).
  const effectiveSelection =
    selectedKeyId !== null && (!grandActive || selectedKeyId >= MIDI_A0) ? selectedKeyId : null;

  // Build layout: positions for white keys and black keys
  const { whites: whiteKeyPositions, blacks: blackKeyPositions } = computeKeyLayout();

  const totalWidth = whiteKeyPositions.length * WHITE_KEY_WIDTH;

  // --- Hover-edge auto-pan (mouse only) ---
  const stopPan = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearDwell = useCallback(() => {
    if (dwellTimerRef.current !== null) {
      clearTimeout(dwellTimerRef.current);
      dwellTimerRef.current = null;
    }
  }, []);

  const panStep = useCallback(() => {
    const el = scrollRef.current;
    const clientX = lastClientXRef.current;
    if (!el || clientX === null) {
      rafRef.current = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const dir = x < EDGE_ZONE ? -1 : x > rect.width - EDGE_ZONE ? 1 : 0;

    if (dir !== 0 && !pointerDownRef.current) {
      const maxScroll = el.scrollWidth - el.clientWidth;
      const canScroll = dir < 0 ? el.scrollLeft > 0 : el.scrollLeft < maxScroll;
      if (canScroll) {
        el.scrollLeft = Math.max(0, Math.min(maxScroll, el.scrollLeft + dir * PAN_SPEED));
        rafRef.current = requestAnimationFrame(panStep);
        return;
      }
    }
    // Not panning this frame (out of zone, pressed, or at an end) — stop.
    rafRef.current = null;
  }, []);

  const startPan = useCallback(() => {
    if (rafRef.current === null && !pointerDownRef.current) {
      rafRef.current = requestAnimationFrame(panStep);
    }
  }, [panStep]);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      lastClientXRef.current = e.clientX;
      const el = scrollRef.current;
      if (!el || pointerDownRef.current) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const inZone = x < EDGE_ZONE || x > rect.width - EDGE_ZONE;
      if (inZone) {
        // Dwell before panning so a click on a near-edge key isn't raced away.
        if (rafRef.current === null && dwellTimerRef.current === null) {
          dwellTimerRef.current = setTimeout(() => {
            dwellTimerRef.current = null;
            startPan();
          }, DWELL_MS);
        }
      } else {
        clearDwell();
      }
    },
    [startPan, clearDwell],
  );

  const handleMouseLeave = useCallback(() => {
    clearDwell();
    stopPan();
    lastClientXRef.current = null;
  }, [clearDwell, stopPan]);

  // Reset press state + cancel pan on pointer release anywhere / cancel / blur.
  useEffect(() => {
    const reset = (e: Event) => {
      pointerDownRef.current = false;
      const release = usePianoStore.getState().releaseNote;
      if (e.type === 'pointerup' || e.type === 'pointercancel') {
        // One finger's release must not cut another's held key.
        const pid = (e as PointerEvent).pointerId;
        const midi = pressedByPointerRef.current.get(pid);
        if (midi !== undefined) {
          pressedByPointerRef.current.delete(pid);
          release(midi);
        }
      } else {
        // blur (or a non-pointer reset): release everything we hold.
        for (const midi of pressedByPointerRef.current.values()) release(midi);
        pressedByPointerRef.current.clear();
        for (const midi of keyboardHeldRef.current.keys()) release(midi);
        keyboardHeldRef.current.clear();
      }
    };
    window.addEventListener('pointerup', reset);
    window.addEventListener('pointercancel', reset);
    window.addEventListener('blur', reset);
    // Window-level keyup backstop: if focus moves to another control while
    // Enter/Space is held, the keyup never reaches the key element and the
    // tone would latch under ∞ Sustain until blur. Releases by PHYSICAL key
    // (same contract as handleKeyUp); when the element handler receives the
    // event first, this is a no-op backstop.
    const keyup = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const release = usePianoStore.getState().releaseNote;
      for (const [heldMidi, holdingKey] of keyboardHeldRef.current) {
        if (holdingKey === e.key) {
          keyboardHeldRef.current.delete(heldMidi);
          release(heldMidi);
        }
      }
    };
    window.addEventListener('keyup', keyup);
    return () => {
      window.removeEventListener('pointerup', reset);
      window.removeEventListener('pointercancel', reset);
      window.removeEventListener('blur', reset);
      window.removeEventListener('keyup', keyup);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (dwellTimerRef.current !== null) clearTimeout(dwellTimerRef.current);
    };
  }, []);

  const handlePointerDown = useCallback(
    (midi: number) => (e: React.PointerEvent) => {
      e.preventDefault();
      if (isKeyDisabled(midi)) return;
      pointerDownRef.current = true;
      pressedByPointerRef.current.set(e.pointerId, midi);
      clearDwell();
      stopPan(); // pressing always halts panning
      // Velocity from press position (M3 D13 fallback source): pressing
      // deeper on the key = harder strike. 30..127 keeps clicks audible.
      const rect = e.currentTarget.getBoundingClientRect();
      const depth = Math.min(1, Math.max(0, (e.clientY - rect.top) / Math.max(1, rect.height)));
      playNote(
        midi,
        POINTER_VELOCITY_MIN + Math.round(depth * (POINTER_VELOCITY_MAX - POINTER_VELOCITY_MIN)),
        { physical: true },
      );
      selectKey(midi);
    },
    [playNote, selectKey, clearDwell, stopPan, isKeyDisabled],
  );

  const handlePointerUp = useCallback(
    (midi: number) => (e: React.PointerEvent) => {
      e.preventDefault();
      pointerDownRef.current = false;
      pressedByPointerRef.current.delete(e.pointerId);
      releaseNote(midi);
    },
    [releaseNote],
  );

  const handlePointerLeave = useCallback(
    (midi: number) => () => {
      // Only release a note we are actively pressing — prevents scroll/hover
      // -pan from killing notes sounded by other sources (minimap, tuning sim).
      if (pointerDownRef.current) {
        for (const [pid, held] of pressedByPointerRef.current) {
          if (held === midi) pressedByPointerRef.current.delete(pid);
        }
        releaseNote(midi);
      }
    },
    [releaseNote],
  );

  const focusMidi = useCallback((midi: number) => {
    const nextMidi = Math.max(lowestKey, Math.min(MIDI_C8, midi));
    selectKey(nextMidi);
    document.querySelector<HTMLElement>(`[data-midi="${nextMidi}"]`)?.focus();
  }, [selectKey, lowestKey]);

  const handleKeyDown = useCallback((midi: number) => (e: React.KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        focusMidi(midi - 1);
        return;
      case 'ArrowRight':
        e.preventDefault();
        focusMidi(midi + 1);
        return;
      case 'Home':
        e.preventDefault();
        focusMidi(lowestKey);
        return;
      case 'End':
        e.preventDefault();
        focusMidi(MIDI_C8);
        return;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (isKeyDisabled(midi)) return;
        // Auto-repeat re-strikes (today's behavior) but must NOT take
        // ownership: a repeat delivered to the focused key after a focus
        // change would overwrite the physical key that actually holds it,
        // and releasing that physical key would then cut a hold belonging
        // to the OTHER physical key (Codex poly review P2).
        if (!e.repeat) keyboardHeldRef.current.set(midi, e.key);
        playNote(midi, undefined, { physical: true });
        selectKey(midi);
        return;
      default:
        return;
    }
  }, [focusMidi, playNote, selectKey, lowestKey, isKeyDisabled]);

  const handleKeyUp = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      // Release the piano key(s) THIS physical key is holding — focus may
      // have moved since keydown, so the held map (keyed by what each
      // physical key activated) decides, not which element is focused.
      for (const [heldMidi, holdingKey] of keyboardHeldRef.current) {
        if (holdingKey === e.key) {
          keyboardHeldRef.current.delete(heldMidi);
          releaseNote(heldMidi);
        }
      }
    }
  }, [releaseNote]);

  return (
    <div
      style={{
        width: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
        WebkitOverflowScrolling: 'touch',
        paddingBottom: 'env(safe-area-inset-bottom)',
        touchAction: 'pan-x',
      }}
      ref={scrollRef}
      className="keyboard-scroll"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      <div
        style={{
          position: 'relative',
          width: totalWidth,
          height: whiteKeyHeight,
        }}
      >
        {/* White keys */}
        {whiteKeyPositions.map(({ midi, x }) => {
          const isActive = activeTones.has(midi);
          const isSelected = selectedKeyId === midi;
          const name = midiToNoteName(midi);
          const isALabel = name.startsWith('A');
          const isCommitted = isPlaying && tuningSimCompleted.has(midi);
          const isTarget = isPlaying && tuningSimTargetMidi === midi;
          const isDisabled = isKeyDisabled(midi);

          return (
            <div
              key={midi}
              data-midi={midi}
              role="button"
              tabIndex={isDisabled
                ? -1
                : effectiveSelection === midi || (effectiveSelection === null && midi === lowestKey)
                  ? 0
                  : -1}
              aria-label={`Play ${name}`}
              aria-pressed={isActive}
              aria-disabled={isDisabled || undefined}
              className={isTarget ? 'piano-key-target' : undefined}
              style={{
                position: 'absolute',
                left: x,
                top: 0,
                width: WHITE_KEY_WIDTH - 1,
                height: whiteKeyHeight,
                background: isActive
                  ? 'var(--color-accent, #4a9eff)'
                  : 'var(--color-key-white, #ffffff)',
                border: isSelected
                  ? '3px solid var(--color-accent, #4a9eff)'
                  : isTarget
                    ? '3px solid var(--color-target, #ff6600)'
                    : '1px solid var(--color-key-white-border, #ccc)',
                borderRadius: '0 0 4px 4px',
                cursor: isDisabled ? 'default' : 'pointer',
                opacity: isDisabled ? 0.35 : 1,
                userSelect: 'none',
                touchAction: 'none',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'flex-end',
                alignItems: 'center',
                paddingBottom: 8,
                boxSizing: 'border-box',
                zIndex: 1,
                transition: 'background 0.05s',
                animation: isTarget ? 'pulse-target 1.5s ease-in-out infinite' : undefined,
              }}
              onPointerDown={handlePointerDown(midi)}
              onPointerUp={handlePointerUp(midi)}
              onPointerLeave={handlePointerLeave(midi)}
              onKeyDown={handleKeyDown(midi)}
              onKeyUp={handleKeyUp}
            >
              {isALabel && (
                <span
                  style={{
                    fontSize: 10,
                    color: isActive ? 'var(--color-key-white, #fff)' : 'var(--color-key-label-dark, #333)',
                    fontWeight: 600,
                    pointerEvents: 'none',
                  }}
                >
                  {name}
                </span>
              )}
              {isCommitted && (
                <span
                  style={{
                    fontSize: 12,
                    color: 'var(--color-success, #00e676)',
                    pointerEvents: 'none',
                    marginTop: 2,
                  }}
                >
                  ✓
                </span>
              )}
            </div>
          );
        })}

        {/* Black keys */}
        {blackKeyPositions.map(({ midi, x }) => {
          const isActive = activeTones.has(midi);
          const isSelected = selectedKeyId === midi;
          const isCommitted = isPlaying && tuningSimCompleted.has(midi);
          const isTarget = isPlaying && tuningSimTargetMidi === midi;
          const isDisabled = isKeyDisabled(midi);

          return (
            <div
              key={midi}
              data-midi={midi}
              role="button"
              tabIndex={isDisabled ? -1 : selectedKeyId === midi ? 0 : -1}
              aria-label={`Play ${midiToNoteName(midi)}`}
              aria-pressed={isActive}
              aria-disabled={isDisabled || undefined}
              className={isTarget ? 'piano-key-target' : undefined}
              style={{
                position: 'absolute',
                left: x,
                top: 0,
                width: BLACK_KEY_WIDTH,
                height: blackKeyHeight,
                background: isActive
                  ? 'var(--color-accent, #4a9eff)'
                  : 'var(--color-key-black, #1a1a2e)',
                border: isSelected
                  ? '3px solid var(--color-accent, #4a9eff)'
                  : isTarget
                    ? '3px solid var(--color-target, #ff6600)'
                    : '1px solid var(--color-key-black-border, #000)',
                borderRadius: '0 0 3px 3px',
                cursor: isDisabled ? 'default' : 'pointer',
                opacity: isDisabled ? 0.35 : 1,
                userSelect: 'none',
                touchAction: 'none',
                zIndex: 2,
                boxSizing: 'border-box',
                transition: 'background 0.05s',
                animation: isTarget ? 'pulse-target 1.5s ease-in-out infinite' : undefined,
              }}
              onPointerDown={handlePointerDown(midi)}
              onPointerUp={handlePointerUp(midi)}
              onPointerLeave={handlePointerLeave(midi)}
              onKeyDown={handleKeyDown(midi)}
              onKeyUp={handleKeyUp}
            >
              {isCommitted && (
                <span
                  style={{
                    position: 'absolute',
                    bottom: 4,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    fontSize: 10,
                    color: 'var(--color-success, #00e676)',
                    pointerEvents: 'none',
                  }}
                >
                  ✓
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
