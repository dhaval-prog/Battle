// Game sounds, synthesized in code (no sound files to download): gunshot,
// explosion, brass casings and bullet hits. Everything goes through an
// outdoor reverb and a distant echo so it sounds like an open field.
// Sounds further away are quieter, more echoey and arrive a little later
// (speed of sound). Indoors (setIndoor) the open-air reverb and echo give way to a short,
// hard room, and sounds from outside come through muffled (and inside ones, heard from out).
const SOUND_SPEED = 343;

let ctx = null;
let master = null, reverbIn = null, echoIn = null, outdoorWet = null, roomWet = null;
const buffers = {};
let indoor = 0; // how far the listener is inside a building, 0..1
let coverAt = null; // (pos) => 0..1, how far a sound's source is inside

// The listener's indoor amount (0 out in the open, 1 under a roof), every frame.
export function setIndoor(v) {
  indoor = v;
  if (!ctx) return;
  const t = ctx.currentTime;
  outdoorWet.gain.setTargetAtTime(1 - 0.85 * v, t, 0.1);
  roomWet.gain.setTargetAtTime(0.75 * v, t, 0.1);
}
// How the game tells whether a sound's source is indoors.
export function setCoverFn(fn) { coverAt = fn; }

// Browsers only allow sound after a tap/click: call this from an input handler.
export function unlockAudio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ctx = new Ctx();
    buildGraph();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

function buildGraph() {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 4;
  comp.attack.value = 0.002;
  comp.release.value = 0.2;
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(comp).connect(ctx.destination);

  // Open-air reverb: a short, airy tail.
  const conv = ctx.createConvolver();
  conv.buffer = impulse(1.8, 2.6);
  reverbIn = ctx.createGain();
  const rv = ctx.createGain();
  rv.gain.value = 0.5;
  outdoorWet = ctx.createGain();
  reverbIn.connect(conv).connect(rv).connect(outdoorWet).connect(master);
  // A concrete room: short, dense and bright, with strong early reflections.
  const room = ctx.createConvolver();
  room.buffer = roomImpulse(0.75);
  roomWet = ctx.createGain();
  roomWet.gain.value = 0;
  reverbIn.connect(room).connect(roomWet).connect(master);

  // Echo off distant terrain: delayed, muffled, repeating once or twice.
  echoIn = ctx.createGain();
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.46;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 1100;
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const out = ctx.createGain();
  out.gain.value = 0.38;
  echoIn.connect(delay).connect(lp).connect(out).connect(outdoorWet);
  lp.connect(fb).connect(delay);

  buffers.gun = [0, 1, 2, 3].map((i) => make(0.6, (d, sr) => gunshot(d, sr, i)));
  buffers.boom = make(4, explosion);
  buffers.tink = [0, 1, 2].map((i) => make(0.3, (d, sr) => tink(d, sr, i)));
  buffers.hit = [0, 1, 2].map(() => make(0.15, impact));
  buffers.click = make(0.12, aimClick);
  buffers.mark = make(0.09, hitTick);
  buffers.rackBack = make(0.16, (d, sr) => rack(d, sr, 0));
  buffers.rackFwd = make(0.14, (d, sr) => rack(d, sr, 1));
  buffers.shellIn = make(0.1, shellIn);
  buffers.shotgun = [0, 1, 2].map((i) => make(2.2, (d, sr) => shotgunBlast(d, sr, i)));
  buffers.shellTap = [0, 1, 2].map((i) => make(0.12, (d, sr) => shellTap(d, sr, i)));
  for (const kind of Object.keys(STEPS)) buffers['step_' + kind] = [0, 1, 2, 3].map((i) => make(STEPS[kind].len, (d, sr) => STEPS[kind].fn(d, sr, i)));
  buffers.creak = [0, 1, 2].map((i) => make(0.8, (d, sr) => creak(d, sr, i)));
  buffers.doorShut = [0, 1].map((i) => make(0.3, (d, sr) => doorShut(d, sr, i)));
  buffers.land = [0, 1].map((i) => make(0.25, (d, sr) => landThud(d, sr, i)));
}

