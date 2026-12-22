Active: M2 Phase 2 | Item: planning gate running on M2 design (D5–D7, M2-1..8)
Epic plan: docs/plan-for-grand-mode.md
Branch: main (M1 merge 017e33c + wrap 533c9da)
Open_grand reference clone: /tmp/open_grand (shallow, MIT)
M2 decisions: D5 0¢ = fitted stretch (USER DECIDED 2026-12-22 — Grand stays a real piano, game gains 'grand' targets mode, Synth game unchanged); D6 retune = node re-construction with patched params copy (explorer-verified: no vendored retune message exists, model immutable post-init, processorOptions clone → pristine copy reusable); D7 debounce ~250ms + router re-strike via onRetune, re-attack artifact accepted.
Explorer facts (grand retune path): worklet protocol = standby/dispose/display/settings/inspect/watchPlate/recycle/play/stop/live — none touches model bytes or init(); Lune ctor does instantiate+params-copy+init (lune.mjs:17-21); settings are live-applied, model changes only via construction; parameters ArrayBuffer NOT detached (pristine main-thread copy reusable); adapter must retain module/img/luneCode/params (currently dropped).
S6 math: patch curve[i].freq + that key's mode f floats before init; +25.2¢ measured. Live mid-sustain retune impossible (poles + reset).
Next: gate verdict → resolve → Phase 3 build (M2-1..M2-6) → silent verify (M2-7) → gates/Codex/PR (M2-8).
Constraint (standing): no audible speaker output during automated verification — analyser taps + gain-0 gate only.
Blockers: none.
