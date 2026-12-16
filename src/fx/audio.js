// Game sounds, synthesized in code (no sound files to download): the guns, explosion, brass casings, bullet
// hits and footsteps. The match is played in a room, so everything goes through a room's reverb (ROOM: hard
// early reflections off the walls and tile floor, a dense tail damped by the sofas and curtains) and a short
// slap back off the far wall, not an open field's long echo. Sounds further away are quieter, more reverberant
// and arrive a little later (speed of sound).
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

// The room (in the game's metres: the room is scaled up about 8x, so a little longer than a real living room):
// tail: seconds of reverb and how fast it falls; taps: the first reflections (ms, level); slap: the far wall's
// echo (s), its feedback and level; damp: the tail's low-pass (Hz) (soft furnishings take the top off).
const ROOM = { tail: 1.3, decay: 3.4, taps: [[6, 0.9], [9, 0.7], [13, 0.75], [18, 0.55], [24, 0.6], [31, 0.4], [39, 0.45], [48, 0.3], [60, 0.25]], slap: 0.105, slapFb: 0.2, slapOut: 0.3, damp: 3800, wet: 0.6 };

function buildGraph() {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12;
  comp.ratio.value = 5;
  comp.attack.value = 0.001;
  comp.release.value = 0.15;
  master = ctx.createGain();
  master.gain.value = 0.9;
  master.connect(comp).connect(ctx.destination);

  // The room's reverb.
  const conv = ctx.createConvolver();
  conv.buffer = roomImpulse();
  reverbIn = ctx.createGain();
  const rlp = ctx.createBiquadFilter();
  rlp.type = 'lowpass';
  rlp.frequency.value = ROOM.damp;
  const rv = ctx.createGain();
  rv.gain.value = ROOM.wet;
  reverbIn.connect(conv).connect(rlp).connect(rv).connect(master);

  // A slap back off the far wall: short, dulled, once or twice.
  echoIn = ctx.createGain();
  const delay = ctx.createDelay(1);
  delay.delayTime.value = ROOM.slap;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2400;
  const fb = ctx.createGain();
  fb.gain.value = ROOM.slapFb;
  const out = ctx.createGain();
  out.gain.value = ROOM.slapOut;
  echoIn.connect(delay).connect(lp).connect(out).connect(master);
  lp.connect(fb).connect(delay);

  buffers.gun = [0, 1, 2, 3].map((i) => make(0.4, (d, sr) => tommyShot(d, sr, i))); // (the Tommy gun's, the soldiers' too)
  buffers.pistol = [0, 1, 2].map((i) => make(0.35, (d, sr) => pistolShot(d, sr, i)));
  // The laser gun: a bright zap falling in pitch, a buzz of electricity under it, a thump of its weight.
  buffers.laser = [0, 1, 2].map((i) => make(0.22, (d, sr) => laserShot(d, sr, i)));
  buffers.boom = make(4, explosion);
  buffers.tink = [0, 1, 2, 3, 4].map((i) => make(0.25, (d, sr) => tink(d, sr, i)));
  buffers.hit = [0, 1, 2].map(() => make(0.15, impact));
  // A bullet into each of the room's surfaces (fx/impacts.js kinds).
  for (const kind of ['floor', 'wall', 'wood', 'fabric']) buffers['hit_' + kind] = [0, 1, 2].map((i) => make(kind === 'floor' ? 0.6 : 0.3, (d, sr) => hitOn(d, sr, kind, i)));
  buffers.click = make(0.12, aimClick);
  buffers.mark = make(0.09, hitTick);
  buffers.rackBack = make(0.16, (d, sr) => rack(d, sr, 0));
  buffers.rackFwd = make(0.14, (d, sr) => rack(d, sr, 1));
  buffers.shellIn = make(0.1, shellIn);
  // Reloads (weapons/gunAnim.js): the Thompson's drum out, in, and dropped; the pistol's slide and cells; the
  // laser's vent, cells and power-up; and a gun drawn (picked up or changed to).
  buffers.magOut = make(0.32, (d, sr) => metal(d, sr, [[0, 0.5, 2600], [0.05, 0.25, 0, 0.16], [0.21, 0.9, 1900]]));
  buffers.magIn = make(0.28, (d, sr) => metal(d, sr, [[0, 0.3, 0, 0.06], [0.07, 1, 1500], [0.085, 0.8, 3100]], 140));
  buffers.magDrop = [0, 1].map((i) => make(0.35, (d, sr) => metal(d, sr, [[0, 1, 700 + i * 160], [0.05 + i * 0.02, 0.35, 900]], 90, 0.04)));
  buffers.slideBack = make(0.2, (d, sr) => metal(d, sr, [[0, 0.4, 0, 0.07], [0.07, 0.9, 2800]]));
  buffers.cellOut = make(0.4, (d, sr) => { metal(d, sr, [[0, 0.7, 2400]]); zap(d, sr, 0.02, 0.3, 1400, 300, 0.35); });
  buffers.cellIn = make(0.45, (d, sr) => { metal(d, sr, [[0, 1, 2900], [0.015, 0.6, 1700]], 120); zap(d, sr, 0.05, 0.38, 300, 1500, 0.3); });
  buffers.ventOpen = make(1.1, (d, sr) => { metal(d, sr, [[0, 0.8, 1200]], 110); hiss(d, sr, 0.04, 1, 0.9); });
  buffers.ventClose = make(0.4, (d, sr) => metal(d, sr, [[0, 1, 900], [0.012, 0.7, 2100]], 80, 0.05));
  buffers.powerUp = make(0.7, (d, sr) => zap(d, sr, 0, 0.65, 180, 1400, 1));
  buffers.draw = make(0.4, (d, sr) => { hiss(d, sr, 0, 0.22, 0.35, 900); metal(d, sr, [[0.2, 0.8, 2300], [0.23, 0.4, 1400]], 0); });
  buffers.shotgun = [0, 1, 2].map((i) => make(2.2, (d, sr) => shotgunBlast(d, sr, i)));
  // The new guns (main.js GUNS): the sniper's heavy supersonic crack and long roll, the rocket's launch (a
  // thump and a rushing hiss); and their reloads: the pump racked, a bolt worked, a rocket slid into the tube.
  buffers.sniper = [0, 1].map((i) => make(2.6, (d, sr) => sniperShot(d, sr, i)));
  buffers.rocket = [0, 1].map((i) => make(1.6, (d, sr) => rocketLaunch(d, sr, i)));
  buffers.pump = make(0.34, (d, sr) => metal(d, sr, [[0, 0.5, 0, 0.08], [0.09, 0.9, 1500], [0.17, 0.4, 0, 0.06], [0.24, 1, 1900]], 130));
  buffers.boltUp = make(0.3, (d, sr) => metal(d, sr, [[0, 0.7, 2200], [0.05, 0.35, 0, 0.1], [0.16, 0.9, 1700]], 120));
  buffers.boltDown = make(0.25, (d, sr) => metal(d, sr, [[0, 0.4, 0, 0.07], [0.08, 1, 2500], [0.1, 0.6, 1300]], 110));
  buffers.tubeSlide = make(0.7, (d, sr) => { hiss(d, sr, 0, 0.5, 0.4, 600); metal(d, sr, [[0.5, 1, 700], [0.52, 0.6, 1500]], 90, 0.04); });
  buffers.shellTap = [0, 1, 2].map((i) => make(0.12, (d, sr) => shellTap(d, sr, i)));
  buffers.glass = [0, 1, 2].map((i) => make(1.4, (d, sr) => glassBreak(d, sr, i)));
  buffers.winch = make(1.1, winch);
  buffers.clamp = make(0.18, clamp);
  // Rolling (the Roll button): the body meeting the ground (a deep, soft thump and the cloth scraping), the gear
  // on it rattling, and a short breath pushed out.
  buffers.rollThud = [0, 1, 2].map((i) => make(0.4, (d, sr) => rollThud(d, sr, i)));
  buffers.rollSlap = [0, 1, 2].map((i) => make(0.12, (d, sr) => rollSlap(d, sr, i)));
  buffers.rollSlide = [0, 1].map((i) => make(0.45, (d, sr) => rollSlide(d, sr, i)));
  buffers.gear = [0, 1, 2].map((i) => make(0.35, (d, sr) => gearRattle(d, sr, i)));
  // Coming down from a jump or a fall.
  buffers.land = [0, 1, 2].map((i) => make(0.5, (d, sr) => landHit(d, sr, i)));
  buffers.huff = [0, 1].map((i) => make(0.3, (d, sr) => huff(d, sr, i)));
  // Sights: raised to the eye (a crisp click and the cloth), lowered (softer), and a scope's zoom ring turned
  // (a short rubbery squeak).
  buffers.aimIn = make(0.18, (d, sr) => { metal(d, sr, [[0, 0.8, 2700], [0.012, 0.5, 1600]], 140); hiss(d, sr, 0, 0.1, 0.18, 1200); });
  buffers.aimOut = make(0.15, (d, sr) => { metal(d, sr, [[0, 0.45, 1900]], 120); hiss(d, sr, 0, 0.08, 0.12, 900); });
  buffers.squeak = [0, 1].map((i) => make(0.22, (d, sr) => lensSqueak(d, sr, i)));
  // Footsteps on each surface (four of each, so a walk doesn't repeat).
  // Walking and crawling: the surface alone (soft). Running: the boot with the cloth and gear (foleyStep).
  // Sprinting: the same, heavier and quicker, the gear jumping more.
  for (const kind of ['sand', 'needles', 'grass', 'wood', 'tile', 'fabric', 'snow']) {
    buffers['step_' + kind] = [0, 1, 2, 3].map((i) => make(0.3, (d, sr) => footstep(d, sr, kind, i)));
    buffers['run_' + kind] = [0, 1, 2, 3, 4].map((i) => make(0.3, (d, sr) => foleyStep(d, sr, kind, i, false)));
    buffers['sprint_' + kind] = [0, 1, 2, 3, 4].map((i) => make(0.3, (d, sr) => foleyStep(d, sr, kind, i, true)));
  }
  // Treading on what a grenade blew out of the furniture: foam crumbs squashing, or splinters cracking.
  for (const kind of ['fabric', 'wood']) buffers['crunch_' + kind] = [0, 1, 2].map((i) => make(0.25, (d, sr) => crunch(d, sr, kind, i)));
  // The snow mountains: icicles creaking, one shattering, the zip-line's trolley grabbed.
  buffers.creak = [0, 1, 2].map((i) => make(0.7, (d, sr) => iceCreak(d, sr, i)));
  buffers.iceBreak = [0, 1].map((i) => make(0.8, (d, sr) => iceShatter(d, sr, i)));
  buffers.trolley = make(0.3, (d, sr) => metal(d, sr, [[0, 1, 1700], [0.03, 0.6, 2600], [0.08, 0.4, 0, 0.08]], 120));
  // A med inject going in: the spring's click, then the medicine hissing in.
  buffers.inject = make(0.6, inject);
  // Trees that are shot or blown down: the trunk splitting, then the crash of branches on the ground; and a
  // bullet knocking into one.
}

