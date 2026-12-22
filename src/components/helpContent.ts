// In-app help content for Fake Piano. Plain serializable data (no JSX) so it
// stays easy to edit and is i18n-ready. Section `id`s are typed keys — they are
// also the scroll anchors used by openHelp(id).

export const HELP_SECTION_IDS = [
  'getting-started',
  'polyphony',
  'tuning-practice',
  'calibration-test',
  'b-curve',
  'cents',
  'partials',
  'profiles',
  'midi-input',
  'grand-mode',
  'credits',
] as const;

export type HelpSectionId = (typeof HELP_SECTION_IDS)[number];

export interface HelpSection {
  id: HelpSectionId;
  title: string;
  /** Paragraphs rendered as <p>. */
  body: string[];
  /** Optional ordered list rendered as <ol>. */
  steps?: string[];
  /** Optional highlighted callout rendered as <aside>. */
  tip?: string;
}

export const HELP_SECTIONS: HelpSection[] = [
  {
    id: 'getting-started',
    title: 'Getting started (two-device setup)',
    body: [
      'Fake Piano is a tone generator that simulates a piano. It is meant to be used together with the Strobopro tuner app running on a second device.',
      'Fake Piano produces tones with a mathematically known inharmonicity, so Strobopro has something accurate to measure.',
    ],
    steps: [
      'Open Fake Piano on device A (the tone generator).',
      'Open Strobopro on device B (the tuner).',
      'Place device B’s microphone near device A’s speaker.',
      'Pick the same piano Profile in both apps (e.g. "Upright").',
      'Tap a key — Strobopro should read 0.0 cents when this app’s cents offset is 0.',
      'Adjust cents with the jog wheel — Strobopro should read the matching offset.',
    ],
  },
  {
    id: 'polyphony',
    title: 'Polyphonic mode',
    body: [
      'By default Fake Piano is monophonic: each new key strike replaces the previous tone, like a single-note tone generator. Tick the Polyphonic checkbox in the controls bar to let up to 16 notes sound together — useful for checking intervals and chords against Strobopro.',
      'When more than 16 keys sound at once, the oldest still-sounding note is released to make room, which keeps the audio engine responsive on phones. With ∞ Sustain held down on the Grand (Model Sim) engine, a released note keeps ringing until the pedal lifts — as on a real grand — so the pedal, not the cap, damps it. Turning the checkbox off does not cut notes that are already sounding; your next strike returns to the single-tone behavior. Like the engine choice, the setting is not persisted — it resets to off when the page reloads.',
    ],
  },
  {
    id: 'tuning-practice',
    title: 'Tuning Practice (ear-training game)',
    body: [
      'A practice game for tuning by ear. When you start it, every key on the keyboard is detuned by a random amount (within ±50 cents).',
      'The target is flat: bring every note to exactly 0.0 cents (equal temperament, no stretch). There is no sharp/flat hint and no cents readout during the game — you tune by ear.',
    ],
    steps: [
      'Tap a detuned key and hold it.',
      'Read the pitch error on a second device running Strobopro, held nearby.',
      'Use the Cents jog wheel to dial the note back to 0.0 cents.',
      'Tap "Commit" to lock in that key and move to the next.',
      'When you’re done, tap "Reveal Results" for a grade (A+ to F).',
    ],
    tip: 'You need a second device running Strobopro — Fake Piano gives you no cents readout during the game on purpose. In Grand (Model Sim) mode the same game plays a fitted concert grand: the target is 0 cents on that piano’s own stretched tuning (dial each key back to the instrument’s pitch, not to equal temperament).',
  },
  {
    id: 'calibration-test',
    title: 'Calibration Test (Strobopro accuracy check)',
    body: [
      'A 5-step wizard (formerly called "PTA Test" — PTA stands for Piano Tuning Assistant) that checks how accurately Strobopro measures a piano.',
      'Fake Piano is the speaker: it plays tones whose inharmonicity (the B value) is known exactly. Strobopro is the listener: it measures those tones. The test compares Strobopro’s measurements against the known truth and gives a letter grade.',
    ],
    steps: [
      'Setup: pick piano type, octave style, and the A4 reference frequency.',
      'Bridge break: confirm where wound bass strings meet plain treble wire.',
      'Measure: play each of 8 sample notes, read the B value off Strobopro, and type it in.',
      'Review: compare the generated stretch curve against Strobopro’s.',
      'Results: see your accuracy grade and per-note errors.',
    ],
  },
  {
    id: 'b-curve',
    title: 'B Curve (inharmonicity)',
    body: [
      'Piano strings are stiff, so their upper harmonics (overtones) ring slightly sharp. This effect is called inharmonicity, and each note’s amount of it is its B coefficient.',
      'The B Curve shows B across all 100 keys: long bass strings have low B, short treble strings have higher B. The exact relationship is fₙ = n·f₁·√((1+B·n²)/(1+B)), where fₙ is the n-th partial.',
      'Open the B Curve editor to pick a preset piano profile, or switch to Custom mode to shape the curve yourself with the Rigaud model parameters.',
    ],
  },
  {
    id: 'cents',
    title: 'Cents',
    body: [
      'A cent is 1/100th of a semitone (the distance between two adjacent keys). The Cents jog wheel lets you fine-tune the selected note’s pitch from −100 to +100 cents, at 0.1-cent precision.',
      'Drag left/right to adjust; faster drags move further, and momentum carries after release. The readout turns green when the note is within ±0.1 cents of in-tune.',
    ],
    tip: 'Keyboard shortcuts: Q/A = ±1¢, W/S = ±0.1¢, E/D = ±0.01¢, R = reset. In Grand (Model Sim) mode the offset is relative to the fitted piano’s own pitch — the A4 reference setting does not apply to that engine.',
  },
  {
    id: 'partials',
    title: 'Partials',
    body: [
      'A piano tone is built from several sine waves: the fundamental pitch plus higher overtones called partials. Because of inharmonicity, the higher partials sound sharp.',
      'The Partials slider (1–10) controls how many partials each tone uses. More partials give a richer, more realistic tone but use more CPU.',
    ],
  },
  {
    id: 'profiles',
    title: 'Profiles',
    body: [
      'A Profile is a complete B curve for a particular kind of piano. Fake Piano ships 8 presets copied from real pianos, from a large Concert Grand (low inharmonicity) to a small Spinet (high inharmonicity).',
      'Changing the profile regenerates all 100 keys’ B values, so the tone and the calibration truth change together. Use the same profile on both devices when testing Strobopro.',
    ],
  },
  {
    id: 'midi-input',
    title: 'MIDI Input & Velocity',
    body: [
      'If your browser supports Web MIDI (Chrome, Edge, Opera), you can play Fake Piano from a MIDI controller: after your first interaction on the page (a click or key press), the browser may ask permission to use MIDI — allow it, connect your controller and play. Notes on any channel drive the keyboard; a sustain pedal (CC64) works like the ∞ Sustain checkbox. Browsers without Web MIDI (e.g. Firefox/Safari) simply stay keyboard-driven.',
      'MIDI note-on velocity maps to a calibrated hammer speed on the Grand (Model Sim) engine: soft presses play quieter, hard presses louder, exactly like a real action. On the virtual on-screen keys, pressing deeper on a key strikes harder. The Synth engine has no velocity concept — its tone is analytically fixed.',
      'Offline: Grand (Model Sim) engine assets are cached after your first use and Grand keeps working without a network. Reloading the page offline always starts in the default Synth engine (your engine choice is not persisted); re-entering Grand works from the cache. Cached entries refresh automatically when the engine is updated; browsers may evict them under storage pressure (iOS Safari purges unused site data after about a week), in which case Grand simply re-downloads next time you are online.',
    ],
  },
  {
    id: 'grand-mode',
    title: 'Grand (Model Sim) Engine',
    body: [
      'Grand (Model Sim) is a second sound engine built on open_grand, an open-source physical concert-grand synthesis: instead of summing analytically exact partials, it models the strings, hammers and soundboard of a real concert grand. Select it in the profile picker (the option labelled “Grand (Model Sim)”).',
      'The first switch downloads the engine (~3.6 MB) and stays cached for offline use. Grand requires a modern browser: WebAssembly SIMD, AudioWorklet and a secure context (HTTPS or localhost). On browsers without these, the option simply does not appear and the classic Synth engine keeps working.',
      'In Grand mode some Synth-only features are hidden (sweeps, custom partials, the B-curve editor, the calibration test) because the physical model cannot render them faithfully; the keyboard covers the 88 standard keys, and keys struck with more force sound louder — via MIDI velocity or by pressing deeper on the on-screen keys.',
    ],
  },
  {
    id: 'credits',
    title: 'Credits & Licenses',
    body: [
      'The Grand (Model Sim) engine is built on open_grand by o-zhu, an open-source physical concert-grand synthesis model, MIT licensed (Copyright (c) 2026 Open Grand contributors). The engine’s WebAssembly modules are used as built; the vendored JavaScript was minimally adapted for this build (ESM import-attribute stripping and an inlined math helper) — details are in the full notice.',
      'The physical model’s fitted parameters derive from the bitKlavier Grand sample collection (September 2021, Taplin Auditorium, Princeton) — Matt Wang (piano), Andrés Villalta (recording), Dan Trueman (production), Princeton Department of Music — used under CC BY 4.0. Upstream change notice: "Changes in this project include spectral and decay analysis, numerical fitting, reduction to synthesis parameters and comparisons to generated tones."',
      'The room acoustics are adapted from the Open Database of Spatial Room Impulse Responses at Detmold University of Music, v0.2, Set C (2020) — Sebastia Vicenc Amengual Gari, Banu Sahin, Dusty Eddy and Malte Kob — https://doi.org/10.5281/zenodo.4116247 , CC BY 4.0. Changes include time alignment, stereo decoding, removal of the direct arrival, level normalization, filtering, scaling the delay times, mixing multiple seating positions and resampling. No endorsement is implied.',
      'Full license texts and the complete change notice: the NOTICE file shipped with the engine assets (/fakepiano/grand/NOTICE.md).',
      'Everything else in Fake Piano is original work. The Synth engine (the default) and all tuning models are computed in-app.',
    ],
  },
];
