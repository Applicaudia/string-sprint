// S5 mobile measurement over a RAW page-level CDP websocket (Android Chrome
// exposes /devtools/page/<id> sockets but not the browser-level one, so
// playwright's connectOverCDP is unavailable).
//
// Prereqs: adb device, `adb forward tcp:9333 localabstract:chrome_devtools_remote`,
// `adb reverse tcp:5199 tcp:5199`, tab opened via `am start -d <url>`.
// Usage: bun scripts/measure-s5-mate.mjs [page-id] [cdp-http-url]
//   (default CDP http endpoint: http://localhost:9333)
const CDP_HTTP = process.argv[3] || 'http://localhost:9333';
const L = (...a) => console.error('[s5-mate]', ...a); // stderr: survives timeout kills (bun stdout is block-buffered)
const pageId = process.argv[2];
const VOICES = Number(process.env.MATE_VOICES || 8);

const list = await (await fetch(`${CDP_HTTP}/json/list`)).json();
L('targets:', list.map((p) => p.url.slice(0, 50)).join(' | '));
const target = pageId
  ? list.find((p) => p.id === pageId)
  : list.find((p) => p.url.includes('fakepiano'));
if (!target) throw new Error('fakepiano tab not found: ' + JSON.stringify(list.map((p) => p.url)));

L('target:', target.id, target.url);
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = () => { L('ws open'); res(); }; ws.onerror = rej; });

let seq = 0;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { resolve, reject } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
  }
};
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });

const EXPR_BODY = `  try {
    const d = window.__grandEngineDebug;
    if (!d) { finish({ err: 'needs DEV build' }); return; }
    window.__s5step = 'debug-ok';
    const router = await import(new URL('src/audio/engineRouter.ts', location.href).href);
    window.__s5step = 'import-ok';
    // Direct init (bypasses initSynth's module-cached promise: a pre-gesture
    // call on this page left it pending forever — Chrome never settles a
    // resume() made without user activation; see M4 notes).
    const eng = router.getSynthEngine();
    await eng.init();
    window.__grandEngineDebug.store.getState().initAudio();
    window.__s5step = 'initsynth-ok';
    const st = d.store.getState();
    st.setEngine('grand');
    router.ensureGrandLoaded();
    window.__s5step = 'load-started';
    const t0 = performance.now();
    for (let i = 0; i < 300; i++) {
      if (d.store.getState().grandState === 'ready') break;
      await new Promise(r => setTimeout(r, 100));
    }
    if (d.store.getState().grandState !== 'ready') { finish({ err: 'grand never ready' }); return; }
    window.__s5step = 'grand-ready';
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
    window.__s5Longtasks = 0;
    new PerformanceObserver(list => { window.__s5Longtasks += list.getEntries().length; })
      .observe({ entryTypes: ['longtask'] });
    window.__s5step = 'chord-setup';
    // FOUR simultaneous voices at the ENGINE level: the store is monophonic
    // (each playNote replaces activeTones — Codex M4 HIGH 1), so driving
    // playNote four times measures ONE voice, not a chord.
    const config = (midi) => ({
      frequency: 440 * Math.pow(2, (midi - 69) / 12),
      B: 0, centsOffset: 0, numPartials: 8,
      sustainDuration: 10, infiniteSustain: true, velocity: 80, strike: midi,
    });
    // 16 midis, all in the Grand range — slice(0, VOICES) serves the S5
    // chord, the 8-voice probe, and the poly epic's 16-voice cap (D1);
    // MATE_VOICES env selects the count.
    const chord = [48, 52, 55, 60, 64, 67, 72, 76, 79, 84, 88, 91, 36, 40, 43, 45];
    const voices = chord.slice(0, ${VOICES});
    const strikeChord = () => {
      for (const midi of voices) ge.playTone(midi, config(midi), true, 80);
    };
    strikeChord();
    const activeBefore = voices.filter(m => ge.isToneActive(m));
    if (activeBefore.length !== voices.length) {
      for (const midi of voices) ge.stopTone(midi);
      finish({ err: 'chord did not start 4 voices: ' + JSON.stringify(activeBefore) });
      return;
    }
    window.__s5step = 'chord-running';
    // Timestamped samples, steady state only (t >= 500ms — attack warm-up
    // excluded); peak < 0.005 = signal too weak to judge -> hard failure
    // (never a silent pass). Criterion: 0 dips below 1% of peak. (Codex M4 MED 6.)
    const samples = [];
    const start = performance.now();
    let peak = 0;
    let nextRestrike = start + 2000;
    while (performance.now() - start < 10000) {
      if (performance.now() >= nextRestrike) {
        strikeChord();
        nextRestrike += 2000;
        await new Promise(r => setTimeout(r, 60));
      }
      const v = rms();
      samples.push({ t: performance.now() - start, v });
      if (v > peak) peak = v;
      await new Promise(r => setTimeout(r, 32));
    }
    if (peak < 0.005) {
      for (const midi of voices) ge.stopTone(midi);
      finish({ err: 'chord signal too weak to judge (peak ' + peak.toFixed(5) + ')' });
      return;
    }
    const steady = samples.filter(s => s.t >= 500);
    const dropouts = steady.filter(s => s.v < peak * 0.01);
    for (const midi of voices) ge.stopTone(midi);
    finish({
      ttfs, sampleRate, peak,
      dropoutCount: dropouts.length,
      dropoutTimesMs: dropouts.map(s => Math.round(s.t)),
      sampleCount: samples.length,
      voicesActive: activeBefore.length,
      longtasks: window.__s5Longtasks,
      voicesRequested: ${VOICES},
      ua: navigator.userAgent,
      cores: navigator.hardwareConcurrency,
    });
  } catch (e) { finish({ err: e && e.message }); }`;



