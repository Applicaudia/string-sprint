// spike/grand/src/action/linkage.mjs
var { cos, sin, asin, hypot, atan2 } = Math;
var unit = (x) => Math.max(0, Math.min(1, x));
var smooth = (x) => unit(x) ** 2 * (3 - 2 * unit(x));
var mix = (a, b, t) => a + (b - a) * t;
var turn = ([x, y], q, [a, b] = [0, 0]) => [a + x * cos(q) - y * sin(q), b + x * sin(q) + y * cos(q)];
var sub = ([x, y], [a, b]) => [x - a, y - b];
var around = (p, o, q) => turn(sub(p, o), q, o);
var distance = (p, o) => hypot(...sub(p, o));
var K = [246, 26];
var W = [422, 75];
var J = [320, 74];
var H = [332, 142];
var blow = 47.625;
var dip = 10.16;
var letOff = 1.27;
var aftertouch = 1.32;
var check = 12.7;
var keyLimit = asin(dip / K[0]);
var trigger = 1 - aftertouch / dip;
var escapeHeight = 1 - letOff / blow;
var shank = 130;
var crown = 48;
var stringY = H[1] + crown;
var knuckle = 17;
var radius = 4.85;
var crownRadius = 13.93;
var bore = hypot(shank, crown - crownRadius);
var offset = atan2(crown - crownRadius, shank);
var hammerAngle = (h) => asin((crown - crownRadius - blow * (1 - h)) / bore) - offset;
var roller = (h) => turn([knuckle, -7.2], hammerAngle(h), H);
var reach = distance(roller(0), J);
var angle = (x, y, z) => asin(Math.max(-1, Math.min(1, z / hypot(x, y)))) * Math.sign(x) - Math.atan(y / x);
function supportAngle(h) {
  const [x, y] = sub(roller(h), W), [a, b] = sub(J, W);
  const c = (x * x + y * y + a * a + b * b - reach * reach) * 0.5;
  return angle(a * y - b * x, a * x + b * y, c);
}
var final = supportAngle(escapeHeight);
var capHeight = 58;
var capRadius = 5.5;
function clearance(x, key, w) {
  const center = [x, capHeight - capRadius];
  return around(around(center, K, key * keyLimit), W, -w)[1] - center[1];
}
var capstan = [350 - 10 * clearance(350, trigger, final) / (clearance(360, trigger, final) - clearance(350, trigger, final)), capHeight];
function wippenAngle(k) {
  const [x, y] = sub(around([capstan[0], capHeight - capRadius], K, k * keyLimit), W);
  return -angle(x, y, capHeight - capRadius - W[1]);
}
function keyAtHeight(h) {
  const q = supportAngle(h);
  const d = clearance(capstan[0], 0, q), e = clearance(capstan[0], trigger, q);
  let k = trigger * d / (d - e);
  for (let i = 0; i < 2; i++) k -= clearance(capstan[0], k, q) * trigger / (e - d);
  return k;
}
var n = 384;
var keys = Array.from({ length: n + 1 }, (_, i) => keyAtHeight(escapeHeight * i / n));
function keyFor(h) {
  const f = unit(h / escapeHeight) * n, i = Math.min(n - 1, Math.floor(f));
  return mix(keys[i], keys[i + 1], f - i);
}
function drivenHeight(k) {
  if (k <= 0) return 0;
  if (k >= trigger) return escapeHeight;
  let i = 0, j = n;
  while (j - i > 1) {
    const m = i + j >> 1;
    if (keys[m] < k) i = m;
    else j = m;
  }
  return (i + (k - keys[i]) / (keys[j] - keys[i])) / n * escapeHeight;
}
var jackLength = reach - radius;
var restJack = atan2(J[0] - roller(0)[0], roller(0)[1] - J[1]);
var tender = [-10.6, 4];
var tenderKey = trigger - 0.046;
var button = around(turn(tender, 0, J), W, wippenAngle(tenderKey));

