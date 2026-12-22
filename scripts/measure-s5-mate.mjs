// S5 mobile measurement over a RAW page-level CDP websocket (Android Chrome
// exposes /devtools/page/<id> sockets but not the browser-level one, so
// playwright's connectOverCDP is unavailable).
//
// Prereqs: adb device, `adb forward tcp:9333 localabstract:chrome_devtools_remote`,
// `adb reverse tcp:5199 tcp:5199`, tab opened via `am start -d <url>`.
// Usage: bun scripts/measure-s5-mate.mjs [page-id]
const CDP_HTTP = process.argv[3] || 'http://localhost:9333';
const L = (...a) => console.error('[s5-mate]', ...a); // stderr: survives timeout kills (bun stdout is block-buffered)
const pageId = process.argv[2];

const list = await (await fetch(`${CDP_HTTP}/json/list`)).json();
L('targets:', list.map((p) => p.url.slice(0, 50)).join(' | '));
const target = pageId
  ? list.find((p) => p.id === pageId)
  : list.find((p) => p.url.includes('fakepiano'));
if (!target) throw new Error('fakepiano tab not found: ' + JSON.stringify(list.map((p) => p.url)));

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
    st.setInfiniteSustain(true);
    const strike = () => {
      for (const m of [48, 52, 55, 60]) st.playNote(m, 80);
      router.runEngineSync();
    };
    strike();
    window.__s5step = 'chord-running';
    const samples = [];
    const start = performance.now();
    let peak = 0;
    let nextRestrike = start + 2000;
    while (performance.now() - start < 10000) {
      if (performance.now() >= nextRestrike) {
        strike();
        nextRestrike += 2000;
        await new Promise(r => setTimeout(r, 60));
      }
      const v = rms();
      samples.push(v);
      if (v > peak) peak = v;
      await new Promise(r => setTimeout(r, 32));
    }
    const dropoutCount = samples.filter(v => v < peak * 0.01).length;
    st.setInfiniteSustain(false);
    st.stopAll();
    router.runEngineSync();
    finish({
      ttfs, sampleRate, peak, dropoutCount,
      sampleCount: samples.length,
      longtasks: window.__s5Longtasks,
      ua: navigator.userAgent,
      cores: navigator.hardwareConcurrency,
    });
  } catch (e) { finish({ err: e && e.message }); }`;



await send('Runtime.enable');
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
  ua: r.ua,
  cores: r.cores,
  timeToReadyMs: Math.round(r.ttfs),
  sampleRate: r.sampleRate,
  chordPeakRms: r.peak.toFixed(5),
  dropoutSamples: r.dropoutCount,
  rmsSamples: r.sampleCount,
  longtasks: r.longtasks,
  thresholds: { dropoutSamples: 0 },
}, null, 2));
ws.close();