// ---- playback ------------------------------------------------------------------------------
// opts: volume, rate, pos (world) + camera for pan/distance, wet (reverb), echo
export const soundLog = { on: false, names: [] }; // (for tests: which sounds were asked for)
// muffle: a cutoff (Hz) for the sound's high end (in a hollow in the furniture: dull).
export function play(name, { volume = 1, rate = 1, pos = null, camera = null, wet = 0.35, echo = 0.3, muffle = 0 } = {}) {
  if (soundLog.on) soundLog.names.push(name);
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
  lp.frequency.value = Math.min(18000 / (1 + dist * 0.05), muffle || 18000);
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
// A crunch underfoot: a run of tiny cracks, close together (splinters: sharp, bright; foam crumbs: soft,
// squashy, low).
function laserShot(d, sr, v) {
  let s = 7919 + v * 104729;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let ph = 0, ph2 = 0, lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    const f = 2600 * Math.exp(-t * 26) + 260 + v * 40; // the zap: down from high to low
    ph += (2 * Math.PI * f) / sr;
    ph2 += (2 * Math.PI * 95) / sr; // the buzz under it
    const zap = Math.sin(ph + 2.2 * Math.sin(ph * 0.5)) * Math.exp(-t * 18);
    const buzz = Math.sign(Math.sin(ph2)) * 0.25 * Math.exp(-t * 22);
    const x = rnd() * 2 - 1;
    lp += (x - lp) * 0.08;
    const thump = Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t * 40) * 0.6 + lp * Math.exp(-t * 60) * 1.4;
    d[i] += zap * 0.8 + buzz + thump;
  }
}