// spike/grand/src/action/action.mjs
var g = 9.80665;
var damperPickup = 0.39;
var pickupHeight = drivenHeight(damperPickup);
var returnTime = 0.074;
var resetTime = 0.39 * returnTime;
var checked = 1 - check / blow;
var dropped = escapeHeight - 1.4 / blow;
var resetKey = 1 - smooth(resetTime / returnTime);
var driveSlope = (trigger - keyFor(escapeHeight - 1e-3)) / 1e-3;
var coastPower = 1.45;
var coastDistance = coastPower * (1 - trigger) * blow * 1e-3 / driveSlope;
var escapeGap = letOff * 1e-3;
var liftedAt = 0.24 * returnTime;
var liftedHeight = drivenHeight(1 - smooth(0.24));
var dropTime = Math.sqrt(2 * (1 - liftedHeight) * blow * 1e-3 / g);

// spike/grand/src/audio/sequence.mjs
var clamp = (n2, a, b) => Math.max(a, Math.min(b, n2));
var KEY = 0;
var HIT = 1;
var UP = 2;
var PEDAL = 3;
function playerGain(volume) {
  const x = clamp(volume / 100, 0, 1);
  return x * (0.25 + 0.53 * x ** 5);
}
var settings = { hall: 2, concert: false, voice: 0, mix: 0.38, mechanical: 0, gain: playerGain(76) };
var concertPreset = { ...settings, mix: 1, sustain: 0.1 };
var reflectionLevel = (mix2) => Math.max(0, mix2 - settings.mix) * 0.45;

// spike/grand/src/audio/lune.mjs
function velocity(speed, blows) {
  let lo = 1, hi = 127;
  while (lo < hi) {
    const i = lo + hi >> 1;
    if (speed > (blows[i] + blows[i + 1]) / 2) lo = i + 1;
    else hi = i;
  }
  return lo;
}
var Lune = class {
  constructor({ code, parameters, blows }, rate) {
    const w = this.w = new WebAssembly.Instance(code, { env: Math }).exports;
    if (parameters.byteLength !== w.parameterBytes()) throw Error("Invalid Lune Physical parameters");
    new Uint8Array(w.memory.buffer, w.params(), parameters.byteLength).set(new Uint8Array(parameters));
    w.init(rate);
    this.memory = new Float32Array(w.memory.buffer);
    const begin = w.params(), end = begin + (w.immutableBytes?.() ?? w.parameterBytes());
    this.prefix = new Uint8Array(w.memory.buffer, 0, begin);
    this.suffix = new Uint8Array(w.memory.buffer, end);
    this.stateBytes = this.prefix.length + this.suffix.length;
    this.blows = blows;
    this.gain = this.target = 1;
    this.slew = 1 - Math.exp(-1 / (rate * 8e-3));
    this.silence = 0;
    this.guard = true;
  }
  snapshot() {
    const state = new Uint8Array(this.stateBytes);
    state.set(this.prefix);
    state.set(this.suffix, this.prefix.length);
    return state.buffer;
  }
  restore(buffer) {
    this.prefix.set(new Uint8Array(buffer, 0, this.prefix.length));
    this.suffix.set(new Uint8Array(buffer, this.prefix.length));
  }
  apply({ mix: mix2, hall = settings.hall, gain, voice = settings.voice, concert = false }, live) {
    this.w.controls(voice, Math.min(1, mix2 / settings.mix) * [0.52, 0.76, 1][hall], reflectionLevel(mix2), +concert);
    this.w.space(+(mix2 > 0));
    this.target = gain / settings.gain;
    if (!live) this.gain = this.target;
  }
  event(type, key, value, controller = false) {
    if (type === HIT) {
      value = velocity(value, this.blows);
      if (controller) type = 4;
    }
    this.w.event(type, key, value);
  }
  // The mechanism supplies only the optional action noise. The fitted
  // string, bridge and room states provide the entire musical signal.
  render(L, R, size, action) {
    const ptr = this.w.render(size) >>> 2, x = this.memory;
    let gain = this.gain;
    for (let i = 0; i < size; i++) {
      gain += (this.target - gain) * this.slew;
      let l = gain * x[ptr + 2 * i], r = gain * x[ptr + 2 * i + 1];
      if (action) {
        l += L[i];
        r += R[i];
      }
      const peak = Math.max(Math.abs(l), Math.abs(r));
      if (this.guard && peak > 0.9) {
        const over = peak - 0.9, g2 = (0.9 + over / Math.hypot(1, over / 0.085)) / peak;
        l *= g2;
        r *= g2;
      }
      this.silence = peak < 1e-6 ? this.silence + 1 : 0;
      L[i] = l;
      R[i] = r;
    }
    this.gain = Math.abs(gain - this.target) < 1e-8 ? this.target : gain;
  }
};

