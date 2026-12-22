// S6 spike probe (disposable): verify per-key pitch retune by patching the
// lune.bin model layout (piano.c Model struct) before init(rate).
// Measures the rendered fundamental via zero-crossing + FFT peak.
// Run: node spike/grand/centsProbe.mjs
import { readFileSync } from 'node:fs';

const RATE = 48000;
const KEY = 69; // A4, midi; Course index = KEY-21
const RATIO = Math.pow(2, 25 / 1200); // +25 cents
const expectedHz = 440 * RATIO;

const code = new WebAssembly.Module(readFileSync('spike/grand/lune.wasm'));
const parameters = readFileSync('spike/grand/lune.bin');

function makeLune() {
  const w = new WebAssembly.Instance(code, { env: Math }).exports;
  if (parameters.byteLength !== w.parameterBytes())
    throw new Error(`params size mismatch: ${parameters.byteLength} vs ${w.parameterBytes()}`);
  new Uint8Array(w.memory.buffer, w.params(), parameters.byteLength).set(new Uint8Array(parameters));
  return w;
}

// Model layout (piano.c): Course curve[88] (512B each, freq first float),
// Strike branch[5][88] (20B each: int first, int n, float contact, flight, life),
// Mode modes[125664] (24B each: float f,q,lx,ly,rx,ry).
const COURSE = 512, STRIKE = 20, NM = 125664;
const CURVE_OFF = 0, BRANCH_OFF = 88 * COURSE, MODES_OFF = BRANCH_OFF + 5 * 88 * STRIKE;

function patchKey(w, keyIdx, ratio) {
  const model = w.memory.buffer;
  const base = w.params(); // Model lives here, not at offset 0
  const freqOff = base + CURVE_OFF + keyIdx * COURSE;
  const f = new Float32Array(model, freqOff, 1);
  console.log(`curve[${keyIdx}].freq before: ${f[0].toFixed(3)} Hz`);
  f[0] *= ratio;
  let patched = 0;
  for (let layer = 0; layer < 5; layer++) {
    const off = base + BRANCH_OFF + (layer * 88 + keyIdx) * STRIKE;
    const first = new Int32Array(model, off, 1)[0];
    const n = new Int32Array(model, off + 4, 1)[0];
    if (n < 1) continue;
    const modes = new Float32Array(model, base + MODES_OFF + first * 24, n * 6); // n Mode records × 6 floats
    for (let i = 0; i < modes.length; i += 6) { modes[i] *= ratio; patched++; } // f = float 0 of each Mode
  }
  console.log(`patched ${patched} mode frequencies (x${ratio.toFixed(6)})`);
}

function fundamentalHz(w, seconds = 2) {
  const total = Math.round(seconds * RATE);
  const x = new Float32Array(total); // left channel, rendered in 128-frame blocks
  const BLOCK = 128;
  for (let off = 0; off < total; off += BLOCK) {
    const ptr = w.render(BLOCK) >>> 2; // float index, interleaved stereo
    const mem = new Float32Array(w.memory.buffer, ptr * 4, BLOCK * 2);
    for (let i = 0; i < BLOCK; i++) x[off + i] = mem[2 * i];
  }
  // Zero-crossing estimate
  let crossings = 0;
  for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) crossings++;
  const zc = (crossings * RATE) / (2 * seconds);
  // Coarse FFT peak (DFT around expected region, 2s window → 0.5Hz bins)
  let best = 0, bestHz = 0;
  const lo = Math.max(20, Math.floor((expectedHz * 0.8) / 0.5)), hi = Math.ceil((expectedHz * 1.3) / 0.5);
  for (let bin = lo; bin <= hi; bin++) {
    const hz = bin * 0.5;
    let re = 0, im = 0;
    for (let i = 0; i < x.length; i += 4) { // decimate for speed
      const t = (i / RATE) * 2 * Math.PI * hz;
      re += x[i] * Math.cos(t); im += x[i] * Math.sin(t);
    }
    const p = re * re + im * im;
    if (p > best) { best = p; bestHz = hz; }
  }
  return { zc, fftHz: bestHz };
}

// Baseline
let w = makeLune();
w.init(RATE);
w.event(1, KEY, 64); // HIT, midi 69, velocity 64
let base = fundamentalHz(w);
console.log(`baseline: zero-cross ${base.zc.toFixed(2)} Hz, fft peak ${base.fftHz.toFixed(1)} Hz`);

// Retuned: fresh instance, patch, init, hit
w = makeLune();
patchKey(w, KEY - 21, RATIO);
w.init(RATE);
w.event(1, KEY, 64);
const shifted = fundamentalHz(w);
console.log(`retuned:  zero-cross ${shifted.zc.toFixed(2)} Hz, fft peak ${shifted.fftHz.toFixed(1)} Hz`);
console.log(`expected fundamental ≈ ${expectedHz.toFixed(2)} Hz (+25 cents)`);

const shiftCents = 1200 * Math.log2(shifted.fftHz / base.fftHz);
console.log(`measured shift: ${shiftCents.toFixed(1)} cents (target +25)`);