function inject(d, sr) {
  let s = 4211;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  // The click: a sharp knock with a short metal ring.
  for (let i = 0; i < 0.03 * sr; i++) { const t = i / sr; d[i] += (Math.sin(t * 2 * Math.PI * 2300) * 0.6 + (rnd() * 2 - 1) * 0.8) * Math.exp(-t * 260); }
  // The hiss: bright noise swelling in, then falling away, a little lower as it empties.
  let a = 0, b = 0;
  for (let i = Math.floor(0.02 * sr); i < d.length; i++) {
    const t = i / sr - 0.02, env = Math.min(1, t / 0.04) * Math.exp(-t * 4.5) * 0.45;
    const x = rnd() * 2 - 1;
    a += (x - a) * (0.55 - t * 0.5); b += (a - b) * 0.5;
    d[i] += (a - b) * env * 2;
  }
}

function crunch(d, sr, kind, v) {
  let s = 977 + v * 131;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const wood = kind === 'wood', n = wood ? 14 : 9;
  let lp = 0;
  for (let k = 0; k < n; k++) {
    const at = Math.floor((0.005 + rnd() * 0.16) * sr), len = Math.floor((wood ? 0.004 + rnd() * 0.01 : 0.01 + rnd() * 0.025) * sr), amp = 0.3 + rnd() * 0.7;
    for (let i = 0; i < len && at + i < d.length; i++) {
      const e = Math.exp(-i / (len * 0.3)) * amp, x = rnd() * 2 - 1;
      lp += (x - lp) * (wood ? 0.7 : 0.12);
      d[at + i] += (wood ? x - lp * 0.5 : lp) * e;
    }
  }
}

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

// The room's reverb: the first reflections off the walls, floor and furniture as distinct taps (each a short
// burst, alternating sides), then a dense tail that thickens and falls, darker as it goes.
function roomImpulse() {
  const sr = ctx.sampleRate, len = Math.ceil(ROOM.tail * sr);
  const buf = ctx.createBuffer(2, len, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len, n = Math.random() * 2 - 1;
      lp += (n - lp) * (0.7 - 0.55 * t);
      d[i] = lp * Math.pow(1 - t, ROOM.decay) * Math.min(1, i / (sr * 0.02)) * 0.55; // (the tail builds over 20 ms)
    }
    ROOM.taps.forEach(([ms, a], k) => {
      const at = Math.floor((ms + (ch ? 1.3 : 0) * (k % 2 ? 1 : -1)) / 1000 * sr);
      for (let j = 0; j < 40 && at + j < len; j++) d[Math.max(0, at + j)] += (Math.random() * 2 - 1) * a * Math.exp(-j / 8) * (k % 2 === ch ? 1 : 0.6);
    });
  }
  return buf;
}

const noise = () => Math.random() * 2 - 1;

// Metal parts meeting (added to d): hits [[at s, loudness, ring Hz (0: a scrape of that length instead), scrape s]],
// a low thunk under the first (Hz, 0 none), the ring's length (s).
function metal(d, sr, hits, thunk = 0, ring = 0.025) {
  let hp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.85 * (hp + n - prev); prev = n;
    let v = 0;
    for (const [at, a, f, len = 0] of hits) {
      const u = t - at;
      if (u < 0) continue;
      if (!f) { if (u < len) v += hp * a * 0.5 * Math.sin(Math.PI * u / len) * (0.6 + 0.4 * Math.sin(u * 900)); continue; }
      v += hp * a * Math.exp(-u / 0.0012); // (the click)
      v += (Math.sin(2 * Math.PI * f * u) * 0.5 + Math.sin(2 * Math.PI * f * 2.7 * u) * 0.25) * a * Math.exp(-u / ring);
    }
    if (thunk && t > hits[0][0]) { const u = t - hits[0][0]; v += Math.sin(2 * Math.PI * thunk * u) * Math.exp(-u / 0.05) * 0.8; }
    d[i] += v;
  }
}
// A rush of steam (added to d): from `at` for `len` s, loudness a; lp: how dull (Hz-ish, lower is duller).
function hiss(d, sr, at, len, a, lp = 5000) {
  let y = 0, prev = 0, hp = 0;
  const k = Math.min(1, lp / sr * 6);
  for (let i = Math.floor(at * sr); i < d.length; i++) {
    const u = i / sr - at;
    if (u > len) break;
    const n = noise();
    y += (n - y) * k; hp = 0.9 * (hp + y - prev); prev = y;
    d[i] += hp * a * Math.min(1, u / 0.03) * Math.pow(1 - u / len, 1.5);
  }
}
// An electric whine sliding from f0 to f1 Hz (added to d), with a buzz on it.
function zap(d, sr, at, len, f0, f1, a) {
  let ph = 0;
  for (let i = Math.floor(at * sr); i < d.length; i++) {
    const u = i / sr - at;
    if (u > len) break;
    const k = u / len, f = f0 + (f1 - f0) * k * k;
    ph += f / sr;
    const env = Math.min(1, u / 0.02) * (1 - Math.pow(k, 3));
    d[i] += (Math.sin(ph * Math.PI * 2) * 0.6 + ((ph * 3) % 1 - 0.5) * 0.3) * env * a;
  }
}
const softClip = (x, k) => Math.tanh(x * k) / Math.tanh(k);

// The Tommy gun's .45: a heavy round going slower than sound, so no supersonic crack. A hard pressure pop, a deep,
// round thump and a bark of muzzle blast that closes fast, then the open bolt slamming back and forward
// (metal on metal), all short: the room adds the rest.
function tommyShot(d, sr, variant) {
  let lp = 0, lp2 = 0, bp1 = 0, bp2 = 0, hp = 0, prev = 0;
  const f0 = 92 + variant * 6, bark = 680 + variant * 70, bolt = [0.011 + variant * 0.0012, 0.052 + variant * 0.002];
  const w = (2 * Math.PI * bark) / sr, q = 0.18; // (the bark: a resonant band of the blast)
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.5 * (hp + n - prev); prev = n;
    const pop = hp * Math.exp(-t / 0.0007) * 0.9 + (t < 0.0004 ? 1 - t / 0.0004 : 0) * 1.4; // (the pressure front)
    const cut = 700 + 6500 * Math.exp(-t / 0.012);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr);
    lp2 += (lp - lp2) * Math.min(1, (2 * Math.PI * cut) / sr);
    const blast = lp2 * (t < 0.0005 ? t / 0.0005 : 1) * Math.exp(-t / 0.03) * 2.2;
    // (a two-pole band-pass on the noise)
    bp1 += w * (n - bp1 - q * bp2); bp2 += w * bp1;
    const barkS = bp2 * Math.exp(-t / 0.022) * 0.9;
    const thump = Math.sin(2 * Math.PI * (f0 * t - 40 * 0.04 * (1 - Math.exp(-t / 0.04)))) * Math.exp(-t / 0.055) * 1.1;
    let mech = 0;
    for (const [k, bt] of bolt.entries()) {
      const u = t - bt;
      if (u > 0) mech += (Math.sin(2 * Math.PI * (2350 + k * 900) * u) * 0.6 + Math.sin(2 * Math.PI * (4100 + k * 700) * u) * 0.35 + noise() * 0.5) * Math.exp(-u / (k ? 0.009 : 0.006)) * (k ? 0.22 : 0.14);
    }
    d[i] = softClip(pop + blast + barkS + thump + mech, 2.2);
  }
}

