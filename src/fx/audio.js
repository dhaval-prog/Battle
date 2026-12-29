// Game sounds, synthesized in code (no sound files to download): the guns, explosion, brass casings, bullet
// hits and footsteps. The match is played in a room, so everything goes through a room's reverb (ROOM: hard
// early reflections off the walls and tile floor, a dense tail damped by the sofas and curtains) and a short
// slap back off the far wall, not an open field's long echo. Sounds further away are quieter, more reverberant
// and arrive a little later (speed of sound).
const SOUND_SPEED = 343;

let ctx = null;
let master = null, reverbIn = null, echoIn = null, deafLp = null, deafGain = null, rawOut = null, encLp = null, roomRv = null, roomSlap = null;
let encPk = null, roomSlapDelay = null, roomSlapFb = null, encK = 0, under = 0; // (the gutter's rooms: setRoomTone)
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
  // Deafened by a blast close by (deafen()): everything but the ringing goes through a low-pass that closes
  // down and opens up again, and a little quieter.
  deafLp = ctx.createBiquadFilter();
  deafLp.type = 'lowpass';
  deafLp.frequency.value = 20000;
  deafGain = ctx.createGain();
  // Down the sofa's gutter (setEnclosed()): a little of the top gone, the walls ringing (more reverb and echo).
  encLp = ctx.createBiquadFilter(); encLp.type = 'lowpass'; encLp.frequency.value = 20000;
  master.connect(encLp).connect(deafLp).connect(deafGain).connect(comp).connect(ctx.destination);
  rawOut = ctx.createGain(); // (the ringing in the ears: past the muffle)
  rawOut.gain.value = 0.9;
  rawOut.connect(comp);

  // The room's reverb.
  const conv = ctx.createConvolver();
  conv.buffer = roomImpulse();
  reverbIn = ctx.createGain();
  const rlp = ctx.createBiquadFilter();
  rlp.type = 'lowpass';
  rlp.frequency.value = ROOM.damp;
  const rv = ctx.createGain();
  rv.gain.value = ROOM.wet;
  reverbIn.connect(conv).connect(rlp).connect(rv).connect(master); roomRv = rv;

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
  echoIn.connect(delay).connect(lp).connect(out).connect(master); roomSlap = out;
  lp.connect(fb).connect(delay);
  roomSlapDelay = delay; roomSlapFb = fb;
  // (the gutter's rooms: a resonance for inside the big pipe, set by setRoomTone; flat elsewhere)
  encPk = ctx.createBiquadFilter(); encPk.type = 'peaking'; encPk.frequency.value = 1150; encPk.Q.value = 5; encPk.gain.value = 0;
  encLp.disconnect(); encLp.connect(encPk).connect(deafLp);
  // The gutter's extra sounds (world/sofaExtras.js): the flood siren's long wail; a spray can's rattle and hiss;
  // the breaker's heavy clunk; a hand wheel's ratchet; a rat swarm's scrabble; bits of brick plopping into water.
  buffers.siren = make(3.2, (d, sr) => { let ph = 0, ph2 = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, u = (t % 3.2) / 3.2, f = 380 + 520 * Math.sin(u * Math.PI); ph += 2 * Math.PI * f / sr; ph2 += 2 * Math.PI * f * 1.5 / sr; const env = Math.min(1, t / 0.25, (3.2 - t) / 0.3);
    d[j] = env * (0.5 * Math.tanh(2.5 * Math.sin(ph)) + 0.15 * Math.sin(ph2)) * 0.6; } });
  buffers.spray = make(0.9, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.6 * (x - y); const rattle = t < 0.22 ? (Math.sin(t * 2 * Math.PI * 14) > 0.85 ? 1 : 0) * Math.exp(-((t * 60) % 4)) : 0;
    const hissE = t > 0.25 ? Math.min(1, (t - 0.25) / 0.04) * Math.min(1, (0.9 - t) / 0.1) : 0; d[j] = (x - y) * 0.35 * hissE + rattle * (Math.random() * 2 - 1) * 0.5; } });
  buffers.breaker = make(1.1, (d, sr) => { metal(d, sr, [[0, 1, 140], [0.004, 0.7, 420], [0.01, 0.4, 1300]], 60, 0.18); for (let j = 0; j < d.length; j++) { const t = j / sr; d[j] += (t < 0.5 ? 0.12 * Math.sin(2 * Math.PI * 100 * t) * (1 - t / 0.5) : 0); } });
  buffers.creak = [0, 1].map((i) => make(0.9, (d, sr) => { let ph = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, tick = (t * (9 + i * 2)) % 1 < 0.06 ? 1 : 0, f = 180 + 60 * Math.sin(t * 7 + i); ph += 2 * Math.PI * f / sr;
    d[j] = (0.25 * Math.sign(Math.sin(ph)) * (0.5 + 0.5 * Math.sin(t * 31)) * Math.exp(-t * 1.5) + tick * (Math.random() * 2 - 1) * 0.6) * Math.min(1, (0.9 - t) / 0.1); } }));
  buffers.scrabble = make(2.4, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.5 * (x - y); const claws = Math.random() < 0.004 ? 1 : 0;
    const env = Math.min(1, t / 0.2, (2.4 - t) / 0.6); d[j] = env * ((x - y) * 0.12 * (0.6 + 0.4 * Math.sin(t * 40)) + claws * 0.6); } });
  buffers.plop = [0, 1, 2].map((i) => make(0.4, (d, sr) => { let ph = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, f = (500 + i * 120) * (1 + 1.5 * Math.exp(-t * 30)); ph += 2 * Math.PI * f / sr; d[j] = 0.4 * Math.sin(ph) * Math.exp(-t * 14) + (Math.random() * 2 - 1) * 0.08 * Math.exp(-t * 25); } }));

  buffers.gun = [0, 1, 2, 3].map((i) => make(0.4, (d, sr) => tommyShot(d, sr, i))); // (the Tommy gun's, the soldiers' too)
  buffers.pistol = [0, 1, 2].map((i) => make(0.35, (d, sr) => pistolShot(d, sr, i)));
  buffers.boom = make(4, explosion);
  // A grenade close by: a sharp crack with a thump you feel; far off: a low rolling rumble (fx/explosion.js);
  // after it, bits of what it threw up pattering down. Ears ringing after a blast close by (deafen).
  buffers.boomNear = [0, 1].map((i) => make(1.2, (d, sr) => blastCrack(d, sr, i)));
  buffers.boomFar = [0, 1].map((i) => make(3.5, (d, sr) => blastRumble(d, sr, i)));
  buffers.debris = [0, 1, 2].map((i) => make(2.2, (d, sr) => debrisPatter(d, sr, i)));
  buffers.ring = make(4, earRing);
  // Grenade handling: the pin pulled, the throw's whoosh, a smoke canister bouncing.
  buffers.pinPull = make(0.35, (d, sr) => { metal(d, sr, [[0, 0.5, 3600], [0.09, 0.9, 2700], [0.11, 0.5, 4800]], 0, 0.02); hiss(d, sr, 0.02, 0.07, 0.15, 3000); });
  buffers.whoosh = [0, 1].map((i) => make(0.5, (d, sr) => whoosh(d, sr, i)));
  // Melee (player/melee.js): a fast swish of the swing; a punch landing (a deep smack and the cloth); the stock of
  // the gun landing (a hard woody thunk); a finishing crack; a knock on wood, a thump into something soft.
  buffers.swish = [0, 1, 2].map((i) => make(0.28, (d, sr) => swish(d, sr, i)));
  buffers.punchHit = [0, 1, 2].map((i) => make(0.35, (d, sr) => smack(d, sr, i, false)));
  buffers.buttHit = [0, 1, 2].map((i) => make(0.4, (d, sr) => smack(d, sr, i, true)));
  buffers.boneCrack = [0, 1].map((i) => make(0.3, (d, sr) => boneCrack(d, sr, i)));
  buffers.knockWood = [0, 1].map((i) => make(0.3, (d, sr) => knock(d, sr, i)));
  buffers.nadeBounce = [0, 1, 2].map((i) => make(0.35, (d, sr) => metal(d, sr, [[0, 1, 900 + i * 170], [0.008, 0.5, 2100 + i * 200]], 120 + i * 15, 0.06)));
  buffers.tink = [0, 1, 2, 3, 4].map((i) => make(0.25, (d, sr) => tink(d, sr, i)));
  buffers.hit = [0, 1, 2].map(() => make(0.15, impact));
  // A bullet into each of the room's surfaces (fx/impacts.js kinds).
  for (const kind of ['floor', 'wall', 'wood', 'fabric']) buffers['hit_' + kind] = [0, 1, 2].map((i) => make(kind === 'floor' ? 0.6 : 0.3, (d, sr) => hitOn(d, sr, kind, i)));
  buffers.click = make(0.12, aimClick);
  buffers.mark = make(0.09, hitTick);
  // A shot landing (main.js hitMark): a meaty body thud, a bright ping for a head shot, a heavy crunch with a bass
  // thump for a kill; a bullet into metal (the containers, lamps, the tank): a ricochet ping.
  buffers.hitBody = [0, 1, 2].map((i) => make(0.18, (d, sr) => bodyThud(d, sr, i)));
  buffers.hitHead = [0, 1].map((i) => make(0.45, (d, sr) => headPing(d, sr, i)));
  buffers.killHit = [0, 1].map((i) => make(0.6, (d, sr) => killCrunch(d, sr, i)));
  buffers.hitLimb = [0, 1, 2].map((i) => make(0.14, (d, sr) => limbSlap(d, sr, i)));
  buffers.killConfirm = make(0.42, killChime);
  buffers.hurt = [0, 1].map((i) => make(0.3, (d, sr) => hurtThump(d, sr, i)));
  buffers.hit_metal = [0, 1, 2].map((i) => make(0.5, (d, sr) => metalPing(d, sr, i)));
  // A bullet going past close by: its supersonic crack and the whiz of it (near misses).
  buffers.whiz = [0, 1, 2].map((i) => make(0.35, (d, sr) => whiz(d, sr, i)));
  // The trigger on an empty gun (dry fire), and the action's click on the last rounds of a magazine.
  buffers.dryFire = make(0.12, (d, sr) => metal(d, sr, [[0, 0.9, 3400], [0.018, 0.5, 2100]], 0, 0.012));
  buffers.lowAmmo = make(0.08, (d, sr) => metal(d, sr, [[0, 0.7, 4200]], 0, 0.01));
  buffers.rackBack = make(0.16, (d, sr) => rack(d, sr, 0));
  buffers.rackFwd = make(0.14, (d, sr) => rack(d, sr, 1));
  // Reloads (weapons/gunAnim.js): the Thompson's drum out, in, and dropped; the pistol's slide and cells; the
  // power-up; and a gun drawn (picked up or changed to).
  buffers.magOut = make(0.32, (d, sr) => metal(d, sr, [[0, 0.5, 2600], [0.05, 0.25, 0, 0.16], [0.21, 0.9, 1900]]));
  buffers.magIn = make(0.28, (d, sr) => metal(d, sr, [[0, 0.3, 0, 0.06], [0.07, 1, 1500], [0.085, 0.8, 3100]], 140));
  buffers.magDrop = [0, 1].map((i) => make(0.35, (d, sr) => metal(d, sr, [[0, 1, 700 + i * 160], [0.05 + i * 0.02, 0.35, 900]], 90, 0.04)));
  buffers.slideBack = make(0.2, (d, sr) => metal(d, sr, [[0, 0.4, 0, 0.07], [0.07, 0.9, 2800]]));
  // an AC unit shorting out (world/townBreak.js zap): crackling bursts of noise over a 100 Hz mains buzz, fading
  buffers.shortOut = make(0.8, (d, sr) => { let burst = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, fade = Math.max(0, 1 - t / 0.8); if (Math.random() < 0.0016) burst = 0.012 + Math.random() * 0.03; const on = burst > 0 ? 1 : 0; burst -= 1 / sr; d[i] += fade * (on * (Math.random() * 2 - 1) * 0.8 + Math.sin(t * Math.PI * 200) * 0.12 * (0.5 + 0.5 * Math.sign(Math.sin(t * Math.PI * 200 * 3)))); } });
  // Inside the sofa (world/sofaInterior.js): a steel spring struck (a ringing twang that wobbles in pitch), one
  // creaking under weight, fabric brushed, a phone buzzing on the floor.
  // The gutter in the sofa (world/sofaInterior.js): water, drips, pipes, rats, the sluice's klaxon and surge, a rumble.
  buffers.splash = [0, 1, 2].map((i) => make(0.6, (d, sr) => { const r = seeded(71 + i * 13); waterStep(d, sr, r); for (let k = 0; k < 6; k++) { const at = 0.05 + r() * 0.3, f = 900 + r() * 1400; for (let j = Math.floor(at * sr); j < d.length; j++) { const t = j / sr - at; if (t > 0.05) break; d[j] += Math.sin(2 * Math.PI * f * (1 + t * 8) * t) * Math.exp(-t * 70) * 0.18; } } }));
  buffers.drip = [0, 1, 2, 3].map((i) => make(0.5, (d, sr) => { const f0 = 1300 + i * 330; let ph = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, f = f0 * (1 + 1.2 * Math.exp(-t * 60)); ph += 2 * Math.PI * f / sr; d[j] += Math.sin(ph) * Math.exp(-t * 26) * 0.5 + (t > 0.12 ? Math.sin(ph * 0.98) * Math.exp(-(t - 0.12) * 30) * 0.12 : 0); } }));
  buffers.pipeHiss = make(1.6, (d, sr) => { let y = 0, z = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.6 * (x - y); z += 0.04 * (x - z); const env = Math.min(1, t / 0.05) * Math.min(1, (1.6 - t) / 0.2); d[j] += ((x - y) * 0.35 + z * 0.9) * env * (0.85 + 0.15 * Math.sin(t * 23)); } });
  buffers.ratSqueak = [0, 1, 2].map((i) => make(0.35, (d, sr) => { let ph = 0; const n = 1 + i % 2; for (let j = 0; j < d.length; j++) { const t = j / sr, seg = (t * n / 0.3) % 1, f = 3200 + i * 400 + 900 * Math.sin(Math.PI * seg); ph += 2 * Math.PI * f / sr; d[j] += Math.sin(ph) * Math.sin(Math.PI * seg) * (t < 0.3 ? 0.35 : 0) * (0.8 + 0.2 * Math.sin(t * 380)); } }));
  buffers.klaxon = make(1.4, (d, sr) => { let ph = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, on = (t % 0.7) < 0.5 ? 1 : 0, f = (t % 0.7) < 0.25 ? 440 : 370; ph += 2 * Math.PI * f / sr; d[j] += on * 0.32 * (Math.sign(Math.sin(ph)) * 0.6 + Math.sin(ph * 2) * 0.4); } });
  buffers.surge = make(3.5, (d, sr) => { let y = 0, z = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.08 * (x - y); z += 0.012 * (x - z); const env = Math.min(1, t / 0.6) * Math.min(1, (3.5 - t) / 1.4); d[j] += (y * 1.8 + z * 4) * env * (0.8 + 0.2 * Math.sin(t * 7)); } });
  buffers.rumble = make(2.5, (d, sr) => { let z = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; z += 0.006 * (x - z); d[j] += z * 9 * Math.sin(Math.PI * t / 2.5) + Math.sin(2 * Math.PI * 38 * t) * 0.12 * Math.sin(Math.PI * t / 2.5); } });
  // a pipe knocked or shot: a low ringing clang that hangs in the tube; thunder heard through the drain grates;
  // the hideout's little radio: a cheerful lo-fi loop (plucked chords, a bass, brushed hats), crackly and band-limited.
  buffers.clang = [0, 1].map((i) => make(1.6, (d, sr) => metal(d, sr, [[0, 1, 210 + i * 40], [0.002, 0.6, 590 + i * 70], [0.004, 0.35, 1130 + i * 90]], 120, 0.5)));
  // (the forest's own: world/forestLife.js) a woodpecker's run of knocks, wings bursting up, a tin can rattle on
  // a tripwire, a net trap snapping shut, a trunk's slow creak in the wind, a log swinging past, fire catching.
  buffers.woodpecker = [0, 1].map((i) => make(0.9, (d, sr) => { const n = 9 + i * 4, gap = 0.045 + i * 0.012; for (let k = 0; k < n; k++) { const at = 0.02 + k * gap, a = 0.55 * (1 - k / (n + 4)); for (let j = Math.floor(at * sr); j < Math.min(d.length, Math.floor((at + 0.03) * sr)); j++) { const t = j / sr - at; d[j] += (Math.sin(2 * Math.PI * (1250 + i * 180) * t) * 0.6 + (Math.random() * 2 - 1) * 0.4) * Math.exp(-t * 160) * a; } } }));
  buffers.flap = [0, 1].map((i) => make(1.1, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.25 * (x - y); const beat = Math.pow(Math.max(0, Math.sin(t * (38 + i * 9))), 6); d[j] = y * beat * 1.4 * Math.exp(-t * 2.2); } }));
  buffers.tincan = [0, 1].map((i) => make(0.8, (d, sr) => { for (let k = 0; k < 7; k++) { const at = k * (0.07 + 0.03 * Math.random()), f = 1900 + Math.random() * 1500 + i * 200; for (let j = Math.floor(at * sr); j < d.length; j++) { const t = j / sr - at; if (t > 0.25) break; d[j] += (Math.sin(2 * Math.PI * f * t) + 0.6 * Math.sin(2 * Math.PI * f * 2.76 * t)) * Math.exp(-t * 26) * 0.16; } } }));
  buffers.netSnap = make(0.7, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.3 * (x - y); d[j] = (x * 0.7 * Math.exp(-t * 60) + y * 0.8 * Math.exp(-t * 6) * (0.6 + 0.4 * Math.sin(t * 90))) * 0.7 + Math.sin(2 * Math.PI * 110 * t) * Math.exp(-t * 9) * 0.3; } });
  buffers.trunkCreak = [0, 1].map((i) => make(1.6, (d, sr) => { let ph = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, f = 70 + i * 25 + 18 * Math.sin(t * 2.3 + i); ph += 2 * Math.PI * f / sr; const grain = (t * (31 + i * 7)) % 1 < 0.25 ? 1 : 0.35; d[j] = (Math.sin(ph) + 0.4 * Math.sin(ph * 2.02)) * grain * Math.sin(Math.PI * t / 1.6) * 0.32; } }));
  buffers.logSwing = make(1.2, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += (0.05 + 0.3 * Math.exp(-Math.pow((t - 0.5) / 0.18, 2))) * (x - y); d[j] = y * 1.6 * Math.exp(-Math.pow((t - 0.5) / 0.3, 2)); } });
  buffers.ignite = make(1.4, (d, sr) => { let y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; y += 0.04 * (x - y); d[j] = y * 3 * Math.min(1, t / 0.3) * Math.exp(-t * 1.2) + (Math.random() < 0.002 ? (Math.random() - 0.5) * 1.4 : 0); } });
  buffers.thunder = make(4.5, (d, sr) => { let z = 0, y = 0; for (let j = 0; j < d.length; j++) { const t = j / sr, x = Math.random() * 2 - 1; z += 0.004 * (x - z); y += 0.05 * (x - y); const env = Math.min(1, t / 0.08) * Math.exp(-t * 0.9) * (1 + 0.6 * Math.sin(t * 7) * Math.exp(-t)); d[j] += (z * 14 + y * 0.6 * Math.exp(-t * 3)) * env; } });
  buffers.radio = make(6.4, (d, sr) => { const bpm = 100, beat = 60 / bpm, chords = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]], bass = [130.8, 110, 87.3, 98];
    for (let b = 0; b < 16; b++) { const t0 = b * beat * 0.66 + (b % 2) * 0.02, c = chords[Math.floor(b / 4) % 4];
      for (const f of c) for (let j = Math.floor(t0 * sr); j < Math.min(d.length, Math.floor((t0 + 0.6) * sr)); j++) { const t = j / sr - t0; d[j] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 6) * 0.09 * (b % 2 ? 0.7 : 1); }
      if (b % 2 === 0) { const f = bass[Math.floor(b / 4) % 4]; for (let j = Math.floor(t0 * sr); j < Math.min(d.length, Math.floor((t0 + 0.5) * sr)); j++) { const t = j / sr - t0; d[j] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 4) * 0.22; } }
      for (let j = Math.floor((t0 + beat * 0.33) * sr); j < Math.min(d.length, Math.floor((t0 + beat * 0.33 + 0.05) * sr)); j++) d[j] += (Math.random() * 2 - 1) * 0.05 * Math.exp(-(j / sr - t0 - beat * 0.33) * 60); }
    let y = 0, prev = 0; for (let j = 0; j < d.length; j++) { y += 0.35 * (d[j] - y); const hp = y - prev * 0.97; prev = y; d[j] = Math.tanh(hp * 2.2) * 0.5 + (Math.random() < 0.0008 ? (Math.random() * 2 - 1) * 0.3 : 0) + (Math.random() * 2 - 1) * 0.012; } });
  buffers.cellOut = make(0.4, (d, sr) => { metal(d, sr, [[0, 0.7, 2400]]); zap(d, sr, 0.02, 0.3, 1400, 300, 0.35); });
  buffers.cellIn = make(0.45, (d, sr) => { metal(d, sr, [[0, 1, 2900], [0.015, 0.6, 1700]], 120); zap(d, sr, 0.05, 0.38, 300, 1500, 0.3); });
  buffers.powerUp = make(0.7, (d, sr) => zap(d, sr, 0, 0.65, 180, 1400, 1));
  buffers.draw = make(0.4, (d, sr) => { hiss(d, sr, 0, 0.22, 0.35, 900); metal(d, sr, [[0.2, 0.8, 2300], [0.23, 0.4, 1400]], 0); });
  // The sniper (main.js GUNS): its heavy supersonic crack and long roll; and its reload: a bolt worked.
  buffers.sniper = [0, 1].map((i) => make(2.6, (d, sr) => sniperShot(d, sr, i)));
  buffers.boltUp = make(0.3, (d, sr) => metal(d, sr, [[0, 0.7, 2200], [0.05, 0.35, 0, 0.1], [0.16, 0.9, 1700]], 120));
  buffers.boltDown = make(0.25, (d, sr) => metal(d, sr, [[0, 0.4, 0, 0.07], [0.08, 1, 2500], [0.1, 0.6, 1300]], 110));
  // The pump shotgun: a big 12-gauge boom; its reload: shells pushed into the tube, the pump racked (rackBack, rackFwd).
  buffers.shotgun = [0, 1].map((i) => make(1.6, (d, sr) => shotgunShot(d, sr, i)));
  buffers.breakOpen = make(0.25, (d, sr) => metal(d, sr, [[0, 0.8, 1900], [0.04, 0.5, 2700]], 110));
  buffers.shellPop = make(0.3, (d, sr) => { metal(d, sr, [[0, 0.5, 3200]], 60); zap(d, sr, 0, 0.12, 900, 2200, 0.25); });
  buffers.shellIn = make(0.2, (d, sr) => metal(d, sr, [[0, 0.3, 0, 0.05], [0.05, 0.9, 2100]], 120));
  buffers.snapShut = make(0.3, (d, sr) => metal(d, sr, [[0, 1, 1500], [0.012, 0.8, 2800]], 160));
  // The Toastanator (main.js GUNS.toaster): each shot a spring's chunk, a hollow pop and the slice whooshing out
  // over a crackle of flame; the lever's ding back up after a burst; its overheat (an angry electric buzz, sparks
  // crackling, a whistle of steam); a slice landing (a crunchy thwack); and its reload: a slice slid into the top
  // slot, the lever pressed down, the core humming up.
  buffers.toaster = [0, 1, 2].map((i) => make(0.5, (d, sr) => toasterShot(d, sr, i)));
  buffers.toastDing = make(0.9, (d, sr) => { metal(d, sr, [[0, 0.25, 0, 0.03]]); bell(d, sr, 0.02, 2650, 0.8, 0.7); });
  buffers.toastJam = make(1.8, (d, sr) => toastJam(d, sr));
  buffers.toastHit = [0, 1, 2].map((i) => make(0.3, (d, sr) => toastHit(d, sr, i)));
  buffers.toastIn = make(0.35, (d, sr) => { hiss(d, sr, 0, 0.16, 0.5, 1800); metal(d, sr, [[0.17, 0.6, 1300]], 110, 0.02); });
  buffers.leverDown = make(0.45, (d, sr) => { metal(d, sr, [[0, 0.3, 0, 0.08], [0.09, 1, 1700], [0.1, 0.7, 900]], 120, 0.05); });
  // Its overheat warning (two quick beeps), a breath blown across the slot (inspect), a slice smacking a wall (a
  // drier, crunchier crack than on a body: crumbs shattering), and the crusts tipped out (dry little taps).
  buffers.toastBeep = make(0.32, (d, sr) => { for (const [t0, f] of [[0, 2350], [0.15, 2350]]) for (let i = Math.floor(t0 * sr); i < Math.min(d.length, (t0 + 0.09) * sr); i++) { const t = i / sr - t0; d[i] += Math.sign(Math.sin(2 * Math.PI * f * t)) * 0.22 * Math.min(1, t / 0.004) * Math.min(1, (0.09 - t) / 0.01); } });
  buffers.toastBlow = make(0.5, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; lp += (noise() - lp) * 0.12; d[i] = lp * Math.sin(Math.PI * Math.min(1, t / 0.45)) ** 1.5 * 1.6; } });
  buffers.toastWall = [0, 1].map((v) => make(0.25, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; lp += (noise() - lp) * 0.6; const cr = Math.random() < 0.05 * Math.exp(-t / 0.05) ? noise() * 1.4 : 0; d[i] = (lp * 0.8 * Math.exp(-t / 0.018) + cr * Math.exp(-t / 0.08)) * (1 + v * 0.2); } }));
  buffers.crusts = make(0.6, (d, sr) => { for (let k = 0; k < 7; k++) { const t0 = 0.03 + k * 0.07 + Math.random() * 0.04, f = 900 + Math.random() * 1300; for (let i = Math.floor(t0 * sr); i < Math.min(d.length, (t0 + 0.04) * sr); i++) { const t = i / sr - t0; d[i] += (noise() * 0.5 + Math.sin(2 * Math.PI * f * t) * 0.5) * Math.exp(-t / 0.008) * (0.5 - k * 0.04); } } });
  buffers.toastHum = make(0.8, (d, sr) => { zap(d, sr, 0, 0.75, 90, 220, 0.7); hiss(d, sr, 0.2, 0.5, 0.15, 3000); });
  // The sticky grenade: its LED's sharp electronic beep, and the wet slap of it sticking.
  buffers.beep = make(0.09, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.min(1, t / 0.003) * Math.min(1, (0.09 - t) / 0.01); d[i] = (Math.sign(Math.sin(2 * Math.PI * 2900 * t)) * 0.25 + Math.sin(2 * Math.PI * 2900 * t) * 0.35) * e; } });
  buffers.stickSlap = make(0.22, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; lp += (noise() - lp) * 0.18; d[i] = lp * Math.exp(-t / 0.03) * 2.2 + Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t / 0.04) * 0.6; } });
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
  for (const kind of ['sand', 'needles', 'grass', 'wood', 'tile', 'fabric', 'snow', 'concrete', 'asphalt', 'slab', 'grate', 'puddle', 'water', 'metal']) {
    buffers['step_' + kind] = [0, 1, 2, 3].map((i) => make(0.3, (d, sr) => footstep(d, sr, kind, i)));
    buffers['run_' + kind] = [0, 1, 2, 3, 4].map((i) => make(0.3, (d, sr) => foleyStep(d, sr, kind, i, false)));
    buffers['sprint_' + kind] = [0, 1, 2, 3, 4].map((i) => make(0.3, (d, sr) => foleyStep(d, sr, kind, i, true)));
  }
  // Treading on what a grenade blew out of the furniture: foam crumbs squashing, or splinters cracking.
  for (const kind of ['fabric', 'wood']) buffers['crunch_' + kind] = [0, 1, 2].map((i) => make(0.25, (d, sr) => crunch(d, sr, kind, i)));
  // The rooms' loose things knocked over, landing, rolling (by what they're made of), glass and china smashing, and
  // the rooms' own sounds: a fridge humming, a clock ticking, a tap dripping.
  for (const mat of ['wood', 'glass', 'ceramic', 'metal', 'paper', 'plastic', 'fabric']) buffers['prop_' + mat] = [0, 1, 2].map((i) => make(0.35, (d, sr) => propHit(d, sr, mat, i)));
  buffers.glassBreak = [0, 1].map((i) => make(0.7, (d, sr) => smash(d, sr, true, i)));
  buffers.chinaBreak = [0, 1].map((i) => make(0.5, (d, sr) => smash(d, sr, false, i)));
  buffers.spray = make(2.2, (d, sr) => { let lp = 0, hp = 0, pv = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, n = noise(); lp += (n - lp) * 0.35; hp = 0.8 * (hp + lp - pv); pv = lp; const e = Math.min(1, t / 0.03) * (t > 1.8 ? Math.max(0, 1 - (t - 1.8) / 0.4) : 1); d[i] = (hp * 0.9 + (t < 0.02 ? noise() * 0.8 : 0)) * e * (0.85 + 0.15 * Math.sin(t * 37)); } }); // (a burst pipe: a hiss of water)
  // The street's own sounds (main.js streetAmbience): a lit sign's buzz, the far-off traffic past the town, birds on
  // the wires, a splash where a shot hits a puddle
  buffers.signBuzz = make(1.2, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.min(1, t / 0.1, (1.2 - t) / 0.1), w = (t * 120) % 1; d[i] = ((w < 0.5 ? 1 : -1) * 0.25 + Math.sin(2 * Math.PI * 240 * t) * 0.3 + noise() * 0.05) * e * 0.5; } });
  buffers.traffic = make(4, (d, sr) => { let lp = 0, lp2 = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, n = noise(); lp += (n - lp) * 0.01; lp2 += (lp - lp2) * 0.05; const swell = 0.6 + 0.4 * Math.sin(Math.PI * t / 4) + 0.25 * Math.sin(t * 2.1); d[i] = lp2 * 9 * swell * Math.min(1, t / 0.5, (4 - t) / 0.5); } });
  buffers.chirp = [0, 1, 2].map((v) => make(0.5, (d, sr) => { const notes = [[0, 0.06, 3800, 4600], [0.09, 0.05, 4200, 3600], [0.17, 0.07, 3500, 5000], [0.3, 0.04, 4800, 4300]].slice(0, 2 + v); for (const [t0, len, f0, f1] of notes) { let ph = 0; for (let i = Math.floor(t0 * sr); i < Math.min(d.length, (t0 + len) * sr); i++) { const k = (i / sr - t0) / len; ph += (2 * Math.PI * (f0 + (f1 - f0) * k) * (1 + v * 0.05)) / sr; d[i] += Math.sin(ph) * Math.sin(Math.PI * k) * 0.4; } } }));
  buffers.splash = [0, 1].map((v) => make(0.4, (d, sr) => { let lp = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, n = noise(); lp += (n - lp) * 0.4; d[i] = (lp + n * 0.3) * Math.exp(-t / 0.07) * 0.8 + Math.sin(2 * Math.PI * (700 + v * 200) * (1 + t * 10) * t) * 0.2 * Math.exp(-t / 0.05); } }));
  buffers.fridgeHum = make(1.6, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.min(1, t / 0.2, (1.6 - t) / 0.2); d[i] = (Math.sin(2 * Math.PI * 100 * t) * 0.5 + Math.sin(2 * Math.PI * 200 * t) * 0.25 + Math.sin(2 * Math.PI * 300 * t) * 0.1 + noise() * 0.04) * e * 0.5; } });
  buffers.clockTick = [0, 1].map((i) => make(0.08, (d, sr) => { for (let j = 0; j < d.length; j++) { const t = j / sr; d[j] = (Math.sin(2 * Math.PI * (i ? 3100 : 2600) * t) * 0.6 + noise() * 0.5) * Math.exp(-t / 0.004); } }));
  buffers.drip = [0, 1, 2].map((i) => make(0.3, (d, sr) => { for (let j = 0; j < d.length; j++) { const t = j / sr, f = (900 + i * 220) * (1 + t * 6); d[j] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.035) * Math.min(1, t / 0.002) * 0.7 + (t < 0.004 ? noise() * 0.3 : 0); } }));
  // The snow mountains: icicles creaking, one shattering, the zip-line's trolley grabbed.
  buffers.creak = [0, 1, 2].map((i) => make(0.7, (d, sr) => iceCreak(d, sr, i)));
  buffers.iceBreak = [0, 1].map((i) => make(0.8, (d, sr) => iceShatter(d, sr, i)));
  buffers.trolley = make(0.3, (d, sr) => metal(d, sr, [[0, 1, 1700], [0.03, 0.6, 2600], [0.08, 0.4, 0, 0.08]], 120));
  // A med inject going in: the spring's click, then the medicine hissing in.
  buffers.inject = make(0.6, inject);
  // Trees that are shot or blown down (world/forestBreak.js): the trunk splitting at the foot with a groan, the
  // crash of the trunk and its branches on the ground; a rock cracking apart.
  buffers.treeCrack = [0, 1, 2].map((i) => make(1.3, (d, sr) => treeCrack(d, sr, i)));
  buffers.treeFall = [0, 1].map((i) => make(2.6, (d, sr) => treeFall(d, sr, i)));
  buffers.rockBreak = [0, 1].map((i) => make(1, (d, sr) => rockBreak(d, sr, i)));
  buffers.collapse = [0, 1].map((i) => make(4, (d, sr) => collapse(d, sr, i)));
}