// ---- playback ------------------------------------------------------------------------------
// opts: volume, rate, pos (world) + camera for pan/distance, wet (reverb), echo
export function play(name, { volume = 1, rate = 1, pos = null, camera = null, wet = 0.35, echo = 0.3 } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  let buf = buffers[name];
  if (Array.isArray(buf)) buf = buf[Math.floor(Math.random() * buf.length)];
  if (!buf) return;
  let dist = 0, pan = 0;
  if (pos && camera) {
    const dx = pos.x - camera.position.x, dy = pos.y - camera.position.y, dz = pos.z - camera.position.z;
    dist = Math.hypot(dx, dy, dz);
    const e = camera.matrixWorld.elements; // camera right = column 0
    pan = dist > 0.5 ? Math.max(-1, Math.min(1, (dx * e[0] + dy * e[1] + dz * e[2]) / dist)) * 0.75 : 0;
  }
  const att = 1 / (1 + dist * 0.06); // further = quieter
  // Through a wall (one of us inside, the other out): quieter and dull.
  const through = pos && coverAt ? Math.abs(coverAt(pos) - indoor) : 0;
  const t0 = ctx.currentTime + dist / SOUND_SPEED;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = volume * att * (1 - 0.45 * through);
  // Far sounds lose their high end.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = Math.min(18000 / (1 + dist * 0.05), 18000 * Math.pow(650 / 18000, through));
  let node = src.connect(lp).connect(g);
  if (ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    node = node.connect(p);
  }
  node.connect(master);
  const send = ctx.createGain();
  send.gain.value = Math.min(1, wet + dist * 0.01);
  node.connect(send).connect(reverbIn);
  const es = ctx.createGain();
  es.gain.value = echo * Math.min(1.5, 0.6 + dist * 0.02);
  node.connect(es).connect(echoIn);
  src.start(t0);
}

// ---- synthesis -------------------------------------------------------------------------------
function make(seconds, fill) {
  const sr = ctx.sampleRate;
  const buf = ctx.createBuffer(1, Math.ceil(seconds * sr), sr);
  const d = buf.getChannelData(0);
  fill(d, sr);
  let peak = 0;
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  const k = peak > 0 ? 0.95 / peak : 1;
  for (let i = 0; i < d.length; i++) d[i] *= k;
  return buf;
}

// A room: a few discrete early reflections off near walls, then a quick dense tail.
function roomImpulse(seconds) {
  const sr = ctx.sampleRate, len = Math.ceil(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let k = 0; k < 9; k++) {
      const at = Math.floor((0.004 + Math.random() * 0.035) * sr);
      d[at] += (Math.random() < 0.5 ? -1 : 1) * (0.9 - k * 0.07);
    }
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      lp += (Math.random() * 2 - 1 - lp) * 0.7;
      d[i] += lp * Math.pow(1 - t, 3.2) * 0.6 * Math.min(1, i / (sr * 0.01));
    }
  }
  return buf;
}

function impulse(seconds, decay) {
  const sr = ctx.sampleRate;
  const len = Math.ceil(seconds * sr);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const n = Math.random() * 2 - 1;
      lp += (n - lp) * (0.5 - 0.4 * t); // gets darker as it decays
      d[i] = lp * Math.pow(1 - t, decay) * (i < sr * 0.008 ? i / (sr * 0.008) : 1);
    }
  }
  return buf;
}

const noise = () => Math.random() * 2 - 1;
const softClip = (x, k) => Math.tanh(x * k) / Math.tanh(k);