// The pistol: a smaller, faster round: a sharp, bright crack and a tight blast with less low end, the slide
// snapping back and home; and, being a plasma gun, a faint electric sizzle under it.
function pistolShot(d, sr, variant) {
  let lp = 0, hp = 0, prev = 0, ph = 0;
  const f0 = 150 + variant * 10;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.65 * (hp + n - prev); prev = n;
    const crack = hp * Math.exp(-t / 0.0012) * 1.5;
    const cut = 1100 + 8000 * Math.exp(-t / 0.009);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr);
    const blast = lp * (t < 0.0004 ? t / 0.0004 : 1) * Math.exp(-t / 0.022) * 1.6;
    const thump = Math.sin(2 * Math.PI * (f0 * t - 50 * 0.03 * (1 - Math.exp(-t / 0.03)))) * Math.exp(-t / 0.035) * 0.6;
    ph += (1900 * Math.exp(-t / 0.05) + 500) / sr;
    const zap = Math.sin(2 * Math.PI * ph) * (0.6 + 0.4 * noise()) * Math.exp(-t / 0.045) * 0.12;
    let slide = 0;
    for (const [k, st] of [0.018, 0.041 + variant * 0.002].entries()) {
      const u = t - st;
      if (u > 0) slide += (Math.sin(2 * Math.PI * (3000 + k * 1200) * u) * 0.6 + noise() * 0.5) * Math.exp(-u / 0.006) * 0.16;
    }
    d[i] = softClip(crack + blast + thump + zap + slide, 2);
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

