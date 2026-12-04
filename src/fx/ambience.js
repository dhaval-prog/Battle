// The sound of the place, under everything else (all made in code, like the other sounds):
//  - wind: a low roar of air and a higher hiss in the pine needles, rising and falling in gusts (the same
//    gusts that sway the trees: world/wind.js);
//  - by day and at dusk birds: short chirps and trills now and then, from somewhere in the trees round you;
//  - at night crickets (a soft pulsing chirr) and now and then an owl;
//  - near a tower its wood or steel creaks in the gusts.
// update(dt, { camera, time, towers, on }) each frame; on: false (the title screen, paused) fades it down.
import { audioParts, play } from './audio.js';

const noise = () => Math.random() * 2 - 1;
let A = null; // { wind: { low, hiss }, chirr, buffers }
let birdT = 2, owlT = 20, creakT = 4, t = 0;

function build(P) {
  const { ctx, master, make } = P;
  // Wind: 6 s of brown-ish noise, looped, through two filters.
  const len = 6, buf = ctx.createBuffer(1, ctx.sampleRate * len, ctx.sampleRate), d = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < d.length; i++) { b = (b + noise() * 0.06) * 0.995; d[i] = b * 3 + noise() * 0.06; }
  // (The loop's seam: fade the last 0.2 s into the first.)
  const f = Math.floor(ctx.sampleRate * 0.2);
  for (let i = 0; i < f; i++) { const k = i / f; d[d.length - f + i] = d[d.length - f + i] * (1 - k) + d[i] * k; }
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
  const lowF = ctx.createBiquadFilter(); lowF.type = 'lowpass'; lowF.frequency.value = 380;
  const hiF = ctx.createBiquadFilter(); hiF.type = 'bandpass'; hiF.frequency.value = 2200; hiF.Q.value = 0.6;
  const low = ctx.createGain(), hiss = ctx.createGain(), all = ctx.createGain();
  low.gain.value = 0; hiss.gain.value = 0; all.gain.value = 0;
  src.connect(lowF).connect(low).connect(all);
  src.connect(hiF).connect(hiss).connect(all);
  all.connect(master);
  src.start();
  // Crickets: a 4.6 kHz tone pulsed in quick bursts, looped (2 s), very quiet.
  const cb = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), cd = cb.getChannelData(0), sr = ctx.sampleRate;
  for (let i = 0; i < cd.length; i++) {
    const tt = i / sr, burst = (tt % 0.5) < 0.18 ? 1 : 0, pulse = Math.sin(2 * Math.PI * 30 * tt) > 0 ? 1 : 0;
    cd[i] = Math.sin(2 * Math.PI * 4600 * tt) * burst * pulse * (0.6 + 0.4 * Math.sin(tt * 3));
  }
  const cs = ctx.createBufferSource(); cs.buffer = cb; cs.loop = true;
  const chirr = ctx.createGain(); chirr.gain.value = 0;
  cs.connect(chirr).connect(master); cs.start();
  // One-off sounds: bird calls (four kinds), an owl, creaks.
  Object.assign(P.buffers, {
    bird: [0, 1, 2, 3].map((v) => make(0.9, (dd, r) => bird(dd, r, v))),
    owl: make(1.6, owl),
    creak: [0, 1, 2].map((v) => make(1.1, (dd, r) => creak(dd, r, v))),
  });
  A = { ctx, all, low, hiss, chirr, on: 0 };
}