// ---- playback ------------------------------------------------------------------------------
// opts: volume, rate, pos (world) + camera for pan/distance, wet (reverb), echo
export const soundLog = { on: false, names: [] }; // (for tests: which sounds were asked for)
// Anyone listening for what sounds play (ui/captions.js: Settings › Sound captions): fn(name, pos, camera, volume).
export const soundHook = { fn: null };
// muffle: a cutoff (Hz) for the sound's high end (in a hollow in the furniture: dull).
// raw: straight out, past the deafened muffle (the ringing in your own ears). delay: s before it starts.
export function play(name, { volume = 1, rate = 1, pos = null, camera = null, wet = 0.35, echo = 0.3, muffle = 0, raw = false, delay = 0 } = {}) {
  if (soundLog.on) soundLog.names.push(name);
  if (soundHook.fn) soundHook.fn(name, pos, camera, volume); // (before the audio checks: captions work muted too)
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
  const t0 = ctx.currentTime + dist / SOUND_SPEED + delay;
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
  if (raw) { node.connect(rawOut); src.start(t0); return; }
  node.connect(master);
  const send = ctx.createGain();
  send.gain.value = Math.min(1, wet + dist * 0.01);
  node.connect(send).connect(reverbIn);
  const es = ctx.createGain();
  es.gain.value = echo * Math.min(1.5, 0.6 + dist * 0.02);
  node.connect(es).connect(echoIn);
  src.start(t0);
  // Down the gutter: a second, quieter copy a moment later, pushed further toward its side (off the near wall),
  // so a step or a shot round a corner tells you which way it came from.
  // Among the forest's trunks: a loud sound (a shot, a blast) comes back off them, twice, later and duller.
  if (forK > 0.3 && echo > 0 && volume >= 0.45 && volume * att > 0.06) {
    for (const [dt, k, f] of [[0.16, 0.22, 2600], [0.38, 0.12, 1500]]) {
      const s3 = ctx.createBufferSource(); s3.buffer = buf; s3.playbackRate.value = rate * 0.97;
      const g3 = ctx.createGain(); g3.gain.value = volume * att * k * forK;
      const lp3 = ctx.createBiquadFilter(); lp3.type = 'lowpass'; lp3.frequency.value = f;
      s3.connect(lp3).connect(g3).connect(master); if (reverbIn) g3.connect(reverbIn); s3.start(t0 + dt + Math.random() * 0.05);
    }
  }
  if (encK > 0.3 && pos && camera && dist > 3 && volume * att > 0.05 && ctx.createStereoPanner) {
    const s2 = ctx.createBufferSource(); s2.buffer = buf; s2.playbackRate.value = rate;
    const g2 = ctx.createGain(); g2.gain.value = volume * att * 0.32 * encK;
    const lp2 = ctx.createBiquadFilter(); lp2.type = 'lowpass'; lp2.frequency.value = Math.min(4200, lp.frequency.value);
    const p2 = ctx.createStereoPanner(); p2.pan.value = Math.max(-1, Math.min(1, pan * 1.35 + Math.sign(pan) * 0.15));
    s2.connect(lp2).connect(g2).connect(p2).connect(master); s2.start(t0 + 0.035 + Math.min(0.12, dist * 0.004));
  }
}