await send('Runtime.enable');
// Pre-flight: a fresh/reloaded page needs user activation before any audio
// init can settle (Chrome never settles a pre-activation resume()). Tap
// via CDP (trusted input) and poll until the App's init-on-gesture has
// actually completed; retry taps while it hasn't.
L('pre-flight: activating…');
// adb taps (device-level, works unlocked) — CDP Input.dispatchTouchEvent
// pends forever on this Chrome/Android build when dispatched via the page
// socket.
import { execSync } from 'node:child_process';
const ADB = process.env.MATE_ADB || 'adb -s LHS7N19122026550';
const tap = () => { try { execSync(`${ADB} shell input tap 540 1500`, { timeout: 10_000 }); } catch { /* tap best-effort; pre-flight polling judges success */ } };
for (let i = 0; i < 10; i++) {
  tap();
  await new Promise((r) => setTimeout(r, 2500));
  const chk = await send('Runtime.evaluate', {
    expression: "String(window.__grandEngineDebug?.store.getState().isAudioInitialized)",
    returnByValue: true,
  });
  if (chk.result?.value === 'true') { L('pre-flight: audio init confirmed'); break; }
  L('pre-flight attempt ' + (i + 1) + ': not yet (' + chk.result?.value + ')');
}
L('runtime enabled');
// Wrapper: one promise, one explicit resolve — the measurement body calls
// finish() itself, and a watchdog guarantees return even if init hangs.
// (Do NOT race a never-settling promise via .then chains here: CDP
// awaitPromise hangs on that shape — see M4 notes.)
const WATCHDOGED = `(new Promise((resolve) => {
  const finish = (v) => { try { resolve(JSON.stringify(v)); } catch (e) { resolve(JSON.stringify({ err: 'stringify: ' + e.message })); } };
  setTimeout(() => finish({ err: 'in-page watchdog timeout (90s), last step: ' + (window.__s5step || 'start') }), 90000);
  (async () => {
    ${EXPR_BODY}
  })().then((v) => finish(v)).catch((e) => finish({ err: e && e.message }));
}))`;

const evalResult = await send('Runtime.evaluate', {
  expression: WATCHDOGED,
  awaitPromise: true,
  returnByValue: true,
});
L('evaluate returned');
if (evalResult.exceptionDetails) {
  throw new Error('page error: ' + JSON.stringify(evalResult.exceptionDetails.exception?.description || evalResult.exceptionDetails));
}
const parsed = JSON.parse(evalResult.result.value); // finish() pre-serializes
if (parsed.err) throw new Error('measurement failed: ' + parsed.err);
const r = parsed;
L('measurement ok');
console.log(JSON.stringify({
  voicesRequested: r.voicesRequested,
  ua: r.ua,
  cores: r.cores,
  timeToReadyMs: Math.round(r.ttfs),
  sampleRate: r.sampleRate,
  voicesActive: r.voicesActive,
  chordPeakRms: r.peak.toFixed(5),
  steadyStateDropouts: r.dropoutCount,
  dropoutTimesMs: r.dropoutTimesMs,
  rmsSamples: r.sampleCount,
  longtasks: r.longtasks,
  thresholds: { steadyStateDropouts: 0 },
}, null, 2));
ws.close();