// Sniper rifle: a hard supersonic crack, a deep boom and a long rolling tail off the room's walls.
function sniperShot(d, sr, variant) {
  let lp = 0, lp2 = 0, hp = 0, prev = 0, rum = 0;
  const f0 = 52 + variant * 5;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.7 * (hp + n - prev); prev = n;
    const crack = hp * Math.exp(-t / 0.0011) * 1.6 + Math.sin(2 * Math.PI * 3200 * t) * Math.exp(-t / 0.002) * 0.4;
    const cut = 300 + 6500 * Math.exp(-t / 0.025);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr); lp2 += (lp - lp2) * Math.min(1, (2 * Math.PI * cut) / sr);
    const boom = lp2 * Math.exp(-t / 0.16) * 3;
    const sub = Math.sin(2 * Math.PI * (f0 * t - 2 * (1 - Math.exp(-t / 0.1)))) * Math.exp(-t / 0.2);
    rum += (n - rum) * 0.008;
    let tail = rum * Math.exp(-t / 1.1) * 1.8 * Math.min(1, t / 0.1);
    for (const [et, a] of [[0.22, 0.6], [0.45, 0.4], [0.8, 0.25], [1.2, 0.15]]) { const dt = t - et; if (dt > 0) tail += rum * Math.exp(-dt / 0.15) * a * 3; }
    d[i] = softClip(crack + boom + sub + tail, 1.7);
  }
}
// Rocket launch: a deep thump of the charge, then the motor's rushing hiss going away.
function rocketLaunch(d, sr, variant) {
  let lp = 0, bp = 0, bp2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    lp += (n - lp) * 0.02;
    const thump = lp * Math.exp(-t / 0.08) * 6 + Math.sin(2 * Math.PI * (45 + variant * 4) * t) * Math.exp(-t / 0.12);
    const f = 900 + 1400 * Math.min(1, t / 0.15);
    const k = Math.min(1, (2 * Math.PI * f) / sr);
    bp += (n - bp) * k; bp2 += (bp - bp2) * k;
    const hissy = (bp - bp2) * Math.min(1, t / 0.03) * Math.exp(-t / 0.55) * 2.2;
    const crackle = (Math.random() < 0.01 ? (Math.random() - 0.5) * 1.5 : 0) * Math.exp(-t / 0.4);
    d[i] = softClip(thump + hissy + crackle, 1.4);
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

// An empty brass case landing on the tile floor: a hard click, then the case ringing (a short tube's modes,
// not a bell's), and the little chatter of it skittering, bouncing once or twice more within a few hundredths.
function tink(d, sr, variant) {
  let seed = 7 + variant * 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const f = 3300 + rnd() * 1200, modes = [[1, 0.035, 1], [2.32, 0.022, 0.55], [4.25, 0.012, 0.35], [6.1, 0.008, 0.2]];
  const hits = [[0, 1], [0.028 + rnd() * 0.02, 0.35 + rnd() * 0.2], [0.07 + rnd() * 0.04, 0.12 + rnd() * 0.1]];
  let hp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.8 * (hp + n - prev); prev = n;
    let s = 0;
    for (const [ht, a] of hits) {
      const u = t - ht;
      if (u < 0) continue;
      s += hp * Math.exp(-u / 0.0006) * 0.9 * a; // (the click on the tile)
      for (const [r, dec, ma] of modes) s += Math.sin(2 * Math.PI * f * r * u + r) * Math.exp(-u / dec) * ma * a * 0.45;
    }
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

// The body hitting the ground in a roll (the shoulder and back going down): a heavy punch falling in pitch, the
// dull weight of the body (no click: cloth, not a boot), and the cloth and dirt scraping under it for a moment.
function rollThud(d, sr, variant) {
  let seed = 31 + variant * 7, lp = 0, lp2 = 0, ph = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const f1 = 46 + variant * 6;
  const flesh = bandNoise((2 * Math.PI * (380 + variant * 40)) / sr, 0.7);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.035; lp2 += (n - lp2) * 0.25;
    ph += (2 * Math.PI * (f1 + 95 * Math.exp(-t / 0.02))) / sr;
    const thump = Math.sin(ph) * Math.exp(-t / 0.1) * Math.min(1, t / 0.003) * 1.5;
    const body = (lp * 1.0 + flesh(n) * 5) * Math.exp(-t / 0.045) * Math.min(1, t / 0.003);
    const scrape = lp2 * 0.3 * Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.03) / 0.3)) ** 2;
    d[i] = softClip(thump * 1.1 + body + scrape, 1.7);
  }
}
// The gear on the body shaken by the roll: the pouches, straps and plates thudding against it and settling (dull
// knocks, nothing ringing).
function gearRattle(d, sr, variant) {
  const rnd = seeded(77 + variant * 13);
  const bits = knocks(9, 0, 0.24, 90, 260, 0.8, rnd);
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    let v = 0;
    lp += (n - lp) * 0.08;
    for (const c of bits) { const k = knockAt(c, t); v += k + lp * Math.abs(k) * 2; }
    d[i] = v;
  }
}
// A scope's zoom ring turning: rubber dragging on metal, a stick-slip squeak gliding up in pitch.
function lensSqueak(d, sr, variant) {
  let seed = 41 + variant * 13, ph = 0, g = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / 0.2, f = (1300 + variant * 180) + 700 * u + 90 * Math.sin(t * 2 * Math.PI * 38);
    ph += (2 * Math.PI * f) / sr;
    g += ((rnd() < 0.002 ? 0.3 : 1) - g) * 0.02; // (the grip catching and slipping)
    const env = Math.min(1, t / 0.01) * Math.max(0, 1 - u) ** 1.5;
    d[i] = (Math.sin(ph) * 0.6 + Math.sin(ph * 2.01) * 0.25 + (rnd() * 2 - 1) * 0.08) * env * g * 0.5;
  }
}
// A breath pushed out as the body lands (a short, low, breathy "hff").
function huff(d, sr, variant) {
  let seed = 101 + variant * 5, b1 = 0, b2 = 0, c1 = 0, c2 = 0;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const w1 = (2 * Math.PI * (520 + variant * 60)) / sr, w2 = (2 * Math.PI * 1250) / sr;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    b1 += w1 * (n - b1 - 0.5 * b2); b2 += w1 * b1;
    c1 += w2 * (n - c1 - 0.6 * c2); c2 += w2 * c1;
    const env = Math.min(1, t / 0.015) * Math.exp(-Math.max(0, t - 0.04) / 0.07);
    d[i] = (b2 * 0.6 + c2 * 0.25) * env;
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
  if (kind === 'tile' || kind === 'fabric') return softStep(d, sr, kind, rnd);
  if (kind === 'snow') return snowStep(d, sr, rnd);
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

// A boot in snow: the crunch of packed crystals giving way (a dense run of tiny, dull cracks over about a fifth of a
// second, low-passed), a soft thump of the weight under it and, now and then, the squeak of cold snow compressing.
function snowStep(d, sr, rnd) {
  const len = 0.15 + rnd() * 0.06, grains = [];
  for (let k = 0; k < 220; k++) grains.push({ t0: 0.008 + rnd() ** 1.3 * len, a: 0.2 + rnd() * 0.8, dec: 0.0005 + rnd() * 0.0012 });
  const squeak = rnd() < 0.5 ? { at: 0.05 + rnd() * 0.05, f: 900 + rnd() * 500 } : null;
  let lp = 0, lp2 = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    lp += (n - lp) * 0.35; lp2 += (n - lp2) * 0.05;
    let s = Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.035) * Math.min(1, t / 0.006) * 0.5 + lp2 * Math.exp(-t / 0.05) * 0.9;
    for (const g of grains) { const u = t - g.t0; if (u > 0 && u < g.dec * 8) s += lp * Math.exp(-u / g.dec) * g.a * 1.1; }
    if (squeak) { const u = t - squeak.at; if (u > 0 && u < 0.07) { ph += 2 * Math.PI * squeak.f * (1 + u * 3) / sr; s += Math.sin(ph) * Math.sin(Math.PI * u / 0.07) * 0.12; } }
    d[i] = s * (t > 0.25 ? Math.max(0, 1 - (t - 0.25) / 0.05) : 1);
  }
}
// Ice: an icicle creaking in the cold (a few dry ticks and a thin, falling resonance), and one shattering on
// the ground (a bright crash of shards, ringing glassy partials, the pieces skittering after).
function iceCreak(d, sr, variant) {
  const rnd = seeded(401 + variant * 29), ticks = [];
  for (let k = 0; k < 5 + variant * 2; k++) ticks.push(0.02 + rnd() * 0.5);
  const f0 = 2600 + rnd() * 1200;
  let hp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1; hp = 0.85 * (hp + n - prev); prev = n;
    let s = 0;
    for (const a of ticks) { const u = t - a; if (u > 0 && u < 0.01) s += hp * Math.exp(-u / 0.0015) * 0.7; }
    const u = t - ticks[0]; if (u > 0) s += Math.sin(2 * Math.PI * f0 * (1 - u * 0.25) * u) * Math.exp(-u / 0.12) * 0.08;
    d[i] = s;
  }
}
function iceShatter(d, sr, variant) {
  const rnd = seeded(503 + variant * 41), parts = [];
  for (let k = 0; k < 7; k++) parts.push({ f: 2200 + rnd() * 4200, a: 0.1 + rnd() * 0.15, dec: 0.04 + rnd() * 0.12, at: rnd() * 0.02 });
  const bits = []; for (let k = 0; k < 16; k++) bits.push(0.05 + rnd() ** 1.4 * 0.5);
  let hp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1; hp = 0.8 * (hp + n - prev); prev = n;
    let s = hp * Math.exp(-t / 0.03) * 0.9;
    for (const p of parts) { const u = t - p.at; if (u > 0) s += Math.sin(2 * Math.PI * p.f * u) * Math.exp(-u / p.dec) * p.a; }
    for (const b of bits) { const u = t - b; if (u > 0 && u < 0.02) s += hp * Math.exp(-u / 0.003) * 0.35; }
    d[i] = softClip(s, 1.4);
  }
}
// A boot on the tile floor: the heel's hard click and the weight's dull thud, then the sole rolling down
// onto the toe (a softer slap) and a faint scuff of rubber. On a sofa's cushion (fabric): the weight sinking in,
// a muffled thump with no click, and a rustle of the cloth.
function softStep(d, sr, kind, rnd) {
  const toe = 0.035 + rnd() * 0.03, f = 85 + rnd() * 25;
  let lp = 0, hp = 0, prev = 0, bp = 0, bp2 = 0;
  const w = (2 * Math.PI * (kind === 'tile' ? 1400 : 2600)) / sr;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    lp += (n - lp) * (kind === 'tile' ? 0.12 : 0.03);
    hp = 0.75 * (hp + n - prev); prev = n;
    bp += w * (n - bp - 0.3 * bp2); bp2 += w * bp;
    let s;
    if (kind === 'tile') {
      const u = t - toe;
      s = hp * Math.exp(-t / 0.0012) * 0.8 // the heel's click
        + Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.022) * (t < 0.002 ? t / 0.002 : 1) * 0.9 // the thud
        + lp * Math.exp(-t / 0.014) * 0.7
        + (u > 0 ? (lp * 0.6 + hp * 0.25) * Math.exp(-u / 0.012) : 0) // the toe
        + bp2 * 0.004 * Math.exp(-Math.abs(t - toe - 0.03) / 0.02); // (the scuff)
    } else {
      s = Math.sin(2 * Math.PI * (f * 0.7) * t) * Math.exp(-t / 0.05) * (t < 0.008 ? t / 0.008 : 1) * 0.9
        + lp * Math.exp(-t / 0.06) * 1.6 * Math.min(1, t / 0.006)
        + bp2 * 0.003 * Math.sin(Math.PI * Math.min(1, t / 0.14)) ** 2;
    }
    d[i] = s * (t > 0.25 ? Math.max(0, 1 - (t - 0.25) / 0.05) : 1);
  }
}