// Deafened by a blast (k 0..1 how close): the world's sound dulls to a thud and comes back over secs s.
export function deafen(k, secs = 2.5) {
  if (!ctx || !deafLp) return;
  const t = ctx.currentTime, f = deafLp.frequency, g = deafGain.gain;
  const low = 20000 * Math.pow(350 / 20000, Math.min(1, k)); // (k 1: 350 Hz)
  f.cancelScheduledValues(t); g.cancelScheduledValues(t);
  f.setValueAtTime(Math.min(f.value, low), t);
  f.setTargetAtTime(low, t, 0.01);
  f.setTargetAtTime(20000, t + secs * 0.35, secs * 0.3);
  g.setValueAtTime(g.value, t);
  g.setTargetAtTime(1 - 0.45 * k, t, 0.01);
  g.setTargetAtTime(1, t + secs * 0.35, secs * 0.3);
}

// Down the gutter (k 0..1: inside the sofa): a little of the top gone, much more reverb and echo off the walls.
export function setEnclosed(k) {
  if (!ctx || !encLp) return;
  const t = ctx.currentTime;
  encLp.frequency.setTargetAtTime(20000 * Math.pow(8000 / 20000, k), t, 0.15);
  if (roomRv) roomRv.gain.setTargetAtTime(ROOM.wet * (1 + 0.9 * k), t, 0.15);
  if (roomSlap) roomSlap.gain.setTargetAtTime(ROOM.slapOut * (1 + 1.4 * k), t, 0.15);
}
// The gutter's rooms (k 0..1: how far in), each with its own sound: 'hall' (the big vault: boomy, long echo),
// 'den' (the hideout: tight and close, little echo), 'pipe' (inside the corrugated pipe: a metal ring, a fast
// flutter) and underwater (u 0..1: the camera under the flood: everything a dull, low thud).
export function setRoomTone(zone, k, u = 0) {
  if (!ctx || !encLp) return;
  const t = ctx.currentTime; encK = k; under = u;
  const Z = { hall: { lp: 8000, rv: 0.9, slap: 1.4, d: ROOM.slap, fb: ROOM.slapFb, pk: 0 }, den: { lp: 11000, rv: -0.35, slap: -0.6, d: 0.04, fb: 0.05, pk: 0 },
    pipe: { lp: 6500, rv: 0.4, slap: 1.8, d: 0.022, fb: 0.55, pk: 9 } }[zone] ?? { lp: 8000, rv: 0.9, slap: 1.4, d: ROOM.slap, fb: ROOM.slapFb, pk: 0 };
  const lp = 20000 * Math.pow(Z.lp / 20000, k), uw = 20000 * Math.pow(420 / 20000, u);
  encLp.frequency.setTargetAtTime(Math.min(lp, uw), t, 0.12);
  if (roomRv) roomRv.gain.setTargetAtTime(ROOM.wet * Math.max(0.2, 1 + Z.rv * k) * (1 - 0.5 * u), t, 0.15);
  if (roomSlap) roomSlap.gain.setTargetAtTime(ROOM.slapOut * Math.max(0.1, 1 + Z.slap * k), t, 0.15);
  if (roomSlapDelay) roomSlapDelay.delayTime.setTargetAtTime(ROOM.slap + (Z.d - ROOM.slap) * k, t, 0.2);
  if (roomSlapFb) roomSlapFb.gain.setTargetAtTime(ROOM.slapFb + (Z.fb - ROOM.slapFb) * k, t, 0.2);
  if (encPk) encPk.gain.setTargetAtTime(Z.pk * k, t, 0.15);
}
// In the forest (k 0..1 how deep): loud sounds echo back off the trunks (play).
let forK = 0;
export function setForestTone(k) { forK = k; }
// The forest's loops (each 0..1): rain on the leaves (hiss and patter), the wind in the treetops (rising and
// falling), the stream's babble, a fire's crackle and roar.
let forX = null;
export function forestAmbience({ rain = 0, wind = 0, water = 0, fire = 0 } = {}) {
  if (!ctx || ctx.state !== 'running') return;
  if (!forX) {
    if (rain + wind + water + fire <= 0.001) return;
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const pat = ctx.createBuffer(1, n, ctx.sampleRate), pd = pat.getChannelData(0); // (drops: sparse clicks)
    for (let i = 0; i < n; i++) pd[i] = Math.random() < 0.0016 ? (Math.random() * 2 - 1) : 0;
    const cr = ctx.createBuffer(1, n, ctx.sampleRate), cd = cr.getChannelData(0); // (crackle: pops)
    for (let i = 0; i < n; i++) cd[i] = Math.random() < 0.0009 ? (Math.random() * 2 - 1) * (0.5 + Math.random()) : 0;
    const loop = (b, f, type, q, out) => { const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(master); if (out && reverbIn) g.connect(reverbIn); s.start(0, Math.random() * 2); return { g, fl }; };
    forX = { rain: loop(buf, 5200, 'highpass', 0.5, true), pat: loop(pat, 3000, 'bandpass', 0.7, true), wind: loop(buf, 420, 'lowpass', 0.7, false), water: loop(buf, 1400, 'bandpass', 1.4, false), fire: loop(buf, 600, 'lowpass', 0.7, false), crack: loop(cr, 2500, 'highpass', 0.5, false) };
  }
  const t = ctx.currentTime, gust = 0.55 + 0.45 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 1.7);
  forX.rain.g.gain.setTargetAtTime(rain * 0.08, t, 0.6);
  forX.pat.g.gain.setTargetAtTime(rain * 0.5, t, 0.6);
  forX.wind.g.gain.setTargetAtTime(wind * 0.16 * gust, t, 0.8);
  forX.wind.fl.frequency.setTargetAtTime(260 + 500 * gust, t, 0.8);
  forX.water.g.gain.setTargetAtTime(water * 0.07, t, 0.3);
  forX.water.fl.frequency.setTargetAtTime(1100 + 700 * Math.sin(t * 5.1) * Math.sin(t * 3.7), t, 0.05);
  forX.fire.g.gain.setTargetAtTime(fire * 0.12, t, 0.3);
  forX.crack.g.gain.setTargetAtTime(fire * 0.9, t, 0.2);
}
// The drain fan (k 0..1: how fast it turns, near 0..1 how close it is): a low throb and a rushing roar.
let fanS = null;
export function fanSound(k, near) {
  if (!ctx || ctx.state !== 'running') return;
  if (!fanS) {
    if (k * near <= 0.001) return;
    const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0); let y = 0;
    for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; y += 0.08 * (x - y); d[i] = y * 3; }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 30; const og = ctx.createGain(); og.gain.value = 0.3;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(lp).connect(g); o.connect(og).connect(lp); g.connect(master); if (reverbIn) g.connect(reverbIn);
    src.start(); o.start(); fanS = { g, lp, o };
  }
  const t = ctx.currentTime, v = Math.max(0, Math.min(1, k));
  fanS.g.gain.setTargetAtTime(0.35 * near * (0.15 + 0.85 * v), t, 0.2);
  fanS.lp.frequency.setTargetAtTime(220 + 1400 * v, t, 0.3);
  fanS.o.frequency.setTargetAtTime(8 + 34 * v, t, 0.4);
}
// Down the sofa's gutter (k 0..1, how far in): water running along the channel (rising and falling), drips
// plinking somewhere off (echoed), and now and then a deep rumble through the walls. surge 0..1: the sluice open.
let sofaAmb = null;
export function sofaAmbience(k, surge = 0) {
  if (!ctx || ctx.state !== 'running') return;
  if (!sofaAmb) {
    if (!k) return;
    const n = ctx.sampleRate * 4, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    let y = 0; for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; y += 0.15 * (x - y); d[i] = y * (0.8 + 0.2 * Math.sin(i / ctx.sampleRate * 2 * Math.PI * 0.5)); }
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.start();
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.7;
    const out = ctx.createGain(); out.gain.value = 0;
    src.connect(bp).connect(out).connect(master); if (reverbIn) out.connect(reverbIn);
    sofaAmb = { out, bp, drip: ctx.currentTime + 0.8, rumble: ctx.currentTime + 12 };
  }
  const t = ctx.currentTime, A = sofaAmb;
  A.out.gain.setTargetAtTime(k * (0.28 + 0.7 * surge), t, 0.3);
  A.bp.frequency.setTargetAtTime(700 + 500 * surge, t, 0.3);
  if (k < 0.05) return;
  if (t > A.drip) { A.drip = t + 0.25 + Math.random() * 1.1; play('drip', { volume: k * (0.15 + Math.random() * 0.25), rate: 0.8 + Math.random() * 0.5, wet: 0.7, echo: 0.6 }); }
  if (t > A.rumble) { A.rumble = t + 18 + Math.random() * 25; play('rumble', { volume: k * 0.5, rate: 0.8 + Math.random() * 0.3, wet: 0.5, echo: 0.3 }); }
}