// Rifle shot: supersonic crack + muzzle blast + low body + action click.
function gunshot(d, sr, variant) {
  let lp = 0, hp = 0, prev = 0, rum = 0;
  const f0 = 130 + variant * 9;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = noise();
    // crack (very short, bright)
    hp = 0.6 * (hp + n - prev);
    prev = n;
    const crack = hp * Math.exp(-t / 0.0011) * 1.1;
    // blast: noise through a closing low-pass
    const cut = 900 + 7000 * Math.exp(-t / 0.018);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr);
    const blast = lp * (t < 0.0006 ? t / 0.0006 : 1) * Math.exp(-t / 0.045) * 1.6;
    // body thump
    const ph = 2 * Math.PI * (f0 * t - 55 * 0.05 * (1 - Math.exp(-t / 0.05)));
    const body = Math.sin(ph) * Math.exp(-t / 0.06) * 0.7;
    // rumble tail
    rum += (n - rum) * 0.02;
    const tail = rum * Math.exp(-t / 0.16) * 0.9;
    // bolt carrier click ~30 ms
    const tc = t - 0.028 - variant * 0.002;
    const click = tc > 0 ? (noise() * 0.4 + Math.sin(2 * Math.PI * 3900 * tc) * 0.6) * Math.exp(-tc / 0.004) * 0.12 : 0;
    d[i] = softClip(crack + blast + body + tail + click, 1.8);
  }
}

// 12 gauge: three layers. A wide low boom (the blast pushing a lot of air), a short sharp crack on
// top, and a long rolling echo coming back off the land for a second and more.
function shotgunBlast(d, sr, variant) {
  let lp = 0, lp2 = 0, hp = 0, prev = 0, rum = 0, sub = 0;
  const f0 = 68 + variant * 6;
  const echoes = [[0.18, 0.5], [0.34, 0.33], [0.55, 0.22], [0.8, 0.13]].map(([t, a]) => [t + variant * 0.02, a]);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = noise();
    // crack
    hp = 0.55 * (hp + n - prev);
    prev = n;
    const crack = hp * Math.exp(-t / 0.0016) * 1.25;
    // boom: noise through a slowly closing low-pass, and a falling low tone
    const cut = 380 + 5200 * Math.exp(-t / 0.03);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr);
    lp2 += (lp - lp2) * Math.min(1, (2 * Math.PI * cut) / sr);
    const boom = lp2 * (t < 0.001 ? t / 0.001 : 1) * Math.exp(-t / 0.11) * 2.6;
    sub = Math.sin(2 * Math.PI * (f0 * t - 30 * 0.08 * (1 - Math.exp(-t / 0.08)))) * Math.exp(-t / 0.13) * 0.95;
    // echo: a dull rumble with a few slaps off far ground and trees
    rum += (n - rum) * 0.012;
    let tail = rum * Math.exp(-t / 0.7) * 1.4 * Math.min(1, t / 0.08);
    for (const [et, a] of echoes) {
      const dt = t - et;
      if (dt > 0) tail += rum * Math.exp(-dt / 0.12) * a * 3;
    }
    d[i] = softClip(crack + boom + sub + tail, 1.6);
  }
}

// A spent plastic shotgun shell landing: a hollow, dull tap with a short low ring (no brass tink).
function shellTap(d, sr, variant) {
  const f = 820 + variant * 140;
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.3;
    d[i] = lp * Math.exp(-t / 0.006) * 1.2 + Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.018) * 0.55 + Math.sin(2 * Math.PI * f * 2.7 * t) * Math.exp(-t / 0.007) * 0.25;
  }
}

// Grenade: sharp crack, big low boom, sub thump, rumble, falling dirt.
function explosion(d, sr) {
  let lp = 0, lp2 = 0, rum = 0, hp = 0, prev = 0;
  const grains = [];
  for (let k = 0; k < 40; k++) grains.push([0.25 + Math.pow(Math.random(), 1.6) * 2.2, Math.random()]);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = noise();
    hp = 0.7 * (hp + n - prev);
    prev = n;
    const crack = hp * Math.exp(-t / 0.004) * 1.2;
    const cut = 110 + 2600 * Math.exp(-t / 0.25);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr);
    lp2 += (lp - lp2) * Math.min(1, (2 * Math.PI * cut) / sr);
    const boom = lp2 * (t < 0.003 ? t / 0.003 : 1) * Math.exp(-t / 0.5) * 3.2;
    const sub = Math.sin(2 * Math.PI * (52 * t - 26 * 0.3 * (1 - Math.exp(-t / 0.3)))) * Math.exp(-t / 0.4) * 0.9;
    rum += (n - rum) * 0.006;
    const rumble = rum * Math.exp(-t / 1.3) * 3.5;
    let dirt = 0;
    for (const [gt, amp] of grains) {
      const dt = t - gt;
      if (dt > 0 && dt < 0.03) dirt += noise() * Math.exp(-dt / 0.006) * 0.06 * amp * Math.exp(-gt);
    }
    d[i] = softClip(crack + boom + sub + rumble + dirt, 1.4);
  }
}