// ---- movement foley ---------------------------------------------------------------------------------------
// Close, punchy and layered, the way a soldier on the move sounds close up: the boot (the heel's hard
// transient and the weight's thump, dropping in pitch), the cloth of the trousers and jacket brushing, and the
// gear on the vest and belt (pouches, straps, plates) thudding a moment after, and under it all a deep sub-bass
// of the weight. All made here; no samples.
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
// The gear bumping on the body: pouches, straps and the vest's plates thudding against it (dull, padded knocks
// that drop in pitch, no ring: nothing metal jingling).
function knocks(n, from, to, f0, f1, amp, rnd) {
  const out = [];
  for (let k = 0; k < n; k++) out.push({ at: from + rnd() ** 1.3 * (to - from), f: f0 + rnd() * (f1 - f0), a: amp * (0.4 + rnd() * 0.6), dec: 0.018 + rnd() * 0.02 });
  return out;
}
function knockAt(c, t) {
  const u = t - c.at;
  if (u < 0 || u > c.dec * 6) return 0;
  const f = c.f * (0.7 + 0.3 * Math.exp(-u / 0.008));
  return Math.sin(2 * Math.PI * f * u) * Math.exp(-u / c.dec) * Math.min(1, u / 0.0015) * c.a;
}
// A two-pole band-pass on noise, run sample by sample (cloth: a rustle in the middle of the range).
function bandNoise(w, q) {
  let b1 = 0, b2 = 0;
  return (n, wk = w) => { b1 += wk * (n - b1 * q - b2); b2 += wk * b1; return b1; };
}
// A footstep at a run (sprint: false) or the sprint: the surface under the boot (footstep(): the sand's grains,
// the boards' knock...), and over it the boot's punch, the toe slapping down, the cloth and the gear. On the
// sprint the weight comes down harder and quicker (heel and toe almost together), the cloth swings further and
// the gear jumps more.
function foleyStep(d, sr, kind, variant, sprint) {
  const rnd = seeded(211 + variant * 37 + kind.length * 13 + (sprint ? 997 : 0));
  const base = new Float32Array(d.length);
  footstep(base, sr, kind, variant);
  let pk = 0; for (let i = 0; i < base.length; i++) pk = Math.max(pk, Math.abs(base[i]));
  const soft = kind === 'fabric' || kind === 'grass';
  const hard = kind === 'tile' || kind === 'wood';
  const S = sprint ? 1 : 0;
  const toe = (sprint ? 0.018 : 0.038) + rnd() * 0.014;
  const f0 = (soft ? 150 : 210) + rnd() * 30, f1 = soft ? 70 : 88;
  const sole = bandNoise((2 * Math.PI * (soft ? 450 : 750 + rnd() * 200)) / sr, 0.8); // (the sole's smack: the mids)
  const gear = knocks(sprint ? 3 : 2, 0.025, sprint ? 0.14 : 0.11, 90, 200, sprint ? 0.35 : 0.22, rnd);
  const cloth = bandNoise((2 * Math.PI * (1500 + rnd() * 700)) / sr, 0.9);
  const subF = (soft ? 46 : 52) + rnd() * 6;
  let lp = 0, hp = 0, prev = 0, ph = 0, ps = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.06; hp = 0.8 * (hp + n - prev); prev = n;
    // The sub: the body's weight landing, felt more than heard.
    ps += (2 * Math.PI * subF * (1 + 0.6 * Math.exp(-t / 0.015))) / sr;
    const sub = Math.sin(ps) * Math.exp(-t / (0.07 + 0.02 * S)) * Math.min(1, t / 0.003) * (1.1 + 0.4 * S);
    // The weight: a thump falling in pitch (the punch).
    const f = f1 + (f0 - f1) * Math.exp(-t / 0.018);
    ph += (2 * Math.PI * f) / sr;
    let s = Math.sin(ph) * Math.exp(-t / (0.045 + 0.015 * S)) * Math.min(1, t / 0.0015) * (soft ? 0.7 : 0.75) * (1 + 0.3 * S);
    s += lp * Math.exp(-t / 0.02) * (0.6 + 0.2 * S);
    s += sole(n) * Math.exp(-t / (0.018 + 0.006 * S)) * Math.min(1, t / 0.001) * (soft ? 2.2 : 3.8) * (1 + 0.3 * S);
    // The heel's crack (on a hard floor: sharp) and the toe slapping down after it.
    if (!soft) s += hp * Math.exp(-t / 0.0015) * (hard ? 0.9 : 0.4);
    const u = t - toe;
    if (u > 0) s += (hp * (soft ? 0.15 : 0.45) + sole(n) * 2.6) * Math.exp(-u / (soft ? 0.02 : 0.009)) * (0.7 + 0.2 * S);
    // The surface itself.
    s += (pk > 0 ? base[i] / pk : 0) * (kind === 'tile' ? 0.35 : 0.75);
    s += sub;
    // Cloth brushing as the leg swings through and the jacket bounces.
    const ce = Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.005) / (0.14 + 0.04 * S))) ** 2;
    s += cloth(n) * ce * (0.45 + 0.35 * S);
    // The gear.
    for (const g of gear) s += knockAt(g, t);
    d[i] = softClip(s, 1.6) * (t > 0.25 ? Math.max(0, 1 - (t - 0.25) / 0.05) : 1);
  }
}
// Coming down from a jump or a fall: both boots slamming down a hair apart, a heavy low boom of the weight, the
// knees taking it (the cloth bunching), and all the gear clattering at once and settling.
function landHit(d, sr, variant) {
  const rnd = seeded(503 + variant * 41);
  const gear = knocks(6, 0.01, 0.28, 80, 200, 0.45, rnd);
  const cloth = bandNoise((2 * Math.PI * 1100) / sr, 0.8);
  const second = 0.008 + rnd() * 0.012;
  const sole = bandNoise((2 * Math.PI * 650) / sr, 0.8);
  let lp = 0, lp2 = 0, hp = 0, prev = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.05; lp2 += (n - lp2) * 0.012; hp = 0.8 * (hp + n - prev); prev = n;
    ph += (2 * Math.PI * (44 + 110 * Math.exp(-t / 0.025))) / sr;
    let s = Math.sin(ph) * Math.exp(-t / 0.13) * Math.min(1, t / 0.002) * 2.2; // (the boom)
    s += lp2 * Math.exp(-t / 0.08) * 2.5;
    const sn = sole(n);
    for (const at of [0, second]) { const u = t - at; if (u >= 0) s += (hp * 0.7 * Math.exp(-u / 0.002) + sn * 4.5 * Math.exp(-u / 0.025) + lp * 0.5 * Math.exp(-u / 0.022)); }
    const ce = Math.sin(Math.PI * Math.min(1, Math.max(0, t - 0.02) / 0.22)) ** 2;
    s += cloth(n) * ce * 0.8;
    for (const g of gear) s += knockAt(g, t);
    d[i] = softClip(s, 1.8) * (t > 0.45 ? Math.max(0, 1 - (t - 0.45) / 0.05) : 1);
  }
}
// The hands slapping down at the start of a roll (palms and sleeves: a flat smack, no ring).
function rollSlap(d, sr, variant) {
  const rnd = seeded(601 + variant * 19);
  const second = 0.01 + rnd() * 0.02;
  let lp = 0, hp = 0, prev = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.18; hp = 0.6 * (hp + n - prev); prev = n;
    let s = 0;
    for (const [at, a] of [[0, 1], [second, 0.7]]) { const u = t - at; if (u >= 0) s += (lp * 1.2 + hp * 0.4) * Math.exp(-u / 0.012) * a + Math.sin(2 * Math.PI * 180 * u) * Math.exp(-u / 0.015) * 0.5 * a; }
    d[i] = s;
  }
}
// The cloth sliding over the ground as the body goes round (a rough brushing that swells and fades).
function rollSlide(d, sr, variant) {
  const rnd = seeded(701 + variant * 23);
  const c1 = bandNoise((2 * Math.PI * 900) / sr, 0.6), c2 = bandNoise((2 * Math.PI * 2600) / sr, 0.9);
  const len = d.length / sr;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    const e = Math.sin(Math.PI * Math.min(1, t / len)) ** 1.5 * (0.75 + 0.25 * Math.sin(2 * Math.PI * 9 * t + variant));
    d[i] = (c1(n) * 0.6 + c2(n) * 0.35) * e;
  }
}

