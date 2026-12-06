// The grenade blast as a hand-drawn cartoon flipbook: a white star flash, puffy yellow and orange balls
// (lit top left, shaded bottom right) swelling into a mushroom over a bright star, the cloud turning
// orange-red and breaking into separate puffs with flying dots, and the puffs thinning into crescents
// that vanish; or the same in pink (pale pink to magenta, shaded purple). Every frame is drawn here on a canvas (once, the first time), from one set of balls that
// moves through the frames, so it reads as one animation. Shown as a picture facing the camera, standing
// on the spot.
import * as THREE from 'three';

const FRAMES = 10;
const PX = 384; // each frame's size in pixels
const FRAME_S = 0.075; // seconds per frame (the flash a little longer)
const SIZE = 5.2; // metres: the frame's width in the world
const BASE = 0.16; // where the blast's ground point is in the frame (from the bottom)

// The colour sets, as in the sheet's rows: fire (yellow to orange-red) and pink (pale pink to magenta and
// purple). Each blast is one or the other, at random. The names are the fire set's; the pink set fills the
// same parts (the flash, the young cloud, the grown one, its shading, the last crescents).
export const PALETTES = {
  fire: { white: '#fffbea', pale: '#fff3a6', yellow: '#ffd43a', gold: '#ffb52a', orange: '#ff8a1f', deep: '#f2621b', red: '#d9441a' },
  pink: { white: '#fff7fd', pale: '#ffd6f3', yellow: '#f9addf', gold: '#f08ad6', orange: '#e46ccf', deep: '#c955c4', red: '#a43fae' },
};
let C = PALETTES.fire; // (the set being drawn)
function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => 1 - (1 - t) * (1 - t);