// A blast close by: a hard crack, a deep thump falling in pitch, and roar.
function blastCrack(d, sr, v) {
  let lp = 0, lp2 = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, f = 55 * Math.exp(-t * 2.5) + 28 + v * 4;
    lp += (noise() - lp) * 0.12; lp2 += (lp - lp2) * 0.05;
    d[i] = noise() * Math.exp(-t / 0.006) * 1.3 + Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.28) * 1.1 + lp * Math.exp(-t / 0.18) * 1.4 + lp2 * Math.exp(-t / 0.5) * 2.5;
  }
}
// Far off: no crack, a low rolling rumble that swells and rolls on.
function blastRumble(d, sr, v) {
  let lp = 0, lp2 = 0, seed = 3 + v * 17;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rolls = Array.from({ length: 5 }, (_, k) => [0.05 + k * 0.35 + rnd() * 0.25, 0.5 + rnd() * 0.5]);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.03; lp2 += (lp - lp2) * 0.03;
    let env = Math.min(1, t / 0.06) * Math.exp(-t / 0.9);
    for (const [at, a] of rolls) if (t > at) env += a * 0.4 * Math.exp(-(t - at) / 0.4) * Math.min(1, (t - at) / 0.05);
    d[i] = lp2 * env * 9 + Math.sin(2 * Math.PI * 34 * t) * Math.exp(-t / 0.6) * 0.5;
  }
}
// Bits coming down after a blast: a shower of small ticks and taps, thinning out.
function debrisPatter(d, sr, v) {
  let seed = 31 + v * 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 46; k++) {
    const at = Math.pow(rnd(), 1.7) * 1.9, a = (0.25 + rnd() * 0.75) * (1 - at / 2.2), f = 900 + rnd() * 3500, len = 0.01 + rnd() * 0.03;
    const i0 = Math.floor(at * sr);
    for (let i = i0; i < Math.min(d.length, i0 + len * sr * 4); i++) {
      const t = (i - i0) / sr;
      d[i] += (Math.sin(2 * Math.PI * f * t) * 0.5 + noise() * 0.6) * Math.exp(-t / len) * a * 0.5;
    }
  }
}
// The ringing in your ears: a high tone and its beat, fading slowly.
function earRing(d, sr) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    d[i] = (Math.sin(2 * Math.PI * 3950 * t) * 0.7 + Math.sin(2 * Math.PI * 4010 * t) * 0.3) * Math.min(1, t / 0.08) * Math.exp(-t / 1.4) * 0.35;
  }
}
// A throw: air rushing past, rising and falling.
function whoosh(d, sr, v) {
  let a = 0, b = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, env = Math.sin(Math.PI * Math.min(1, t / 0.42)) ** 2;
    const k = 0.08 + 0.25 * env + v * 0.03;
    a += (noise() - a) * k; b += (a - b) * k;
    d[i] = (a - b) * env * 2.2;
  }
}

