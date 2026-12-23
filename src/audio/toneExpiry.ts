// ToneExpiryMap: per-midi decay timers for engines whose tones die on their
// own (TD-UI-010). Synth schedules expiry per tone internally; the Grand
// engine's vendored physical model gives no voice-end signal, so the adapter
// estimates decay with this map instead: every strike re-arms the note's
// timer, and firing removes the note from the engine's active state and
// notifies the router (which syncs the store — see pianoEngine.ts contract
// note). Timer fns are injectable so tests run on fake timers.

export interface ToneExpiryOptions {
  /** How long after a strike the tone is considered decayed. */
  decayMs: number;
  /** Called once per expiry, after the midi is no longer armed. */
  onExpired: (midi: number) => void;
  /** Injectable clock (defaults to window timers). */
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

export class ToneExpiryMap {
  private readonly timers = new Map<number, unknown>();
  private readonly options: Required<ToneExpiryOptions>;

  constructor(options: ToneExpiryOptions) {
    this.options = {
      schedule:
        options.schedule ??
        ((fn: () => void, ms: number) => setTimeout(fn, ms)),
      cancel: options.cancel ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>)),
      decayMs: options.decayMs,
      onExpired: options.onExpired,
    };
  }

  /** (Re-)arm the decay timer for a struck tone. Resets any pending expiry —
   *  a re-strike restarts the physical decay. */
  arm(midi: number): void {
    this.clear(midi);
    this.timers.set(
      midi,
      this.options.schedule(() => {
        this.timers.delete(midi);
        this.options.onExpired(midi);
      }, this.options.decayMs),
    );
  }

  /** Cancel the timer for a tone stopped by other means (key release,
   *  engine stop, eviction). */
  clear(midi: number): void {
    const handle = this.timers.get(midi);
    if (handle !== undefined) {
      this.options.cancel(handle);
      this.timers.delete(midi);
    }
  }

  clearAll(): void {
    for (const midi of [...this.timers.keys()]) this.clear(midi);
  }

  /** Test seam: is a decay timer currently pending for `midi`? */
  isArmed(midi: number): boolean {
    return this.timers.has(midi);
  }
}