// A bullet into the room: the floor's tile cracks hard and now and then the round whines off it (a ricochet);
// the walls' plaster: a dull crack and grit falling; the TV unit's wood: a sharp knock and splinter; a sofa: a
// muffled thump into the cushion.
function hitOn(d, sr, kind, variant) {
  let lp = 0, hp = 0, prev = 0, ph = 0, seed = 21 + variant * 5 + kind.length * 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const ric = kind === 'floor' && variant === 1, grit = [];
  if (kind === 'wall') for (let k = 0; k < 30; k++) grit.push([0.02 + rnd() ** 1.4 * 0.2, 0.3 + rnd() * 0.7]);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    hp = 0.8 * (hp + n - prev); prev = n;
    let s = 0;
    if (kind === 'fabric') { lp += (n - lp) * 0.04; s = lp * Math.exp(-t / 0.03) * 2.2 * Math.min(1, t / 0.002) + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.035) * 0.6; }
    else {
      lp += (n - lp) * (kind === 'wood' ? 0.2 : 0.12);
      s = hp * Math.exp(-t / (kind === 'floor' ? 0.0025 : 0.0018)) * 1.2 + lp * Math.exp(-t / 0.02) * 0.9;
      if (kind === 'wood') s += (Math.sin(2 * Math.PI * (480 + variant * 60) * t) * 0.6 + Math.sin(2 * Math.PI * (1250 + variant * 90) * t) * 0.3) * Math.exp(-t / 0.03);
      if (kind === 'floor') s += Math.sin(2 * Math.PI * (2100 + variant * 300) * t) * Math.exp(-t / 0.01) * 0.4;
      for (const [gt, a] of grit) { const u = t - gt; if (u > 0 && u < 0.01) s += hp * Math.exp(-u / 0.0015) * a * 0.25; }
      if (ric && t > 0.01) { // the ricochet: a whine falling in pitch as it goes off
        const u = t - 0.01;
        ph += (2600 - 1500 * Math.min(1, u / 0.45)) / sr;
        s += Math.sin(2 * Math.PI * ph) * Math.sin(Math.PI * Math.min(1, u / 0.5)) * 0.35 * (0.8 + 0.2 * Math.sin(2 * Math.PI * 23 * u));
      }
    }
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