// spike/grand/src/audio/image.mjs
function mechanismFromImage(module, image, rate) {
  const d = new WebAssembly.Instance(module, { env: Math }).exports;
  const target = new Uint32Array(d.memory.buffer);
  if (image.rate !== rate || image.size !== target.length) throw Error("Incompatible mechanism calibration");
  const { data, spans } = image;
  for (let i = 0, offset2 = 0; i < spans.length; i += 2) {
    const count = spans[i + 1] - spans[i];
    target.set(data.subarray(offset2, offset2 + count), spans[i]);
    offset2 += count;
  }
  return outputs(d);
}
function outputs(d) {
  const L = new Float32Array(d.memory.buffer, d.output(0), 1024), R = new Float32Array(d.memory.buffer, d.output(1), 1024);
  return { d, L, R };
}

// spike/grand/src/audio/transport.mjs
var Transport = class {
  constructor(synth, rate, lune, part) {
    this.rate = rate;
    this.lune = lune ? new Lune(lune, rate) : null;
    this.actionOnly = part === "mechanism";
    this.synth = synth;
    this.watching = false;
    this.keys = new Uint8Array(128);
    this.row = [0, 0, 0, 0];
    this.scorePedals = new Float32Array(128);
    this.pedals = new Float32Array(128);
    this.fade = Math.min(512, Math.round(rate * 7e-3));
    this.tailL = new Float32Array(this.fade);
    this.tailR = new Float32Array(this.fade);
    this.apply(settings);
    this.clear();
  }
  apply({ mix: mix2, mechanical, gain, hall = settings.hall, concert = settings.concert, voice = settings.voice }, live = false) {
    const { d } = this.synth;
    const wasActive = this.active;
    this.mechanical = mechanical;
    this.lune?.apply({ mix: mix2, hall, gain, voice, concert }, live);
    if (!d) {
      if (this.active) throw Error("Missing mechanism for active job");
      return;
    }
    this.configure({ mix: mix2, mechanical, gain, hall, voice, concert }, live);
    if (!wasActive && this.active && this.clock) this.wakeMechanics();
  }
  configure({ mix: mix2, mechanical, gain, hall = settings.hall, concert = settings.concert, voice = settings.voice }, live = false, d = this.synth.d) {
    const sound = this.lune || this.actionOnly ? 0 : 1;
    if (!sound) mix2 = 0;
    d.layers(sound, sound, 1, sound, sound);
    d.spaceType(+hall);
    d.shiftStop(+concert);
    d.voicing(voice);
    if (live) d.liveControls(mix2, mechanical, gain);
    else d.controls(mix2, mechanical, gain);
  }
  // The full mechanical study is needed for the live soundboard and
  // optional action noise. Avoid a second audio-rate solve at other times.
  get active() {
    return !this.lune || this.watching || this.mechanical > 0;
  }
  watch(enabled) {
    if (enabled && !this.synth.d) throw Error("Missing mechanism for plate motion");
    const wasActive = this.active;
    this.watching = !!enabled;
    if (!wasActive && this.active && this.clock) this.wakeMechanics();
  }
  wakeMechanics(d = this.synth.d) {
    d.reset();
    for (const cc of [64, 67]) d.pedal(cc, Math.max(this.pedals[cc], this.scorePedals[cc]));
    d.settleTray();
    for (let m = 21; m <= 108; m++) {
      if (this.keys[m]) d.down(m - 21);
      const v = this.mechanical ? 0 : this.lune.w.motion(m);
      if (v) {
        d.hit(m - 21, this.lune.blows[v]);
        if (!this.keys[m]) d.up(m - 21);
      }
    }
    d.pedal(66, Math.max(this.pedals[66], this.scorePedals[66]));
  }
  block(size) {
    const { d, L, R } = this.synth;
    if (this.active) d.render(size);
    this.lune?.render(L, R, size, this.mechanical);
  }
  quiet() {
    return (!this.lune || !this.lune.w.ringing() && this.lune.silence > this.rate * 0.16) && (!this.active || this.synth.d.quiet());
  }
  clear(transition = false, remaining = this.fade) {
    const { d, L, R } = this.synth;
    this.cross = this.fade;
    this.fadeIn = 0;
    if (transition && this.clock && remaining) {
      this.cross = this.fade - remaining;
      for (let i = this.cross; i < this.fade; ) {
        const size = Math.min(this.fade - i, 128);
        this.block(size);
        for (let j = 0; j < size; j++, i++) {
          const a = i / this.fade, w = 1 - a * a * (3 - 2 * a);
          this.tailL[i] = L[j] * w;
          this.tailR[i] = R[j] * w;
        }
      }
    }
    d?.reset();
    if (this.lune) {
      this.lune.w.reset();
      this.lune.silence = 0;
    }
    this.origin = this.clock = this.index = 0;
    this.scorePedals.fill(0);
    this.keys.fill(0);
    this.schedule = [];
    this.live = [];
    if (!transition) this.pedals.fill(0);
    else {
      for (const k of [64, 66, 67]) this.pedal(k, this.pedals[k]);
      d?.settleTray();
    }
  }
  pedal(cc, value) {
    this.synth.d?.pedal(cc, value);
    this.lune?.event(PEDAL, cc, value);
  }
  scoreEvent() {
    const { schedule, index } = this;
    if (!schedule.table) return schedule[index];
    if (index >= schedule.length) return;
    const table = schedule.table, i = index * 4, row = this.row;
    row[0] = table[i];
    row[1] = table[i + 1];
    row[2] = table[i + 2];
    row[3] = table[i + 3];
    return row;
  }
  scheduleFrom(events, at = 0, state = null, manual) {
    if (manual) for (const cc of [64, 66, 67]) this.pedals[cc] = +manual[cc] || 0;
    this.clear(true);
    this.origin = this.clock = Math.round(at * this.rate);
    this.schedule = events;
    this.prepared = !!(state && state.rate === this.rate && (state.active === false ? this.lune : state.active === true && this.synth.d && state.memory?.byteLength === this.synth.d.memory.buffer.byteLength) && (!this.lune || state.luneMemory?.byteLength === this.lune.stateBytes));
    if (this.prepared) {
      if (state.active) {
        const { d: d2 } = this.synth;
        if (d2.restore) d2.restore(state.memory);
        else new Uint8Array(d2.memory.buffer).set(new Uint8Array(state.memory));
      }
      this.lune?.restore(state.luneMemory);
      this.clock = state.clock;
      this.origin = state.origin;
      this.index = state.index;
      this.keys.set(state.keys);
      this.scorePedals.set(state.scorePedals);
      this.pedals.set(state.pedals);
      if (this.lune && this.active && !state.active) this.wakeMechanics();
      if (manual) for (const cc of [64, 66, 67]) this.accept([0, PEDAL, cc, +manual[cc] || 0], true);
      this.fadeIn = this.fade;
      return;
    }
    const held = /* @__PURE__ */ new Map(), tails = /* @__PURE__ */ new Map(), latched = /* @__PURE__ */ new Map();
    while (this.index < events.length) {
      const [t, type, n2, v] = this.scoreEvent();
      if (t >= at) break;
      this.index++;
      if (type === PEDAL) {
        this.scorePedals[n2] = v;
        if (n2 === 64 && !v) tails.clear();
        if (n2 === 66) {
          latched.clear();
          if (v) for (const [key, note] of held) latched.set(key, note);
        }
      }
      if (type === HIT) {
        held.set(n2, [t, v]);
        tails.delete(n2);
      }
      if (type === UP) {
        if (this.scorePedals[64] && held.has(n2)) tails.set(n2, held.get(n2));
        held.delete(n2);
      }
    }
    const d = this.synth.d;
    for (const k of [64, 67]) this.pedal(k, Math.max(this.pedals[k], this.scorePedals[k]));
    d?.settleTray();
    if (this.scorePedals[66]) {
      for (const [m, [t, v]] of latched) {
        this.lune?.event(HIT, m, v * Math.max(0.16, 0.62 * Math.exp(-(at - t) * 0.44)));
        d?.hit(m - 21, v * Math.max(0.16, 0.62 * Math.exp(-(at - t) * 0.44)));
        tails.delete(m);
      }
      this.pedal(66, 1);
      for (const m of latched.keys()) if (!held.has(m)) {
        d?.up(m - 21);
        this.lune?.event(UP, m, 0);
      }
    }
    for (const [n2, [t, v]] of tails) if (at - t < 2.4) {
      this.lune?.event(HIT, n2, v * 0.34 * Math.exp(-(at - t) * 0.92));
      this.lune?.event(UP, n2, 0);
      d?.hit(n2 - 21, v * 0.34 * Math.exp(-(at - t) * 0.92));
      d?.up(n2 - 21);
    }
    for (const [n2, [t, v]] of held) {
      this.keys[n2] = 1;
      if (!latched.has(n2)) {
        const speed = v * Math.max(0.23, 0.76 * Math.exp(-(at - t) * 0.38));
        d?.hit(n2 - 21, speed);
        this.lune?.event(HIT, n2, speed);
      }
    }
  }
  send(events, source = "keys") {
    const owner = source === "midi" ? 4 : source === "original" ? 8 : 2;
    const t = this.clock / this.rate;
    for (const [offset2, type, n2, v, bottom, caught, checkSpeed] of events) {
      if (type === KEY) this.live = this.live.filter((e) => e[7] !== owner || e[2] !== n2 || e[1] === PEDAL);
      this.live.push([offset2 + t, type, n2, v, bottom, caught, checkSpeed, owner]);
    }
    this.live.sort((a, b) => a[0] - b[0]);
  }
  accept([, type, n2, v, bottom, caught, checkSpeed, owner = 2], live) {
    const { d } = this.synth;
    if (type === PEDAL) {
      if (live) this.pedals[n2] = v;
      else this.scorePedals[n2] = v;
      this.pedal(n2, Math.max(this.scorePedals[n2], this.pedals[n2]));
      return;
    }
    const bit = live ? owner : 1;
    if (type === KEY || type === HIT) {
      this.keys[n2] |= bit;
      this.lune?.event(type, n2, v, bit === 4);
      if (!this.active) return;
      if (type === KEY) d.down(n2 - 21);
      else {
        d.hit(n2 - 21, v);
        if (Number.isFinite(bottom)) d.keybed(n2 - 21, bottom);
        if (Number.isFinite(caught)) d.backcheck(n2 - 21, caught, checkSpeed || 0);
      }
    } else if (type === UP) {
      this.keys[n2] &= ~bit;
      if (!this.keys[n2]) {
        if (this.active) d.up(n2 - 21);
        this.lune?.event(UP, n2, 0);
      }
    }
  }
  energy(array) {
    for (let i = 0; i < 40; i++) array[i] = this.synth.d.boardEnergy(i);
    return array;
  }
  render(left, right, offset2 = 0, n2 = left.length) {
    const { L, R } = this.synth;
    const last = offset2 + n2;
    while (offset2 < last) {
      const s = this.scoreEvent(), q = this.live[0];
      const live = q && (!s || q[0] < s[0]), next = live ? q : s;
      const untilBoundary = 128 - (this.clock - this.origin & 127);
      const size = Math.min(untilBoundary, last - offset2, next ? Math.round(next[0] * this.rate) - this.clock : 128);
      if (size <= 0) {
        this.accept(next, live);
        if (live) this.live.shift();
        else this.index++;
        continue;
      }
      this.block(size);
      if (!this.fadeIn && this.cross >= this.fade) {
        for (let i = 0; i < size; i++) {
          left[offset2 + i] = L[i];
          right[offset2 + i] = R[i];
        }
      } else for (let i = 0; i < size; i++) {
        let weight = 1;
        if (this.fadeIn) {
          const t = 1 - this.fadeIn-- / this.fade;
          weight = t * t * (3 - 2 * t);
        }
        if (this.cross < this.fade) {
          left[offset2 + i] = weight * L[i] + this.tailL[this.cross];
          right[offset2 + i] = weight * R[i] + this.tailR[this.cross++];
        } else {
          left[offset2 + i] = weight * L[i];
          right[offset2 + i] = weight * R[i];
        }
      }
      this.clock += size;
      offset2 += size;
    }
  }
};
function preparedEngine({ module, image, lune, part }, rate) {
  const synth = part === "piano" ? { d: null, L: new Float32Array(128), R: new Float32Array(128) } : mechanismFromImage(module, image, rate);
  return new Transport(synth, rate, lune, part);
}