// A melee swing: air torn past quickly, a sharp rise and a fast fall, brighter than a throw.
function swish(d, sr, v) {
  let a = 0, b = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t / 0.2, env = u < 1 ? Math.sin(Math.PI * u ** 0.7) ** 2 : 0;
    const k = 0.15 + 0.5 * env + v * 0.04;
    a += (noise() - a) * k; b += (a - b) * k;
    d[i] = (a - b) * env * 2.6;
  }
}
// A strike landing on a body: a deep low thump with a fast fall in pitch (the weight), a slap of noise (skin and
// cloth), and a little body (lp noise). The stock of a gun: harder and woodier, a knock in the middle.
function smack(d, sr, v, wood) {
  let lp = 0;
  const f0 = (wood ? 120 : 95) + v * 9;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, f = f0 * (0.55 + 0.45 * Math.exp(-t * 40));
    lp += (noise() - lp) * 0.18;
    d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.07) * 1.3 + noise() * Math.exp(-t / 0.012) * (wood ? 0.6 : 0.9) + lp * Math.exp(-t / 0.05) * 1.6
      + (wood ? Math.sin(2 * Math.PI * (640 + v * 40) * t) * Math.exp(-t / 0.02) * 0.6 : 0);
  }
}
// A finisher: a dry crack (sharp noise bursts close together) over a short low thud.
function boneCrack(d, sr, v) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let c = 0;
    for (const at of [0, 0.011 + v * 0.003, 0.024]) if (t >= at) c += noise() * Math.exp(-(t - at) / 0.004);
    d[i] = c * 0.9 + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.08) * 0.8;
  }
}
// A hard knock on wood: a hollow tone and its partial, gone quickly.
function knock(d, sr, v) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, f = 210 + v * 35;
    d[i] = (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(2 * Math.PI * f * 2.7 * t)) * Math.exp(-t / 0.045) + noise() * Math.exp(-t / 0.006) * 0.7;
  }
}

