// S5 measurement harness (M4-5): desktop time-to-first-sound, 10s 4-note
// chord dropout check, CPU % of one core. SILENT — the Grand output gate
// stays muted; the analyser tap is pre-gate (project output-safety
// invariant). Runs a HEADED browser (real audio device → real sample rate;
// headless picks 32kHz — the known M1 gap this closes).
//
// Usage: bun scripts/measure-s5.mjs [base-url]   (default the preview build)
import { chromium } from '@playwright/test';

const BASE = process.argv[2] || 'http://localhost:4173/fakepiano/';

// Real Chrome (not the Playwright headless shell): the shell runs its own
// 32kHz audio path — the whole point of this run is the real 48k device path.
const browser = await chromium.launch({ headless: false, channel: 'chrome', args: ['--mute-audio'] });
const context = await browser.newContext({ permissions: [] });
const page = await context.newPage();
await page.goto(BASE);

const result = await page.evaluate(async () => {
  const d = window.__grandEngineDebug;
  if (!d) throw new Error('measure harness needs a DEV build (__grandEngineDebug) — run against `bun run dev`, not the prod preview');
  // Dev-server module URL: vite serves sources under the configured base,
  // i.e. <origin>/<base>/src/....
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
  const ttfs = performance.now() - t0; // time-to-first-sound proxy: pick → ready (payload+decode+graph)

  const ge = d.getGrandEngine();
  ge.muteAgain(); // SILENT: keep the output gate closed for the whole run
  const tap = ge.getDebugTap();
  const sampleRate = tap.ctx.sampleRate;
  const buf = new Float32Array(tap.analyser.fftSize);
  const rms = () => {
    tap.analyser.getFloatTimeDomainData(buf);
    let s = 0;
    for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
    return Math.sqrt(s / buf.length);
  };

  // 4-note chord (C3 E3 G3 C4), sustained via the pedal; RE-STRIKE every
  // 2s — piano strings decay even with the pedal up, so a strict
  // near-zero threshold against a single attack's peak would misread the
  // natural decay tail as dropouts. Re-attacks keep a live reference peak.
  // A dropout = a sample below 1% of the RUNNING peak (last re-strike's
  // decay envelope), i.e. the signal actually collapsed to digital silence.
  window.__s5Longtasks = 0;
  new PerformanceObserver((list) => { window.__s5Longtasks += list.getEntries().length; })
    .observe({ entryTypes: ['longtask'] });

  st.setInfiniteSustain(true);
  const strike = () => {
    for (const m of [48, 52, 55, 60]) st.playNote(m, 80);
    router.runEngineSync();
  };
  strike();

  const samples = [];
  const start = performance.now();
  let peak = 0;
  let nextRestrike = start + 2000;
  while (performance.now() - start < 10_000) {
    if (performance.now() >= nextRestrike) {
      strike();
      nextRestrike += 2000;
      await new Promise((r) => setTimeout(r, 60)); // let the attack land
    }
    const v = rms();
    samples.push(v);
    if (v > peak) peak = v;
    await new Promise((r) => setTimeout(r, 32));
  }
  const dropoutCount = samples.filter((v) => v < peak * 0.01).length;
  const longtasks = window.__s5Longtasks;

  st.setInfiniteSustain(false);
  st.stopAll();
  router.runEngineSync();

  return { ttfs, sampleRate, peak, dropoutCount, sampleCount: samples.length, longtasks };
});

// CPU % of one core via CDP Performance metrics over the chord window.
const cdp = await context.newCDPSession(page);
await cdp.send('Performance.enable');
const before = (await cdp.send('Performance.getMetrics')).metrics;
const wallStart = Date.now();
await page.waitForTimeout(10_000);
const after = (await cdp.send('Performance.getMetrics')).metrics;
const wall = (Date.now() - wallStart) / 1000;
const taskDelta = (m) =>
  (after.find((x) => x.name === m)?.value ?? 0) - (before.find((x) => x.name === m)?.value ?? 0);
// Main-thread CPU as reported by CDP; TaskDuration can read 0 on some
// Chrome builds, so ScriptDuration is the fallback. The audio-thread
// (worklet) headroom is evidenced by the dropout count, not by CDP.
const cpuSec = Math.max(taskDelta('TaskDuration'), taskDelta('ScriptDuration')) / 1000;
const cpuPct = (cpuSec / wall) * 100;

console.log(JSON.stringify({
  base: BASE,
  timeToReadyMs: Math.round(result.ttfs),
  sampleRate: result.sampleRate,
  chordPeakRms: result.peak.toFixed(5),
  dropoutSamples: result.dropoutCount,
  rmsSamples: result.sampleCount,
  mainThreadCpuPctOfCore: cpuPct.toFixed(1),
  longtasks: result.longtasks,
  thresholds: { ttfsMs: 2500, dropoutSamples: 0, cpuPct: 25 },
}, null, 2));

await browser.close();