// Brass casing hitting the ground.
function tink(d, sr, variant) {
  const fs = [4100 + variant * 230, 6800 + variant * 310, 9300 + variant * 170];
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let s = 0;
    fs.forEach((f, k) => { s += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (0.06 - k * 0.015)) * (1 - k * 0.25); });
    s += noise() * Math.exp(-t / 0.002) * 0.5;
    d[i] = s;
  }
}

// Bullet hitting dirt: a short dull thud.
function impact(d, sr) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.08;
    d[i] = lp * Math.exp(-t / 0.025) + noise() * Math.exp(-t / 0.002) * 0.3;
  }
}

// Raising the rifle to the eye: two small, dry mechanical clicks.
function aimClick(d, sr) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.35;
    const c1 = Math.exp(-t / 0.004), c2 = t > 0.045 ? Math.exp(-(t - 0.045) / 0.003) * 0.6 : 0;
    d[i] = lp * (c1 + c2) + Math.sin(2 * Math.PI * 1800 * t) * c1 * 0.3;
  }
}

// Hit marker: a short, bright tick.
function hitTick(d, sr) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    d[i] = (Math.sin(2 * Math.PI * 2600 * t) + 0.5 * Math.sin(2 * Math.PI * 5200 * t)) * Math.exp(-t / 0.018) + noise() * Math.exp(-t / 0.0015) * 0.4;
  }
}

// The shotgun's action: a short metal slide, then a hard stop (back: a lower, longer slide;
// forward: quicker, with a sharper lock-up).
function rack(d, sr, fwd) {
  const slide = fwd ? 0.035 : 0.06, f = fwd ? 2900 : 2100;
  let lp = 0, hp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.25;
    hp = noise() - lp;
    const s = t < slide ? (t / slide) * 0.35 : 0; // the slide
    const tc = t - slide;
    const clack = tc > 0 ? Math.exp(-tc / (fwd ? 0.009 : 0.012)) * (fwd ? 1.5 : 1) : 0; // the stop; going forward it slams home
    const ring = tc > 0 ? Math.sin(2 * Math.PI * f * tc) * Math.exp(-tc / (fwd ? 0.03 : 0.02)) * (fwd ? 0.8 : 0.5) : 0;
    const thunk = fwd && tc > 0 ? Math.sin(2 * Math.PI * 180 * tc) * Math.exp(-tc / 0.02) * 0.6 : 0;
    d[i] = softClip(hp * s + (lp * 2 + hp * 0.6) * clack + ring + thunk, 1.3);
  }
}

// A shell pushed into the tube: a dull thumb push and a small click as the latch catches it.
function shellIn(d, sr) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.2;
    const thud = Math.exp(-t / 0.01) * lp * 1.4;
    const tc = t - 0.035;
    const click = tc > 0 ? (noise() * 0.5 + Math.sin(2 * Math.PI * 3400 * tc)) * Math.exp(-tc / 0.004) * 0.6 : 0;
    d[i] = thud + click;
  }
}

