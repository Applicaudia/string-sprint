// S5 measurement harness (M4-5): desktop time-to-first-sound, 10s 4-note
// chord dropout check, main-thread CPU DURING the chord. SILENT — the Grand
// output gate stays muted; the analyser tap is pre-gate (project
// output-safety invariant). Runs real Chrome (`channel: 'chrome'` — the
// Playwright chromium binary is the 32kHz headless shell even headed).
//
// Usage: bun scripts/measure-s5.mjs [dev-url]
//   Requires a DEV build (__grandEngineDebug + getDebugTap are DEV-only).
//   Start one with: bun run dev --port 5199   → default URL below.
import { chromium } from '@playwright/test';

const BASE = process.argv[2] || 'http://localhost:5199/fakepiano/';
const wantVoices = Number(process.argv[3] || 8); // 4 = the S5 chord; 8 = polyphony probe

const browser = await chromium.launch({ headless: false, channel: 'chrome', args: ['--mute-audio'] });
const context = await browser.newContext();
const page = await context.newPage();
await page.goto(BASE);

// CDP CPU bracket WRAPS the chord evaluate (Codex M4 HIGH 2 / gate F1: the
// first cut measured the idle window AFTER playback and divided seconds by
// 1000 — wrong window, wrong units). CDP Performance durations are SECONDS
// of main-thread work; wall clock brackets the same window.
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
const cpuSnapshot = async () => {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const get = (name) => metrics.find((m) => m.name === name)?.value ?? 0;
  // TaskDuration overlaps ScriptDuration; take the larger as main-thread total.
  return Math.max(get('TaskDuration'), get('ScriptDuration'));
};

const cpuBefore = await cpuSnapshot();
const wallStart = Date.now();

const result = await page.evaluate(async (wantVoices) => {
  const d = window.__grandEngineDebug;
  if (!d) throw new Error('needs a DEV build (__grandEngineDebug) — run against `bun run dev`');
  const router = await import(new URL('src/audio/engineRouter.ts', location.href).href);
  await router.initSynth();
  const st = d.store.getState();
  st.setEngine('grand');
  router.ensureGrandLoaded();

  const t0 = performance.now();
  for (let i = 0; i < 300; i++) {
    if (d.store.getState().grandState === 'ready') break;
    await new Promise((r) => setTimeout(r, 100));
  }
  if (d.store.getState().grandState !== 'ready') throw new Error('grand never ready');
  const ttfs = performance.now() - t0;

  const ge = d.getGrandEngine();
  ge.muteAgain(); // SILENT
  const tap = ge.getDebugTap();
  const sampleRate = tap.ctx.sampleRate;
  const buf = new Float32Array(tap.analyser.fftSize);
  const rms = () => {
    tap.analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / buf.length);
  };

  // FOUR simultaneous voices: the store is monophonic (each playNote
  // replaces activeTones — Codex M4 HIGH 1), so the chord is driven at the
  // ENGINE level and all four voices are asserted active before measuring.
  const config = (midi) => ({
    frequency: 440 * Math.pow(2, (midi - 69) / 12),
    B: 0,
    centsOffset: 0,
    numPartials: 8,
    sustainDuration: 10,
    infiniteSustain: true,
    velocity: 80,
    strike: midi,
  });
  // 16 midis, all in the Grand range (MIDI_A0..MIDI_C8): slice(0, voices)
  // serves the S5 4-note chord, the M4 8-voice probe, and the poly epic's
  // 16-voice cap measurement (D1).
  const chord = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84, 88, 91, 36, 40, 43, 45];
  const voices = chord.slice(0, wantVoices);
  const strikeChord = () => {
    for (const midi of voices) ge.playTone(midi, config(midi), true, 80);
  };
  strikeChord();
  const activeBefore = voices.filter((m) => ge.isToneActive(m));
  if (activeBefore.length !== voices.length) {
    ge.stopAllVoices?.();
    for (const midi of voices) ge.stopTone(midi);
    throw new Error('chord did not start 4 voices: ' + JSON.stringify(activeBefore));
  }

  // Dropout detection (Codex M4 MED 6): timestamped samples, STEADY STATE
  // only (t ≥ 500ms after first strike — attack warm-up excluded),
  // criterion = 0 dips below 1% of peak. Peak < 0.005 RMS means the signal
  // never got loud enough to judge — hard failure, never a silent pass.
  const samples = []; // { t, v }
  const start = performance.now();
  let peak = 0;
  let nextRestrike = start + 2000;
  while (performance.now() - start < 10_000) {
    if (performance.now() >= nextRestrike) {
      strikeChord();
      nextRestrike += 2000;
      await new Promise((r) => setTimeout(r, 60));
    }
    const v = rms();
    samples.push({ t: performance.now() - start, v });
    if (v > peak) peak = v;
    await new Promise((r) => setTimeout(r, 32));
  }
  if (peak < 0.005) {
    for (const midi of voices) ge.stopTone(midi);
    throw new Error('chord signal too weak to judge (peak ' + peak.toFixed(5) + ')');
  }
  const steady = samples.filter((s) => s.t >= 500);
  const dropouts = steady.filter((s) => s.v < peak * 0.01);

  for (const midi of voices) ge.stopTone(midi);
  return {
    ttfs,
    sampleRate,
    peak,
    dropoutCount: dropouts.length,
    dropoutTimesMs: dropouts.map((s) => Math.round(s.t)),
    rmsSamples: samples.length,
    voicesActive: activeBefore.length,
  };
}, wantVoices);

const cpuAfter = await cpuSnapshot();
const wallSeconds = (Date.now() - wallStart) / 1000;
const cpuSeconds = cpuAfter - cpuBefore;
const cpuPct = (cpuSeconds / wallSeconds) * 100;

console.log(JSON.stringify({
  base: BASE,
  timeToReadyMs: Math.round(result.ttfs),
  sampleRate: result.sampleRate,
  voicesActive: result.voicesActive,
  voicesRequested: wantVoices,
  chordPeakRms: result.peak.toFixed(5),
  steadyStateDropouts: result.dropoutCount,
  dropoutTimesMs: result.dropoutTimesMs,
  rmsSamples: result.rmsSamples,
  mainThreadCpuPctOfCore: cpuPct.toFixed(1),
  cpuWindow: 'wraps the chord evaluate (load + grand-ready + 10s chord + teardown)',
  thresholds: { ttfsMs: 2500, steadyStateDropouts: 0, cpuPct: 25 },
}, null, 2));

await browser.close();