// A bird: a few quick notes, each a sweep up or down, with a little warble.
function bird(d, sr, v) {
  const notes = [3, 5, 2, 7][v], f0 = [3200, 4200, 2600, 5000][v];
  let ph = 0;
  for (let n = 0; n < notes; n++) {
    const start = n * (0.09 + v * 0.02), dur = 0.06 + (v === 2 ? 0.08 : 0.02);
    for (let i = Math.floor(start * sr); i < Math.min(d.length, (start + dur) * sr); i++) {
      const k = (i / sr - start) / dur, env = Math.sin(Math.PI * k) ** 2;
      const f = f0 * (1 + (v % 2 ? 0.35 : -0.25) * k + 0.06 * Math.sin(k * 60));
      ph += 2 * Math.PI * f / sr;
      d[i] += Math.sin(ph) * env;
    }
  }
}
// An owl: two soft low hoots.
function owl(d, sr) {
  let ph = 0;
  for (let i = 0; i < d.length; i++) {
    const tt = i / sr, a = tt < 0.45 ? Math.sin(Math.PI * tt / 0.45) : tt > 0.7 && tt < 1.45 ? Math.sin(Math.PI * (tt - 0.7) / 0.75) : 0;
    ph += 2 * Math.PI * (380 - 40 * (tt > 0.7 ? (tt - 0.7) : 0)) / sr;
    d[i] = (Math.sin(ph) + 0.25 * Math.sin(ph * 2)) * a * a + noise() * 0.02 * a;
  }
}
// A creak: a slow stick-slip of wood (or steel) under load: a buzzy low tone whose clicks speed up and slow.
function creak(d, sr, v) {
  const base = [110, 80, 150][v];
  let ph = 0, lp = 0;
  for (let i = 0; i < d.length; i++) {
    const tt = i / sr, k = tt / (d.length / sr), env = Math.sin(Math.PI * k) ** 1.5;
    const f = base * (1 + 0.5 * Math.sin(k * Math.PI * (2 + v)));
    ph += f / sr;
    const click = (ph % 1) < 0.08 ? 1 : 0;
    lp += ((click + noise() * 0.3) - lp) * 0.25;
    d[i] = lp * env;
  }
}

// time: 'day' | 'dusk' | 'night'; gust 0..1 (world/wind.js); towers [{ x, z, kind }]; on: playing.
export function updateAmbience(dt, { camera, time = 'day', towers = [], on = true, gust = 0.5 }) {
  const P = audioParts();
  if (!P) return;
  if (!A) build(P);
  const now = A.ctx.currentTime;
  t += dt;
  A.on += ((on ? 1 : 0.35) - A.on) * Math.min(1, dt * 1.5);
  // Wind: the gusts, louder up high (a tower top) and a little at night.
  const high = Math.min(1, Math.max(0, (camera.position.y - 4) / 12));
  const g = 0.35 + 0.65 * gust;
  A.all.gain.setTargetAtTime(A.on, now, 0.3);
  A.low.gain.setTargetAtTime((0.09 + 0.1 * high) * g, now, 0.6);
  A.hiss.gain.setTargetAtTime((0.028 + 0.03 * high) * g * g, now, 0.5);
  A.chirr.gain.setTargetAtTime(time === 'night' ? 0.012 * A.on : time === 'dusk' ? 0.004 * A.on : 0, now, 1.5);
  if (!on) return;
  const around = (r) => { const a = Math.random() * Math.PI * 2, d = r * (0.5 + Math.random() * 0.5); return { x: camera.position.x + Math.cos(a) * d, y: camera.position.y + 3 + Math.random() * 6, z: camera.position.z + Math.sin(a) * d }; };
  // Birds (not at night): one now and then, sometimes answered.
  if (time !== 'night' && (birdT -= dt) <= 0) {
    birdT = (time === 'dusk' ? 5 : 2.5) + Math.random() * 6;
    const at = around(30);
    play('bird', { volume: 0.12 + Math.random() * 0.12, rate: 0.9 + Math.random() * 0.25, pos: at, camera, wet: 0.5, echo: 0.15 });
    if (Math.random() < 0.3) setTimeout(() => play('bird', { volume: 0.08, rate: 0.95 + Math.random() * 0.2, pos: around(40), camera, wet: 0.6, echo: 0.2 }), 600 + Math.random() * 900);
  }
  if (time === 'night' && (owlT -= dt) <= 0) {
    owlT = 18 + Math.random() * 25;
    play('owl', { volume: 0.18, rate: 0.95 + Math.random() * 0.1, pos: around(45), camera, wet: 0.7, echo: 0.4 });
  }
  // Creaks from the nearest tower within 20 m, more in strong gusts.
  if ((creakT -= dt) <= 0) {
    creakT = 2.5 + Math.random() * 5;
    let best = null, bd = 20;
    for (const tw of towers) { const d = Math.hypot(tw.x - camera.position.x, tw.z - camera.position.z); if (d < bd) { bd = d; best = tw; } }
    if (best && Math.random() < 0.35 + 0.6 * gust) play('creak', { volume: 0.35 * (1 - bd / 22) + 0.05, rate: best.kind === 'water' ? 0.7 : best.kind === 'radio' ? 1.3 : 1, pos: { x: best.x, y: (best.y ?? 0) + 6, z: best.z }, camera, wet: 0.3, echo: 0.1 });
  }
}