// A small thing landing or knocked: its material's ring (a few partials) over a short noise click.
function propHit(d, sr, mat, v) {
  let s = 71 + v * 53 + mat.length * 19;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const P = { // partials [Hz], ring (s), click (s), click colour (0 dark .. 1 bright), level
    wood: [[180, 410, 760], 0.04, 0.006, 0.4, 1], glass: [[2400, 3900, 6100], 0.12, 0.002, 1, 0.55], ceramic: [[1700, 2900, 4700], 0.07, 0.002, 0.9, 0.6],
    metal: [[520, 1370, 2650, 4100], 0.22, 0.002, 0.8, 0.55], paper: [[140], 0.015, 0.02, 0.15, 0.9], plastic: [[620, 1330], 0.025, 0.004, 0.6, 0.8], fabric: [[90], 0.03, 0.03, 0.05, 1],
  }[mat];
  const [fs, ring, click, bright, lv] = P, k = 1 + (rnd() - 0.5) * 0.18;
  let lp = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr; let x = 0;
    fs.forEach((f, j) => { x += Math.sin(2 * Math.PI * f * k * t + j) * Math.exp(-t / (ring / (1 + j * 0.6))) / (1 + j * 0.7); });
    const n = noise(); lp += (n - lp) * (0.05 + bright * 0.9);
    d[i] = (x * 0.6 + lp * Math.exp(-t / click) * 1.2) * lv;
  }
  // a second, softer bounce
  const at = Math.floor((0.06 + rnd() * 0.08) * sr);
  for (let i = 0; at + i < d.length; i++) { const t = i / sr; let x = 0; fs.forEach((f, j) => { x += Math.sin(2 * Math.PI * f * k * t) * Math.exp(-t / (ring * 0.5)) / (1 + j); }); d[at + i] += x * 0.25 * lv; }
}
// Glass or china smashing: a sharp crack, then a shower of tinkling bits falling and skittering.
function smash(d, sr, glass, v) {
  let s = 313 + v * 97 + (glass ? 7 : 0);
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 0.03 * sr; i++) { const t = i / sr; d[i] += noise() * Math.exp(-t / 0.006) * 1.1 + Math.sin(2 * Math.PI * (glass ? 3200 : 2100) * t) * Math.exp(-t / 0.01) * 0.5; }
  const n = glass ? 34 : 22;
  for (let k = 0; k < n; k++) {
    const at = Math.floor((0.01 + Math.pow(rnd(), 1.6) * (glass ? 0.55 : 0.4)) * sr), f = (glass ? 2800 : 1800) + rnd() * (glass ? 5200 : 3200), a = (0.15 + rnd() * 0.35) * (1 - at / d.length);
    for (let i = 0; at + i < d.length && i < 0.04 * sr; i++) { const t = i / sr; d[at + i] += Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.008) * a; }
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

