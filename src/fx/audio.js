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
  // (Safari on iOS leaves it 'interrupted' after a call or a switch to another app, not 'suspended'.)
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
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
  buffers.shotgun = [0, 1, 2].map((i) => make(2.2, (d, sr) => shotgunBlast(d, sr, i)));
  buffers.shellTap = [0, 1, 2].map((i) => make(0.12, (d, sr) => shellTap(d, sr, i)));
  buffers.glass = [0, 1, 2].map((i) => make(1.4, (d, sr) => glassBreak(d, sr, i)));
  buffers.winch = make(1.1, winch);
  buffers.clamp = make(0.18, clamp);
  // Footsteps on each surface (four of each, so a walk doesn't repeat).
  for (const kind of ['sand', 'needles', 'grass', 'wood']) buffers['step_' + kind] = [0, 1, 2, 3].map((i) => make(0.3, (d, sr) => footstep(d, sr, kind, i)));
  // Trees that are shot or blown down: the trunk splitting, then the crash of branches on the ground; and a
  // bullet knocking into one.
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

// An ascender pulling up its cable (world/ascender.js): a motor whirring up in pitch as it gathers speed,
// with a ratchet ticking faster and faster over it, easing off at the end.
function winch(d, sr) {
  let ph = 0, seed = 5, lp = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, k = Math.min(1, t / 0.35), end = Math.max(0, 1 - Math.max(0, t - 0.85) / 0.25);
    const f = 90 + 260 * k;
    ph += f / sr;
    const motor = (Math.sin(ph * Math.PI * 2) * 0.5 + Math.sin(ph * Math.PI * 4.02) * 0.3 + (ph % 1 - 0.5) * 0.25);
    lp += (rnd() * 2 - 1 - lp) * 0.08; // (a rushing hiss of cable through the clamp)
    const rate = 14 + 46 * k, tick = (t * rate) % 1;
    const click = tick < 0.02 ? (1 - tick / 0.02) * (rnd() * 2 - 1) : 0;
    d[i] = (motor * 0.32 + lp * 0.5 + click * 0.55) * Math.min(1, t / 0.04) * end;
  }
}
// The ascender's clamp biting onto the cable: two quick metal clicks.
function clamp(d, sr) {
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let v = 0;
    for (const [at, f] of [[0, 2300], [0.055, 3100]]) if (t >= at) { const u = t - at; v += Math.sin(u * f * Math.PI * 2) * Math.exp(-u * 70) * 0.6 + (rnd() * 2 - 1) * Math.exp(-u * 400) * 0.4; }
    d[i] = v;
  }
}

// A pane of glass breaking: a sharp crack, a bright crash, then pieces tinkling down for a second.
function glassBreak(d, sr, variant) {
  let hp = 0, prev = 0;
  const pings = [];
  let seed = 11 + variant * 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 46; k++) {
    const t0 = 0.01 + rnd() ** 1.6 * 1.1; // most early, a few late
    pings.push({ t0, f: 2800 + rnd() * 7200, a: (0.25 + rnd() * 0.75) * (1 - t0 / 1.3), dec: 0.015 + rnd() * 0.05 });
  }
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = noise();
    hp = 0.86 * (hp + n - prev); prev = n; // high-passed noise: the crash is bright, not boomy
    let s = hp * (Math.exp(-t / 0.05) * 0.9 + Math.exp(-t / 0.25) * 0.18) + n * Math.exp(-t / 0.0015) * 0.8;
    for (const p of pings) {
      const u = t - p.t0;
      if (u > 0 && u < p.dec * 6) s += Math.sin(2 * Math.PI * p.f * u) * Math.exp(-u / p.dec) * p.a * 0.35;
    }
    d[i] = s;
  }
}