// The laser beam's hum while it's on (level 0-1): a low electric drone (two detuned saws, a little buzz) with a
// thin high whine over it that wavers, and a crackle of noise. Quiet until called.
let beam = null;
export function beamSound(level) {
  if (!ctx || ctx.state !== 'running') return;
  if (!beam) {
    if (!level) return;
    const gain = ctx.createGain(); gain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.8;
    for (const [f, v, type] of [[118, 0.16, 'sawtooth'], [119.6, 0.16, 'sawtooth'], [236, 0.06, 'square']]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const g = ctx.createGain(); g.gain.value = v; o.connect(g).connect(lp); o.start();
    }
    const whine = ctx.createOscillator(); whine.type = 'sine'; whine.frequency.value = 3100;
    const wob = ctx.createOscillator(); wob.frequency.value = 7; const wobG = ctx.createGain(); wobG.gain.value = 40;
    wob.connect(wobG).connect(whine.frequency); wob.start();
    const wg = ctx.createGain(); wg.gain.value = 0.05; whine.connect(wg).connect(gain); whine.start();
    const n = ctx.sampleRate, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() < 0.004 ? (Math.random() * 2 - 1) : (Math.random() * 2 - 1) * 0.08; // (crackle)
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1500;
    const ng = ctx.createGain(); ng.gain.value = 0.35; src.connect(hp).connect(ng).connect(gain); src.start();
    lp.connect(gain);
    gain.connect(master); gain.connect(reverbIn);
    beam = { gain };
  }
  beam.gain.gain.setTargetAtTime(level * 0.45, ctx.currentTime, level ? 0.02 : 0.05);
}

// A smoke grenade pouring out (fx/redSmoke.js): a loud hiss that settles, sputters and dies away over `dur`
// seconds; quieter and duller the further it is from the camera.
export function smokeHiss(pos, camera, dur) {
  if (!ctx || ctx.state !== 'running') return;
  const dist = camera ? camera.position.distanceTo(pos) : 8, att = 1 / (1 + dist * 0.08);
  const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0, b = 0; i < n; i++) { b = 0.6 * b + 0.4 * (Math.random() * 2 - 1); d[i] = b; } // (slightly softened noise)
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000 / (1 + dist * 0.05);
  const g = ctx.createGain(), t = ctx.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(0.5 * att, t + 0.06); // (the pop as it lights)
  g.gain.exponentialRampToValueAtTime(0.24 * att, t + 0.8);
  g.gain.setValueAtTime(0.24 * att, t + dur * 0.6);
  g.gain.linearRampToValueAtTime(0.0001, t + dur);
  bp.frequency.setValueAtTime(3200, t + dur * 0.6);
  bp.frequency.linearRampToValueAtTime(1800, t + dur); // (lower as it runs out)
  src.connect(bp).connect(lp).connect(g);
  g.connect(master);
  const send = ctx.createGain(); send.gain.value = 0.3; g.connect(send).connect(reverbIn);
  src.start(t);
  src.stop(t + dur + 0.1);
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

// The wind round the snow mountains (level 0-1: near them, more the higher you are): low noise through a slowly
// wandering band-pass, gusting; and the zip-line's whirr (speed 0-1: the trolley's wheels on the cable).
let mtn = null;
export function mountainSound(wind, zip = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (!mtn) {
    if (!wind && !zip) return;
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    const wg = ctx.createGain(); wg.gain.value = 0;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
    src().connect(bp).connect(wg).connect(master);
    const zg = ctx.createGain(); zg.gain.value = 0;
    const zb = ctx.createBiquadFilter(); zb.type = 'bandpass'; zb.frequency.value = 1500; zb.Q.value = 3;
    src().connect(zb).connect(zg).connect(master);
    const hum = ctx.createOscillator(); hum.type = 'sawtooth'; hum.frequency.value = 120; const hg = ctx.createGain(); hg.gain.value = 0.25; hum.connect(hg).connect(zb); hum.start();
    mtn = { wg, bp, zg, zb, hum, t: 0 };
  }
  const t = ctx.currentTime, gust = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
  mtn.wg.gain.setTargetAtTime(wind * 0.22 * gust, t, 0.4);
  mtn.bp.frequency.setTargetAtTime(300 + wind * 500 * gust, t, 0.5);
  mtn.zg.gain.setTargetAtTime(zip * 0.18, t, 0.08);
  mtn.zb.frequency.setTargetAtTime(900 + zip * 1600, t, 0.1);
  mtn.hum.frequency.setTargetAtTime(80 + zip * 160, t, 0.1);
}

// The forest in the room's front corner (world/roomForest.js): leaves rustling in the wind (a soft, airy hiss that
// swells and falls with the gusts) and birds now and then, a short call of two to five chirps, each a quick
// whistled sweep; both as loud as you are far in among the trees (level 0..1). moving: 0..1, you pushing
// through the grass (a brushing swish under the rustle).
let fst = null;
export function forestSound(level, moving = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (!fst) {
    if (!level) return;
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, Math.random() * 2); return s; };
    const rg = ctx.createGain(); rg.gain.value = 0;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1800;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6500;
    src().connect(hp).connect(lp).connect(rg).connect(master);
    const bg = ctx.createGain(); bg.gain.value = 0;
    const bb = ctx.createBiquadFilter(); bb.type = 'bandpass'; bb.frequency.value = 2600; bb.Q.value = 0.8;
    src().connect(bb).connect(bg).connect(master);
    const birds = ctx.createGain(); birds.gain.value = 0; birds.connect(master); birds.connect(reverbIn);
    fst = { rg, bg, birds, next: ctx.currentTime + 1 + Math.random() * 3 };
  }
  const t = ctx.currentTime, gust = 0.6 + 0.4 * Math.sin(t * 0.5) * Math.sin(t * 0.17 + 2);
  fst.rg.gain.setTargetAtTime(level * 0.05 * gust, t, 0.5);
  fst.bg.gain.setTargetAtTime(moving * level * 0.12, t, 0.08);
  fst.birds.gain.setTargetAtTime(level * 0.09, t, 0.5);
  if (level > 0.05 && t > fst.next) {
    // A call: from somewhere off to one side, a few chirps of one bird's own pitch and sweep.
    fst.next = t + 2.5 + Math.random() * 6;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null, out = pan ?? fst.birds;
    if (pan) { pan.pan.value = Math.random() * 1.6 - 0.8; pan.connect(fst.birds); }
    const f0 = 2600 + Math.random() * 2200, up = Math.random() < 0.5, n = 2 + Math.floor(Math.random() * 4), gap = 0.08 + Math.random() * 0.1;
    for (let k = 0; k < n; k++) {
      const at = t + 0.05 + k * gap, len = 0.05 + Math.random() * 0.05;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f0 * (up ? 0.8 : 1.25), at);
      o.frequency.exponentialRampToValueAtTime(f0 * (up ? 1.25 : 0.8), at + len);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.5, at + 0.008); g.gain.exponentialRampToValueAtTime(0.001, at + len);
      o.connect(g).connect(out); o.start(at); o.stop(at + len + 0.02);
    }
  }
}