// A spiky star (the flash, and the bright core under the cloud).
function star(g, x, y, R, r, points, fill, rot = 0) {
  g.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = rot + (i / (points * 2)) * Math.PI * 2, k = i % 2 ? r : R * (0.75 + ((i * 37) % 10) / 40);
    g[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath(); g.fillStyle = fill; g.fill();
}
// A cartoon ball: its colour, a lighter top left, a darker crescent bottom right; `bite` (0..1) eats it into a
// crescent from the top left (how the puffs end).
function ball(g, x, y, r, [base, light, dark], bite = 0) {
  const c = document.createElement('canvas'); // (each ball on its own, so the bite only eats this one)
  const s = Math.ceil(r * 2 + 4);
  c.width = c.height = s;
  const b = c.getContext('2d'), o = s / 2;
  b.fillStyle = dark; b.beginPath(); b.arc(o, o, r, 0, Math.PI * 2); b.fill();
  b.fillStyle = base; b.beginPath(); b.arc(o - r * 0.1, o - r * 0.1, r * 0.9, 0, Math.PI * 2); b.fill();
  if (light) { b.fillStyle = light; b.beginPath(); b.ellipse(o - r * 0.35, o - r * 0.38, r * 0.38, r * 0.28, -0.6, 0, Math.PI * 2); b.fill(); }
  if (bite > 0) {
    b.globalCompositeOperation = 'destination-out';
    b.beginPath(); b.arc(o - r * bite * 0.75, o - r * bite * 0.75, r * (0.55 + bite * 0.5), 0, Math.PI * 2); b.fill();
  }
  g.drawImage(c, x - o, y - o);
}

// The balls: where each sits in the cloud (unit offsets, the cloud's top heavier like a mushroom), its size,
// and which way it flies when the cloud breaks up.
function makeBalls() {
  const r = rnd(7), B = [];
  for (let i = 0; i < 15; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.9;
    B.push({ x: Math.cos(a) * d, y: 0.25 + Math.sin(a) * d * 0.75, s: 0.24 + r() * 0.16, out: a, spd: 0.6 + r() * 0.6, ph: r() });
  }
  for (let i = 0; i < 4; i++) B.push({ x: (r() - 0.5) * 0.35, y: -0.45 + i * 0.22, s: 0.17 + r() * 0.07, out: -Math.PI / 2 + (r() - 0.5) * 2, spd: 0.4 + r() * 0.4, ph: r(), stem: true });
  const dots = Array.from({ length: 14 }, () => ({ a: r() * Math.PI * 2, d: 0.6 + r() * 0.5, s: 0.02 + r() * 0.025 }));
  return { B, dots };
}

// Frame i of FRAMES: t from 0 (the flash) to 1 (the last crescents).
function drawFrame(g, i, { B, dots }) {
  const W = PX, gx = W / 2, gy = W * (1 - BASE); // the ground point
  const t = i / (FRAMES - 1);
  if (i === 0) { // the flash: a white star over a yellow one
    star(g, gx, gy - W * 0.12, W * 0.2, W * 0.07, 7, C.yellow, 0.3);
    star(g, gx, gy - W * 0.12, W * 0.15, W * 0.05, 7, C.white, 0.1);
    return;
  }
  // The cloud: swells to t = 0.45, then the balls fly apart, shrink and turn to crescents.
  const grow = ease(Math.min(1, t / 0.45)), apart = Math.max(0, (t - 0.42) / 0.58);
  const R = W * mix(0.12, 0.24, grow); // the cloud's size
  const cy = gy - W * mix(0.14, 0.32, grow); // its middle, rising
  // Colours: yellow and gold at first, orange, then orange-red.
  const pal = t < 0.3 ? [C.yellow, C.white, C.gold] : t < 0.6 ? [C.orange, C.pale, C.deep] : [C.deep, null, C.red];
  const pal2 = t < 0.3 ? [C.gold, C.pale, C.orange] : t < 0.6 ? [C.gold, C.pale, C.orange] : [C.orange, null, C.deep];
  // The bright star under the cloud, while it's young.
  if (t < 0.5) {
    const k = 1 - t / 0.5;
    star(g, gx, gy - W * 0.05, W * 0.17 * k + W * 0.04, W * 0.05 * k + W * 0.015, 6, C.pale, 0.2);
    star(g, gx, gy - W * 0.05, W * 0.1 * k + W * 0.02, W * 0.03 * k + W * 0.01, 6, C.white, 0.5);
  }
  // Flying dots, once it starts to break up.
  if (t > 0.3) {
    g.fillStyle = t < 0.6 ? C.orange : C.deep;
    for (const d of dots) {
      const k = (t - 0.3) / 0.7, rr = R * (d.d + k * 1.2);
      if (k > 0.9) continue;
      g.beginPath(); g.arc(gx + Math.cos(d.a) * rr, cy + Math.sin(d.a) * rr * 0.8, W * d.s * (1 - k * 0.6), 0, Math.PI * 2); g.fill();
    }
  }
  // The balls, back ones (lower in the cloud) first.
  const order = B.slice().sort((a, b) => a.y - b.y);
  for (const b of order) {
    if (b.stem && t > 0.55) continue; // (the stem goes first)
    const drift = apart * apart * W * 0.08;
    const size = R * b.s * 1.5 * (t < 0.45 ? mix(0.7, 1, grow) : mix(1, 0.5, apart)) * (0.9 + 0.2 * Math.sin(b.ph * 9 + t * 6)) * (b.stem ? mix(1.6, 1, grow * 0.5) : 1);
    // (the stem's balls from the ground up to the cloud; the others spread out from it as it breaks up, all
    // kept inside the picture)
    const bx = b.stem ? b.x * R : b.x * R * (1 + apart * 0.5) + Math.cos(b.out) * apart * R * b.spd * 0.8;
    const by = b.stem ? mix(gy - size * 0.8, cy + R * 0.3, (b.y + 0.45) / 0.66) : cy - b.y * R + Math.sin(b.out) * apart * R * b.spd * 0.6 - drift * (0.5 + b.ph);
    const x = Math.min(W - size - 3, Math.max(size + 3, gx + bx)), y = Math.min(gy - size * 0.3, Math.max(size + 3, by));
    const bite = Math.max(0, (apart - 0.45) / 0.55);
    if (bite > 0.97) continue;
    ball(g, x, y, size, b.ph < 0.45 ? pal2 : pal, bite);
  }
}

const FR = {};
function frames(name = 'fire') {
  if (FR[name]) return FR[name];
  const set = makeBalls();
  C = PALETTES[name];
  return (FR[name] = Array.from({ length: FRAMES }, (_, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = PX;
    drawFrame(c.getContext('2d'), i, set);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }));
}

export class CartoonBlasts {
  constructor(scene) {
    this.scene = scene;
    this.live = [];
    this.pool = [];
  }

  // Draws the frames now (the first blast would otherwise wait for them).
  warmup() { for (const n in PALETTES) frames(n); }

  // A blast at pos; colours: 'fire', 'pink', or left out for either at random.
  spawn(pos, colours = Math.random() < 0.5 ? 'fire' : 'pink') {
    const F = frames(colours);
    let s = this.pool.pop();
    if (!s) {
      s = new THREE.Sprite(new THREE.SpriteMaterial({ map: F[0], transparent: true, depthWrite: false, fog: false }));
      s.center.set(0.5, BASE);
      s.renderOrder = 4;
      s.frustumCulled = false;
      s.raycast = () => {};
    }
    s.material.map = F[0];
    s.material.opacity = 1;
    s.material.rotation = (Math.random() - 0.5) * 0.25;
    s.position.copy(pos);
    s.scale.set(SIZE, SIZE, 1);
    s.visible = true;
    this.scene.add(s);
    this.live.push({ s, age: 0, F });
  }

  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i];
      b.age += dt;
      // (the flash frame held a little longer, then a frame every FRAME_S)
      const f = b.age < FRAME_S * 1.3 ? 0 : 1 + Math.floor((b.age - FRAME_S * 1.3) / FRAME_S);
      if (f >= FRAMES) {
        this.scene.remove(b.s);
        this.pool.push(b.s);
        this.live.splice(i, 1);
        continue;
      }
      b.s.material.map = b.F[f];
      const k = SIZE * (1 + b.age * 0.25); // (it keeps swelling a little)
      b.s.scale.set(k, k, 1);
    }
  }
}
