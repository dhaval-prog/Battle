// Game sounds, synthesized in code (no sound files to download): gunshot,
// explosion, brass casings and bullet hits. Everything goes through an
// outdoor reverb and a distant echo so it sounds like an open field.
// Sounds further away are quieter, more echoey and arrive a little later
// (speed of sound).
const SOUND_SPEED = 343;

let ctx = null;
let master = null, reverbIn = null, echoIn = null;
const buffers = {};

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
  reverbIn.connect(conv).connect(rv).connect(master);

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
  echoIn.connect(delay).connect(lp).connect(out).connect(master);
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
  const t0 = ctx.currentTime + dist / SOUND_SPEED;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = volume * att;
  // Far sounds lose their high end.
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 18000 / (1 + dist * 0.05);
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
    const clack = tc > 0 ? Math.exp(-tc / 0.012) : 0; // the stop
    const ring = tc > 0 ? Math.sin(2 * Math.PI * f * tc) * Math.exp(-tc / 0.02) * 0.5 : 0;
    d[i] = hp * s + (lp * 2 + hp * 0.6) * clack + ring;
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