// ---- footsteps ---------------------------------------------------------------------------------
// One footfall on each kind of ground: a heel strike, then the sole rolling down.
const STEPS = {
  // Grass and earth: a soft thump and a brushing swish of blades.
  grass: { len: 0.16, fn(d, sr, v) {
    let lp = 0, bp = 0, prev = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, n = noise();
      lp += (n - lp) * 0.04;
      bp = 0.7 * (bp + n - prev); prev = n;
      const swish = bp * Math.exp(-Math.pow((t - 0.03 - v * 0.004) / 0.025, 2)) * 0.35;
      d[i] = lp * Math.exp(-t / 0.02) * 2.2 + swish;
    }
  } },
  // Concrete: a hard, clicky heel and a scuff of grit, short.
  concrete: { len: 0.14, fn(d, sr, v) {
    let hp = 0, prev = 0, lp = 0;
    const t2 = 0.045 + v * 0.006;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, n = noise();
      hp = 0.5 * (hp + n - prev); prev = n;
      lp += (n - lp) * 0.12;
      const heel = (hp * 0.9 + lp * 0.8) * Math.exp(-t / 0.006) + Math.sin(2 * Math.PI * (140 + v * 12) * t) * Math.exp(-t / 0.012) * 0.6;
      const toe = t > t2 ? (hp * 0.5 + lp * 0.5) * Math.exp(-(t - t2) / 0.008) * 0.55 : 0;
      d[i] = heel + toe;
    }
  } },
  // Broken concrete and gravel: a crunch of many small stones shifting.
  rubble: { len: 0.2, fn(d, sr, v) {
    const grains = [];
    for (let k = 0; k < 26 + v * 3; k++) grains.push([Math.pow(Math.random(), 1.5) * 0.12, 0.3 + Math.random() * 0.7, 1500 + Math.random() * 3500]);
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, n = noise();
      lp += (n - lp) * 0.06;
      let g = 0;
      for (const [gt, a, f] of grains) { const q = t - gt; if (q > 0 && q < 0.012) g += (n * 0.6 + Math.sin(2 * Math.PI * f * q)) * Math.exp(-q / 0.0025) * a; }
      d[i] = lp * Math.exp(-t / 0.018) * 1.6 + g * 0.35;
    }
  } },
  // A metal rung or plate: a clank with a short, slightly out-of-tune ring.
  metal: { len: 0.35, fn(d, sr, v) {
    const fs = [310 + v * 23, 743 + v * 31, 1290 + v * 47, 2210 + v * 13];
    let lp = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      lp += (noise() - lp) * 0.3;
      let r = 0;
      fs.forEach((f, k) => { r += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / (0.12 - k * 0.022)) * (1 - k * 0.2); });
      d[i] = lp * Math.exp(-t / 0.005) * 1.2 + r * 0.45;
    }
  } },
};

// Landing from a jump or a drop: a heavy body thud with gear rattling.
function landThud(d, sr, v) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    lp += (n - lp) * 0.05;
    const tc = t - 0.03 - v * 0.01;
    const rattle = tc > 0 ? n * Math.exp(-tc / 0.03) * 0.25 : 0;
    d[i] = lp * Math.exp(-t / 0.05) * 2.5 + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.06) * 0.8 + rattle;
  }
}

// A door hinge creaking: stick-slip friction, a train of little grabs whose pitch wanders.
function creak(d, sr, v) {
  let ph = 0, lp = 0;
  const f0 = 180 + v * 45, len = d.length / sr;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / len;
    const f = f0 * (1 + 0.35 * Math.sin(2 * Math.PI * (0.9 + v * 0.3) * t) + 0.15 * Math.sin(2 * Math.PI * 3.1 * t));
    ph += f / sr;
    const grab = Math.pow(ph % 1, 6); // a sharp pulse each cycle: the hinge grabbing and slipping
    lp += (grab - lp) * 0.35;
    const env = Math.sin(Math.PI * Math.min(1, u * 1.15)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 2.3 * t + v));
    d[i] = (lp - 0.15) * env + noise() * 0.02 * env;
  }
}

// A wooden door shutting: the leaf hitting the frame, then the latch clicking in.
function doorShut(d, sr, v) {
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    lp += (n - lp) * 0.06;
    const thump = lp * Math.exp(-t / 0.03) * 2 + Math.sin(2 * Math.PI * (95 + v * 10) * t) * Math.exp(-t / 0.05) * 0.8;
    const tc = t - 0.012;
    const latch = tc > 0 ? (n * 0.5 + Math.sin(2 * Math.PI * 2700 * tc)) * Math.exp(-tc / 0.005) * 0.5 : 0;
    d[i] = thump + latch;
  }
}