// spike/grand/src/audio/plate-capture.mjs
var packetRows = 48;
var PlateCapture = class {
  constructor(dsp, rate, send, slots = 5) {
    this.d = dsp;
    this.rate = rate;
    this.send = send;
    this.length = dsp.plateLength();
    this.modes = dsp.plateModes();
    this.step = dsp.plateStep();
    this.pool = [];
    this.slots = slots;
    this.id = 0;
  }
  set(id) {
    this.id = id;
    this.cursor = 0;
    this.lastClock = 0;
    this.lastEnd = -Infinity;
    const start = this.d.plateWatch(+!!id);
    if (!id) return;
    if (!this.ring) {
      this.ring = new Float32Array(this.d.memory.buffer, start, this.length * this.modes);
      for (let i = 0; i < this.slots; i++) this.pool.push(new Float32Array(this.ring.length));
    }
  }
  recycle(buf) {
    if (buf.length === this.ring?.length && this.pool.length < this.slots) this.pool.push(buf);
  }
  read(end, flush = false) {
    if (!this.id) return;
    const clock = this.d.plateFrames() >>> 0;
    if (end === this.lastEnd && clock > this.lastClock) end += (clock - this.lastClock) / this.rate;
    this.lastClock = clock;
    this.lastEnd = end;
    const rows = Math.floor(clock / this.step);
    if (rows < this.cursor) this.cursor = 0;
    if (!this.pool.length || rows === this.cursor || !flush && rows - this.cursor < packetRows) return;
    const count = Math.min(this.length, rows - this.cursor);
    const off = (rows - count) % this.length * this.modes;
    const samples = this.pool.pop(), size = count * this.modes;
    const n2 = Math.min(size, this.ring.length - off);
    samples.set(this.ring.subarray(off, off + n2));
    if (n2 < size) samples.set(this.ring.subarray(0, size - n2), n2);
    this.cursor = rows;
    this.send({
      type: "plate",
      id: this.id,
      modes: this.modes,
      dt: this.step / this.rate,
      time: end - clock % this.step / this.rate,
      first: rows - count,
      count,
      samples
    });
  }
};

