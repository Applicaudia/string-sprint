# Attribution — vendored open_grand assets

Production copies from https://github.com/o-zhu/open_grand (shallow clone,
2026-12-22). Vendored verbatim into `src/vendor/grand/` (code + JSON fit
params); runtime binaries live under `public/grand/` — `lune.wasm`,
`lune.bin`, `mechanism.wasm`, and the AudioWorklet bundle
`grand-worklet.bundle.js` (rebuilt from `src/audio/worklet.mjs` by
`node src/vendor/grand/build.mjs`). The Grand (Model Sim) engine in the app
uses these through `src/audio/grandEngine.ts`; user-visible attribution is
in the in-app Help sheet (Credits & Licenses).

## Code files (MIT License — full text)

`core.c`, `worklet.mjs`, `engine.mjs`, `voicing.mjs`, `lune.mjs`,
`player.mjs`, and the compiled `lune.wasm` (built from `src/audio/lune/piano.c`
+ `core.c`), `mechanism.wasm` (built from `core.c -DMECHANISM_ONLY`):

> MIT License
>
> Copyright (c) 2026 Open Grand contributors
>
> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.

## Fitted-parameter data files (CC BY 4.0 derivative)

`model.json`, `residues.json`, `upper.json`, `shank.json`,
`participation.json`, `duplex.json`, `phase.json`, `directivity.json`,
`lune.bin`:

Derived from the **bitKlavier Grand** sample collection (September 2021,
Taplin Auditorium, Princeton) — Matt Wang (piano), Andrés Villalta
(recording), Dan Trueman (production), Princeton Department of Music.
Creative Commons Attribution 4.0 International
https://creativecommons.org/licenses/by/4.0/

Upstream changes notice (from open_grand `NOTICE.txt`, preserved as
required): "Changes in this project include spectral and decay analysis,
numerical fitting, reduction to synthesis parameters and comparisons to
generated tones. Keep this credit, source and change notice with the
calibration results, including the fitted parameters."

**Fakepiano's changes so far:** none to the data files — vendored verbatim
(SHA256 in `sha256.txt`). Vendored code changes: ESM import attributes
(`with {type:'json'}`) stripped; `src/instrument/piano/scale.mjs` inlines the
three.js MathUtils formulas (lerp/smoothstep/smootherstep) it imported
upstream — fakepiano has no three dependency.

## Concert hall data — PRESENT in lune.wasm (CC BY 4.0, Detmold)

The vendored `lune.wasm` **embeds** the adapted room impulse data
(`concert.f32`, `#embed` in `src/audio/lune/piano.c`) even when the room is
not engaged: the dry-mode claim in earlier spike notes was wrong — the
default spike settings (`hall: 2`, `mix: 0.38`) DO run the room convolution.

> Concert hall
>
> Open Database of Spatial Room Impulse Responses at Detmold University
> of Music, v0.2, Set C (2020). Sebastia Vicenc Amengual Gari, Banu Sahin,
> Dusty Eddy and Malte Kob, Detmold University of Music.
> https://doi.org/10.5281/zenodo.4116247
> Creative Commons Attribution 4.0 International
> https://creativecommons.org/licenses/by/4.0/
>
> Lune Physical fits acoustic flight paths, damped modes and a scattering
> network to the earlier concert space. Its room starts with empty delay
> lines. The separate Inside the sound study retains the stereo room matrix
> in concert.f32 and physical.wasm. This matrix is adapted from these
> measurements and carries the same license. Changes include time alignment,
> stereo decoding, removal of the direct arrival, level normalization,
> filtering, scaling the delay times, mixing multiple seating positions and
> resampling. No endorsement is implied.

**M1 decision (D1): keep the room.** A dry-only build would require a
`-DROOM`-less lune rebuild via a new wasm toolchain effort — rejected; the
default settings (`hall: 2`, `mix: 0.38`) run the room convolution and the
attribution above therefore ships with the engine (Help → Credits &
Licenses).