// A footstep. sand: a gritty crunch of grains; needles: a dry, crackly crunch, now and then a twig snapping;
// grass: a soft swish; wood: a hollow knock of boards. All with the dull thump of the heel.
function footstep(d, sr, kind, variant) {
  let seed = 31 + variant * 17 + kind.length * 101;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grains = [];
  const nG = { sand: 90, needles: 60, grass: 0, wood: 0 }[kind];
  for (let k = 0; k < nG; k++) grains.push({ t0: 0.012 + rnd() ** 1.5 * (kind === 'sand' ? 0.09 : 0.11), a: 0.3 + rnd() * 0.7, dec: 0.0006 + rnd() * 0.0016 });
  const snap = kind === 'needles' && variant === 2 ? 0.03 + rnd() * 0.03 : -1;
  let lp = 0, hp = 0, prev = 0, lp2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const n = noise();
    lp += (n - lp) * 0.08; // dull
    hp = 0.7 * (hp + n - prev); prev = n; // bright
    lp2 += (n - lp2) * 0.25;
    // The heel: a short low thump.
    let s = Math.sin(2 * Math.PI * (kind === 'wood' ? 105 : 72) * t) * Math.exp(-t / (kind === 'wood' ? 0.045 : 0.03)) * (t < 0.004 ? t / 0.004 : 1) * (kind === 'wood' ? 0.9 : 0.55);
    s += lp * Math.exp(-t / 0.025) * 0.8;
    if (kind === 'grass') { const e = Math.sin(Math.PI * Math.min(1, t / 0.16)) ** 2; s += lp2 * e * 0.55; }
    if (kind === 'wood') {
      s += (Math.sin(2 * Math.PI * (310 + variant * 25) * t) * 0.5 + Math.sin(2 * Math.PI * (720 + variant * 40) * t) * 0.25) * Math.exp(-t / 0.035);
      s += hp * Math.exp(-t / 0.004) * 0.4;
    }
    for (const g of grains) { const u = t - g.t0; if (u > 0 && u < g.dec * 8) s += hp * Math.exp(-u / g.dec) * g.a * (kind === 'sand' ? 0.55 : 0.75); }
    if (kind === 'needles') s += hp * Math.exp(-t / 0.05) * 0.12;
    if (snap > 0) { const u = t - snap; if (u > 0) s += (n * Math.exp(-u / 0.002) * 1.4 + Math.sin(2 * Math.PI * 1650 * u) * Math.exp(-u / 0.012) * 0.6); }
    d[i] = s * (t > 0.25 ? Math.max(0, 1 - (t - 0.25) / 0.05) : 1);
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

// The jetpack's roar: filtered noise, looped, its loudness following the thrust (0-1). Quiet until called.
let jet = null;
export function jetSound(level) {
  if (!ctx || ctx.state !== 'running') return;
  if (!jet) {
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < n; i++) { b = b * 0.82 + (Math.random() * 2 - 1) * 0.18; d[i] = b; } // (a rumble, not a hiss)
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(lp).connect(gain).connect(master);
    gain.connect(reverbIn);
    src.start();
    jet = { gain, lp };
  }
  const t = ctx.currentTime;
  jet.gain.gain.setTargetAtTime(level * 0.55, t, 0.05);
  jet.lp.frequency.setTargetAtTime(500 + level * 900, t, 0.08);
}

// The drop (world/skydrop.js): the plane's engines (a low drone, engine 0-1) and the wind rushing past
// (wind 0-1: louder and brighter the faster you fall).
let sky = null;
export function skySound(engine, wind) {
  if (!ctx || ctx.state !== 'running') return;
  if (!sky) {
    if (!engine && !wind) return;
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    // Engines: two detuned saws through a low-pass, and a rumble of noise.
    const eg = ctx.createGain(); eg.gain.value = 0;
    const elp = ctx.createBiquadFilter(); elp.type = 'lowpass'; elp.frequency.value = 320; elp.Q.value = 1.2;
    for (const f of [54, 55.7]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.18; o.connect(g).connect(elp); o.start(); }
    const rum = ctx.createBiquadFilter(); rum.type = 'lowpass'; rum.frequency.value = 180;
    const rg = ctx.createGain(); rg.gain.value = 0.9;
    noise().connect(rum).connect(rg).connect(elp);
    elp.connect(eg).connect(master);
    // Wind: noise through a band-pass that opens up with the speed.
    const wg = ctx.createGain(); wg.gain.value = 0;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 600; bp.Q.value = 0.6;
    noise().connect(bp).connect(wg).connect(master);
    sky = { eg, wg, bp };
  }
  const t = ctx.currentTime;
  sky.eg.gain.setTargetAtTime(engine * 0.5, t, 0.3);
  sky.wg.gain.setTargetAtTime(wind * 0.45, t, 0.15);
  sky.bp.frequency.setTargetAtTime(400 + wind * 1400, t, 0.2);
}