// spike/grand/src/audio/display-link.mjs
var calls = [
  "layers",
  "spaceType",
  "shiftStop",
  "voicing",
  "liveControls",
  "controls",
  "reset",
  "pedal",
  "settleTray",
  "down",
  "up",
  "hit",
  "keybed",
  "backcheck"
];
function displayLink(port, native, rate, send) {
  let pending = 0, silent = false, failed = false, clock = 0, read = 0, plate = 0, frames = 0;
  const stride = native.plateStep();
  const commands = [];
  const link = {
    // Prepared images are transferred as a whole, with the original
    // mechanism's size check but no second copy on the audio thread.
    memory: native.memory,
    quiet: () => silent && (!link.audible || native.quiet()),
    render(size) {
      commands.push(size);
      clock += size;
      frames += size;
      if (link.audible) native.render(size);
    },
    restore(memory) {
      flush();
      port.postMessage({ memory }, [memory]);
    },
    set(id) {
      flush();
      clock = read = 0;
      plate = id;
      port.postMessage({ id });
    },
    close() {
      port.close();
    },
    recycle(samples) {
      port.postMessage({ samples }, [samples.buffer]);
    },
    tick(end, inspect, final2) {
      const overdue = pending > rate * 0.18 || failed;
      const rows = Math.floor(clock / stride);
      const capture = plate && rows - read >= packetRows;
      if (!overdue && (inspect || final2 || capture)) {
        flush(end, inspect, final2);
        if (capture || final2) read = rows;
      }
      return !overdue;
    }
  };
  for (const [i, key] of calls.entries()) {
    link[key] = (...args) => {
      commands.push(-i - 1, ...args);
      if (link.audible) native[key](...args);
    };
  }
  function flush(end, inspect, final2) {
    if (!commands.length && end === void 0) return;
    pending += frames;
    port.postMessage({ commands, frames, end, inspect, final: final2 });
    frames = 0;
    commands.length = 0;
  }
  port.onmessage = ({ data }) => {
    if (data.type === "ack") {
      pending -= data.frames;
      silent = data.silent;
    } else send(data);
  };
  port.onmessageerror = () => {
    failed = true;
  };
  return link;
}