// A bell (added to d): a struck tone at f Hz with its inharmonic partials, ringing `ring` s.
function bell(d, sr, at, f, a, ring) {
  for (let i = Math.floor(at * sr); i < d.length; i++) {
    const u = i / sr - at, e = Math.exp(-u / (ring * 0.35));
    d[i] += (Math.sin(2 * Math.PI * f * u) + 0.5 * Math.sin(2 * Math.PI * f * 2.76 * u) * Math.exp(-u / 0.08) + 0.3 * Math.sin(2 * Math.PI * f * 5.4 * u) * Math.exp(-u / 0.03)) * e * a * 0.5;
  }
}
// The Toastanator's shot: the spring letting go (a bright chunk), a deep hollow pop as the slice leaves, a whoosh
// of air and a short crackle of flame behind it.
function toasterShot(d, sr, v) {
  metal(d, sr, [[0, 0.7, 1500 + v * 160], [0.006, 0.45, 3300]], 0, 0.018);
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, u = t - 0.012;
    if (u > 0 && u < 0.12) { const f = 210 - 900 * u + v * 12; ph += f / sr; d[i] += Math.sin(ph * 2 * Math.PI) * Math.exp(-u / 0.035) * 1.4; }
  }
  hiss(d, sr, 0.015, 0.2, 0.55, 2600);
  for (let k = 0; k < 9; k++) { const at = 0.03 + Math.random() * 0.25, n = Math.floor(at * sr); for (let j = 0; j < 90 && n + j < d.length; j++) d[n + j] += noise() * 0.35 * Math.exp(-j / 18) * (1 - at * 2.5); }
}
// Overheated: a harsh buzz dropping in pitch, sparks crackling, then a long whistle of steam.
function toastJam(d, sr) {
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const u = i / sr; if (u > 0.9) break;
    ph += (140 - 50 * u) / sr;
    d[i] += (((ph % 1) < 0.5 ? 1 : -1) * 0.35 + Math.sin(ph * 6 * Math.PI) * 0.2) * Math.min(1, u / 0.02) * (1 - u / 0.9);
  }
  for (let k = 0; k < 30; k++) { const at = Math.random() * 0.7, n = Math.floor(at * sr); for (let j = 0; j < 60 && n + j < d.length; j++) d[n + j] += noise() * 0.6 * Math.exp(-j / 10); }
  hiss(d, sr, 0.25, 1.5, 0.55, 9000);
  for (let i = Math.floor(0.3 * sr); i < d.length; i++) { const u = i / sr - 0.3; d[i] += Math.sin(2 * Math.PI * (2300 + 200 * Math.sin(u * 7)) * u) * 0.08 * Math.min(1, u / 0.2) * Math.max(0, 1 - u / 1.5); }
}
// A slice of toast landing: a crunchy thwack (crust breaking, crumbs) with a soft thump under it.
function toastHit(d, sr, v) {
  for (let i = 0; i < d.length; i++) {
    const u = i / sr;
    d[i] += Math.sin(2 * Math.PI * (160 - 300 * u) * u) * Math.exp(-u / 0.03) * 0.9;
  }
  for (let k = 0; k < 14 + v * 3; k++) { const at = Math.random() * 0.09, n = Math.floor(at * sr); for (let j = 0; j < 120 && n + j < d.length; j++) d[n + j] += noise() * 0.7 * Math.exp(-j / 25) * (1 - at * 8); }
}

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
// The pump shotgun: a 12 gauge's deep, wide boom with a hard crack on its front and a long rolling tail.
function shotgunShot(d, sr, variant) {
  let lp = 0, lp2 = 0, rum = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = noise();
    const cut = 250 + 5000 * Math.exp(-t / 0.02);
    lp += (n - lp) * Math.min(1, (2 * Math.PI * cut) / sr); lp2 += (lp - lp2) * Math.min(1, (2 * Math.PI * cut) / sr);
    const boom = lp2 * Math.exp(-t / 0.12) * 3.6 + n * Math.exp(-t / 0.004) * 0.9;
    const sub = Math.sin(2 * Math.PI * (60 - variant * 6) * t) * Math.exp(-t / 0.14) * 0.9;
    rum += (n - rum) * 0.01;
    const tail = rum * Math.exp(-t / 0.6) * 1.4;
    let tl = tail; for (const [et, a] of [[0.25, 0.5], [0.55, 0.3], [0.95, 0.15]]) { const dt = t - et; if (dt > 0) tl += rum * Math.exp(-dt / 0.14) * a * 2.5; } // (echoes off the hills)
    d[i] = softClip(boom + sub + tl, 1.5);
  }
}
// A spent plastic shell landing: a hollow, dull tap with a short low ring (no brass tink).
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
  if (kind === 'concrete') { softStep(d, sr, 'tile', rnd); for (let k = 0; k < 14; k++) { const at = Math.floor((0.01 + rnd() * 0.1) * sr), a = 0.08 + rnd() * 0.12; for (let i = 0; i < 0.003 * sr && at + i < d.length; i++) d[at + i] += noise() * a * Math.exp(-i / (0.0008 * sr)); } return; } // (bare concrete: the tile's click, gritty)
  if (kind === 'tile' || kind === 'fabric') return softStep(d, sr, kind, rnd);
  if (kind === 'water') return waterStep(d, sr, rnd);
  if (kind === 'metal') { metal(d, sr, [[0, 0.55, 380 + rnd() * 80], [0.004, 0.35, 1150 + rnd() * 300], [0.009, 0.2, 2300 + rnd() * 400]], 90, 0.06); return; }
  if (kind === 'snow') return snowStep(d, sr, rnd);
  // The street (world/street/): asphalt, gritty and dull; paving slabs, a crisp click and now and then the slab
  // rocking; a drain grate, a metal clank ringing; a puddle, a splash
  if (kind === 'asphalt') { softStep(d, sr, 'tile', rnd); for (let i = 0; i < d.length; i++) d[i] *= 0.7; for (let k = 0; k < 40; k++) { const at = Math.floor((0.008 + rnd() ** 1.4 * 0.12) * sr), a = 0.04 + rnd() * 0.08; for (let i = 0; i < 0.002 * sr && at + i < d.length; i++) d[at + i] += noise() * a * Math.exp(-i / (0.0005 * sr)); } return; }
  if (kind === 'slab') { softStep(d, sr, 'tile', rnd); if (variant === 1 || variant === 3) { const at = Math.floor((0.05 + rnd() * 0.03) * sr); for (let i = 0; i < 0.03 * sr && at + i < d.length; i++) { const t = i / sr; d[at + i] += (Math.sin(2 * Math.PI * 230 * t) * 0.35 + noise() * 0.15) * Math.exp(-t / 0.008); } } return; }
  if (kind === 'grate') { softStep(d, sr, 'tile', rnd); metal(d, sr, [[0, 0.45, 820 + variant * 90], [0.006, 0.3, 1900 + variant * 140], [0.05, 0.12, 1250]], 90, 0.05); return; }
  if (kind === 'puddle') { for (let i = 0, lp = 0; i < d.length; i++) { const t = i / sr, n = noise(); lp += (n - lp) * 0.3; d[i] = (lp * 1.4 + n * 0.25) * Math.exp(-t / 0.06) * Math.min(1, t / 0.004) + Math.sin(2 * Math.PI * (500 + variant * 120) * (1 + t * 8) * t) * 0.18 * Math.exp(-((t - 0.04 - variant * 0.01) ** 2) / 0.0001); } return; }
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
// A foot in shallow water: the slap and slosh, a few bubbles plinking after.
function waterStep(d, sr, rnd) {
  let y = 0, z = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, x = Math.random() * 2 - 1; y += 0.3 * (x - y); z += 0.06 * (x - z);
    const slap = (x - y) * Math.exp(-t / 0.018) * (t < 0.002 ? t / 0.002 : 1) * 0.9, slosh = z * 3 * Math.exp(-Math.abs(t - 0.06) / 0.05) * Math.min(1, t / 0.02);
    d[i] += slap + slosh + Math.sin(2 * Math.PI * 70 * t) * Math.exp(-t / 0.03) * 0.35;
  }
  for (let k = 0; k < 4; k++) { const at = 0.04 + rnd() * 0.18, f = 700 + rnd() * 1100; for (let j = Math.floor(at * sr); j < d.length; j++) { const t = j / sr - at; if (t > 0.04) break; d[j] += Math.sin(2 * Math.PI * f * (1 + t * 10) * t) * Math.exp(-t * 90) * 0.15; } }
}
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
  const hard = kind === 'tile' || kind === 'wood' || kind === 'concrete' || kind === 'asphalt' || kind === 'slab' || kind === 'grate' || kind === 'metal';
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
// A body hit: a short low punch with a wet slap on top.
function bodyThud(d, sr, v) {
  let lp = 0;
  const f = 95 + v * 18;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.25;
    d[i] = Math.sin(2 * Math.PI * f * t * (1 - t * 2)) * Math.exp(-t / 0.045) * 0.9 + lp * Math.exp(-t / 0.02) * 1.6 + noise() * Math.exp(-t / 0.002) * 0.3;
  }
}
// An arm or a leg: lighter and drier than the body's thud: a cloth slap over a short, higher knock.
function limbSlap(d, sr, v) {
  let lp = 0;
  const f = 150 + v * 22;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.45;
    d[i] = Math.sin(2 * Math.PI * f * t * (1 - t * 3)) * Math.exp(-t / 0.025) * 0.55 + lp * Math.exp(-t / 0.012) * 1.3 + noise() * Math.exp(-t / 0.0015) * 0.35;
  }
}
// A kill confirmed: two quick rising notes (a fifth apart), clean and short, after the crunch.
function killChime(d, sr) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    let x = 0;
    for (const [at, f] of [[0, 880], [0.085, 1320]]) {
      if (t < at) continue;
      const u = t - at;
      x += (Math.sin(2 * Math.PI * f * u) + 0.3 * Math.sin(2 * Math.PI * f * 2 * u)) * Math.min(1, u / 0.004) * Math.exp(-u / 0.09);
    }
    d[i] = x * 0.4;
  }
}
// You were hit: a muffled thump in your own body, low and close, with a dull knock (no voice).
function hurtThump(d, sr, v) {
  let lp = 0;
  const f = 58 + v * 9;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.08;
    d[i] = Math.sin(2 * Math.PI * f * t * (1 - t)) * Math.exp(-t / 0.09) * 1.1 + lp * Math.exp(-t / 0.03) * 2.2;
  }
}
// A head shot: a bright metallic ping with a ring, over a small crack.
function headPing(d, sr, v) {
  const f = 1850 + v * 140;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    d[i] = (Math.sin(2 * Math.PI * f * t) + 0.45 * Math.sin(2 * Math.PI * f * 2.76 * t) + 0.25 * Math.sin(2 * Math.PI * f * 5.4 * t)) * Math.exp(-t / 0.11) * 0.55
      + noise() * Math.exp(-t / 0.003) * 0.5;
  }
}
// A kill: a crunch (grit bursts) over a deep thump falling in pitch.
function killCrunch(d, sr, v) {
  let lp = 0, seed = 7 + v * 13;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const bursts = Array.from({ length: 7 }, (_, k) => [k * 0.012 + rnd() * 0.01, 0.4 + rnd() * 0.6]);
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    lp += (noise() - lp) * 0.35;
    let g = 0;
    for (const [at, a] of bursts) if (t >= at) g += a * Math.exp(-(t - at) / 0.006);
    const f = 70 * Math.exp(-t * 3) + 38;
    d[i] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.16) * 1.1 + lp * g * 0.9 + noise() * Math.exp(-t / 0.004) * 0.4;
  }
}
// A bullet off metal: a hard tick, then a ringing ping sliding down a little (a ricochet), with a short scrape.
function metalPing(d, sr, v) {
  const f = 2300 + v * 450;
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, ff = f * (1 - 0.18 * Math.min(1, t / 0.25));
    ph += 2 * Math.PI * ff / sr;
    d[i] = (Math.sin(ph) + 0.4 * Math.sin(ph * 2.71) + 0.2 * Math.sin(ph * 4.1)) * Math.exp(-t / 0.13) * 0.45 + noise() * Math.exp(-t / 0.004) * 0.9;
  }
}
// A near miss: a sharp crack (the bullet's shock wave), then a short whistling whiz sweeping down.
function whiz(d, sr, v) {
  let lp = 0, ph = 0;
  const f0 = 2600 + v * 500;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, ff = f0 * Math.exp(-t * 5);
    ph += 2 * Math.PI * ff / sr;
    lp += (noise() - lp) * 0.4;
    const env = Math.sin(Math.PI * Math.min(1, t / 0.3)) ** 2;
    d[i] = noise() * Math.exp(-t / 0.0025) * 1.2 + (Math.sin(ph) * 0.25 + lp * 0.5) * env * 0.7;
  }
}
function hitTick(d, sr) {
  for (let i = 0; i < d.length; i++) {
    const t = i / sr;
    d[i] = (Math.sin(2 * Math.PI * 2600 * t) + 0.5 * Math.sin(2 * Math.PI * 5200 * t)) * Math.exp(-t / 0.018) + noise() * Math.exp(-t / 0.0015) * 0.4;
  }
}