// spike/grand/src/audio/worklet.mjs
var ConcertGrand = class extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.engine = preparedEngine(processorOptions, sampleRate);
    this.running = false;
    this.pauseLeft = void 0;
    this.native = this.engine.synth.d;
    this.settings = settings;
    this.id = 0;
    this.inspect = false;
    this.count = 0;
    this.energy = new Float32Array(40);
    this.plate = new PlateCapture(this.engine.synth.d, sampleRate, (msg) => this.port.postMessage(msg, [msg.samples.buffer]));
    this.port.onmessage = ({ data }) => {
      const e = this.engine;
      if (data.type === "standby") this.standby = data.id;
      if (data.type === "dispose") {
        this.disposed = true;
        return;
      }
      if (data.type === "display") {
        this.link?.close();
        const link = data.port && displayLink(data.port, this.native, sampleRate, (message) => {
          if (this.engine.synth.d !== link) {
            if (message.type === "plate") link.recycle(message.samples);
            return;
          }
          if (message.type === "plate") {
            message.remote = true;
            this.port.postMessage(message, [message.samples.buffer]);
          } else if (this.inspect && this.pauseLeft === void 0) this.port.postMessage(message);
        });
        this.link = link;
        this.route();
        return;
      }
      if (data.type === "settings") this.route(false, data.value);
      if (data.type === "inspect") {
        this.inspect = data.value;
        this.count = 0;
      }
      if (data.type === "watchPlate" || data.type === "inspect") {
        if (data.type === "watchPlate") this.id = data.plate;
        this.route(true);
      }
      if (data.type === "recycle") {
        if (data.remote) this.link?.recycle(data.samples);
        else this.plate.recycle(data.samples);
      }
      if (data.type === "play") {
        if (data.resume) {
          e.fadeIn = e.fade - this.pauseLeft;
          this.pauseLeft = void 0;
        } else e.scheduleFrom(data.events, data.start, data.state, data.held);
        this.id = data.plate;
        this.tap().set(this.id);
        if (!data.resume && e.prepared) e.apply(data.value);
        this.when = data.when || 0;
        this.running = true;
        this.port.postMessage({
          type: "anchor",
          id: data.id,
          prepared: !!data.resume || e.prepared,
          resumed: !!data.resume,
          context: Math.max(currentTime, this.when),
          pos: e.clock / sampleRate
        });
      }
      if (data.type === "stop") {
        if (data.retain) {
          this.pauseLeft = this.running ? e.fade : 0;
          this.tap().set(0);
        } else {
          e.clear(true, this.pauseLeft);
          this.pauseLeft = void 0;
          this.running = false;
          this.when = 0;
          this.id = data.plate;
          this.route(true);
        }
        if (this.inspect) this.port.postMessage({ type: "board", energy: this.energy.fill(0) });
      }
      if (data.type === "live") {
        e.send(data.events, data.source);
        this.running = true;
      }
    };
    this.port.postMessage({ type: "ready" });
  }
  tap() {
    return this.engine.synth.d === this.link ? this.link : this.plate;
  }
  route(refresh = false, settings2) {
    const e = this.engine, on = this.inspect || this.id;
    const inProgress = e.active && this.running;
    const available = inProgress ? e.synth.d === this.link : !(settings2 || this.settings).mechanical;
    const d = on && available && this.link || this.native;
    if (e.synth.d !== d) {
      e.watch(false);
      this.plate.set(0);
      const alreadyAudible = e.synth.d.audible;
      e.synth.d = d;
      if (this.link) this.link.audible = false;
      if (!alreadyAudible) {
        e.configure(this.settings);
        if (!e.clock) e.wakeMechanics();
      }
      refresh = true;
    }
    if (settings2) {
      const begin = d === this.link && settings2.mechanical && !d.audible;
      if (begin) {
        e.configure(this.settings, false, this.native);
        d.audible = true;
      }
      e.apply(settings2, true);
      if (begin) e.wakeMechanics(this.native);
      if (d === this.link && !settings2.mechanical) d.audible = false;
      this.settings = settings2;
    }
    if (refresh) this.tap().set(this.id);
    e.watch(on);
  }
  process(_inputs, outputs2) {
    if (this.disposed) return false;
    const e = this.engine;
    if (this.running || e.cross < e.fade) {
      const [left, right] = outputs2[0];
      const skip = Math.max(0, Math.round(((this.when || 0) - currentTime) * sampleRate));
      if (skip >= left.length) return true;
      this.when = 0;
      e.render(left, right, skip, left.length - skip);
      if (this.pauseLeft !== void 0) {
        for (let i = 0; i < left.length; i++) {
          const t = this.pauseLeft / e.fade, w = t * t * (3 - 2 * t);
          left[i] *= w;
          right[i] *= w;
          if (this.pauseLeft) this.pauseLeft--;
        }
        if (!this.pauseLeft) this.running = false;
      }
      this.count -= left.length;
      const board = this.inspect && this.pauseLeft === void 0 && this.count <= 0;
      if (board) {
        if (e.synth.d === this.native) this.port.postMessage({ type: "board", energy: e.energy(this.energy) });
        this.count = Math.round(sampleRate / 36);
      }
      if (e.index >= e.schedule.length && !e.live.length && e.cross >= e.fade && e.quiet()) this.running = false;
      const end = currentTime + left.length / sampleRate;
      if (this.plate.id) this.plate.read(end, !this.running);
      if (e.synth.d === this.link && !this.link.tick(end, board, !this.running)) {
        this.link.close();
        this.link = null;
        this.route();
        this.port.postMessage({ type: "fallback" });
      }
    }
    if (this.standby && !this.running && e.cross >= e.fade) {
      this.port.postMessage({ type: "idle", id: this.standby });
      this.standby = 0;
    }
    return true;
  }
};
registerProcessor("concert-grand", ConcertGrand);