// A gun's action (the racks): a short metal slide, then a hard stop (back: a lower, longer slide;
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

// The Toastanator in your hands: its elements' electric hum (k 0..1: silent cold, louder and buzzier as it heats;
// pitch a little up with it). Call each frame; 0 lets it fade out.
let hum = null;
export function toasterHum(k) {
  if (!ctx || ctx.state !== 'running') return;
  if (!hum) {
    if (k <= 0.001) return;
    const t = ctx.currentTime, g = ctx.createGain(); g.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; lp.Q.value = 2;
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 100;
    const o2 = ctx.createOscillator(); o2.type = 'square'; o2.frequency.value = 200.6;
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    o1.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(master);
    o1.start(t); o2.start(t);
    hum = { g, lp, o1, o2 };
  }
  const t = ctx.currentTime, v = Math.max(0, Math.min(1, k));
  hum.g.gain.setTargetAtTime(0.06 * v * v, t, 0.08);
  hum.lp.frequency.setTargetAtTime(400 + 1600 * v, t, 0.1);
  hum.o1.frequency.setTargetAtTime(100 + 12 * v, t, 0.2); hum.o2.frequency.setTargetAtTime(200.6 + 24 * v, t, 0.2);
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

// A trunk splitting: sharp splintering cracks coming faster, and the wood's low groan under them.
function treeCrack(d, sr, variant) {
  const rnd = seeded(811 + variant * 37), cracks = [];
  let at = 0;
  for (let k = 0; k < 14; k++) { cracks.push({ at, a: 0.5 + rnd() * 0.6, dec: 0.004 + rnd() * 0.01 }); at += 0.12 * Math.exp(-k * 0.18) * (0.5 + rnd()); }
  const f0 = 95 + rnd() * 40;
  let hp = 0, prev = 0, lp = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1; hp = 0.75 * (hp + n - prev); prev = n; lp += (n - lp) * 0.08;
    let s = 0;
    for (const c of cracks) { const u = t - c.at; if (u > 0 && u < 0.08) s += (hp * 0.9 + lp * 1.5) * Math.exp(-u / c.dec) * c.a; }
    ph += (2 * Math.PI * f0 * (1 - 0.3 * Math.min(1, t / 1.2)) * (1 + 0.04 * Math.sin(t * 23))) / sr; // (the groan)
    s += (Math.sin(ph) + 0.4 * Math.sin(ph * 2.03)) * Math.sin(Math.PI * Math.min(1, t / 1.25)) * 0.22;
    d[i] = softClip(s, 1.6);
  }
}
// A tree hitting the ground: a deep thud, then branches thrashing and snapping, settling.
function treeFall(d, sr, variant) {
  const rnd = seeded(907 + variant * 53), snaps = [];
  for (let k = 0; k < 18; k++) snaps.push({ at: 0.03 + rnd() ** 1.6 * 1.4, a: 0.2 + rnd() * 0.4 });
  let lp = 0, lp2 = 0, hp = 0, prev = 0, bp = 0, bp2 = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.02; lp2 += (n - lp2) * 0.004; hp = 0.8 * (hp + n - prev); prev = n;
    bp += (n - bp) * 0.25; bp2 += (bp - bp2) * 0.25; // (the leaves' rush: a band of noise)
    ph += (2 * Math.PI * (38 + 60 * Math.exp(-t / 0.06))) / sr;
    let s = Math.sin(ph) * Math.exp(-t / 0.35) * Math.min(1, t / 0.004) * 2.4; // (the thud)
    s += lp2 * Math.exp(-t / 0.5) * 6 + lp * Math.exp(-t / 0.25) * 1.2;
    s += (bp - bp2) * Math.exp(-t / 0.9) * Math.min(1, t / 0.05) * 1.6;
    for (const c of snaps) { const u = t - c.at; if (u > 0 && u < 0.05) s += hp * Math.exp(-u / 0.006) * c.a; }
    d[i] = softClip(s, 1.5) * (t > 2.3 ? Math.max(0, 1 - (t - 2.3) / 0.3) : 1);
  }
}
// A building coming down (world/townBreak.js): a crack, then a long deep rumble with masonry clattering and
// thumping down through it, dying away.
function collapse(d, sr, variant) {
  const rnd = seeded(1201 + variant * 71), bits = [], thumps = [];
  for (let k = 0; k < 70; k++) bits.push({ at: 0.15 + rnd() ** 1.2 * 3.2, a: 0.1 + rnd() * 0.35, f: 600 + rnd() * 2400 });
  for (let k = 0; k < 9; k++) thumps.push({ at: 0.3 + rnd() * 2.6, a: 0.5 + rnd() * 0.6, f: 40 + rnd() * 30 });
  let lp = 0, lp2 = 0, hp = 0, prev = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1;
    lp += (n - lp) * 0.03; lp2 += (n - lp2) * 0.003; hp = 0.7 * (hp + n - prev); prev = n;
    ph += (2 * Math.PI * (55 + 120 * Math.exp(-t / 0.03))) / sr;
    const env = Math.min(1, t / 0.25) * Math.exp(-Math.max(0, t - 1.6) / 0.9);
    let s = Math.sin(ph) * Math.exp(-t / 0.15) * 1.4 + hp * Math.exp(-t / 0.04) * 1.2; // (the crack)
    s += (lp2 * 9 + lp * 1.6) * env; // (the rumble)
    for (const b of bits) { const u = t - b.at; if (u > 0 && u < 0.06) s += (hp * 0.6 + Math.sin(2 * Math.PI * b.f * u) * 0.4) * Math.exp(-u / 0.01) * b.a; }
    for (const b of thumps) { const u = t - b.at; if (u > 0 && u < 0.4) s += Math.sin(2 * Math.PI * b.f * u) * Math.exp(-u / 0.12) * b.a; }
    d[i] = softClip(s, 1.5) * (t > 3.7 ? Math.max(0, 1 - (t - 3.7) / 0.3) : 1);
  }
}
// A rock cracking apart: a hard knock, then stones clattering down.
function rockBreak(d, sr, variant) {
  const rnd = seeded(997 + variant * 61), bits = [];
  for (let k = 0; k < 22; k++) bits.push({ at: 0.02 + rnd() ** 1.3 * 0.75, a: 0.15 + rnd() * 0.4, f: 900 + rnd() * 2600 });
  let lp = 0, hp = 0, prev = 0, ph = 0;
  for (let i = 0; i < d.length; i++) {
    const t = i / sr, n = rnd() * 2 - 1; lp += (n - lp) * 0.05; hp = 0.7 * (hp + n - prev); prev = n;
    ph += (2 * Math.PI * (70 + 160 * Math.exp(-t / 0.02))) / sr;
    let s = Math.sin(ph) * Math.exp(-t / 0.12) * 1.6 + (hp * 1.2 + lp * 2) * Math.exp(-t / 0.05);
    for (const b of bits) { const u = t - b.at; if (u > 0 && u < 0.06) s += (hp * 0.6 + Math.sin(2 * Math.PI * b.f * u) * 0.5) * Math.exp(-u / 0.008) * b.a; }
    d[i] = softClip(s, 1.6);
  }
}
