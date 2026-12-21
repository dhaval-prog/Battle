// The grenade blast as a cartoon flipbook: a fireball flash of soft light, puffy yellow and orange balls
// (lit top left, shaded bottom right) swelling into a mushroom, the cloud turning
// orange-red and breaking into separate puffs with flying dots, and the puffs thinning into crescents
// that vanish. Every frame is drawn here on a canvas (once, the first time), from one set of balls that
// moves through the frames, so it reads as one animation. Shown as a picture facing the camera, standing
// on the spot.
import * as THREE from 'three';

const FRAMES = 10;
const PX = 384; // each frame's size in pixels
const FRAME_S = 0.075; // seconds per frame (the flash a little longer)
const SIZE = 5.2; // metres: the frame's width in the world
const BASE = 0.16; // where the blast's ground point is in the frame (from the bottom)

const C = {
  white: '#fffbea', pale: '#fff3a6', yellow: '#ffd43a', gold: '#ffb52a', orange: '#ff8a1f', deep: '#f2621b', red: '#d9441a',
};
function rnd(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => 1 - (1 - t) * (1 - t);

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
// The flash: a fireball glow, not a shape. Uneven lobes of soft light (white-hot in the middle, through yellow and
// orange to nothing), a hot core and faint streaks of light thrown out, added together so it brightens where they
// overlap. k: 1 at the flash, fading to 0 behind the cloud.
function flash(g, x, y, R, k, seed = 7) {
  const r = rnd(seed);
  g.save();
  g.globalCompositeOperation = 'lighter';
  const glow = (cx, cy, rr, a) => {
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr);
    gr.addColorStop(0, `rgba(255,250,225,${a})`); gr.addColorStop(0.18, `rgba(255,226,140,${a * 0.85})`);
    gr.addColorStop(0.45, `rgba(255,160,50,${a * 0.45})`); gr.addColorStop(0.75, `rgba(230,90,20,${a * 0.14})`); gr.addColorStop(1, 'rgba(200,60,10,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, rr, 0, Math.PI * 2); g.fill();
  };
  glow(x, y, R, 0.9 * k); // (the whole of it)
  for (let i = 0; i < 7; i++) { // (lumpy, not round)
    const a = r() * Math.PI * 2, d = R * (0.2 + r() * 0.35);
    glow(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.75, R * (0.35 + r() * 0.3), (0.35 + r() * 0.3) * k);
  }
  // streaks of light thrown out, thin and soft, of uneven length
  for (let i = 0; i < 16; i++) {
    const a = r() * Math.PI * 2, len = R * (0.7 + r() * 0.9), w = R * (0.012 + r() * 0.02);
    const gr = g.createLinearGradient(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len);
    gr.addColorStop(0, `rgba(255,240,190,${0.5 * k})`); gr.addColorStop(1, 'rgba(255,170,60,0)');
    g.strokeStyle = gr; g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
  glow(x, y, R * 0.28, k); // (the white-hot core)
  g.restore();
}

function drawFrame(g, i, { B, dots }) {
  const W = PX, gx = W / 2, gy = W * (1 - BASE); // the ground point
  const t = i / (FRAMES - 1);
  // The cloud: swells to t = 0.45, then the balls fly apart, shrink and turn to crescents.
  const grow = ease(Math.min(1, t / 0.45)), apart = Math.max(0, (t - 0.42) / 0.58);
  const R = W * mix(0.12, 0.24, grow); // the cloud's size
  const cy = gy - W * mix(0.14, 0.32, grow); // its middle, rising
  // Colours: yellow and gold at first, orange, then orange-red.
  const pal = t < 0.3 ? [C.yellow, C.white, C.gold] : t < 0.6 ? [C.orange, C.pale, C.deep] : [C.deep, null, C.red];
  const pal2 = t < 0.3 ? [C.gold, C.pale, C.orange] : t < 0.6 ? [C.gold, C.pale, C.orange] : [C.orange, null, C.deep];
  // The flash (the first frame), then its glow fading behind the young cloud.
  if (i === 0) { flash(g, gx, gy - W * 0.13, W * 0.3, 1); return; }
  if (t < 0.4) flash(g, gx, gy - W * 0.1, W * mix(0.3, 0.2, t / 0.4), 0.55 * (1 - t / 0.4));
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

let FR = null;
function frames() {
  if (FR) return FR;
  const set = makeBalls();
  FR = Array.from({ length: FRAMES }, (_, i) => {
    const c = document.createElement('canvas');
    c.width = c.height = PX;
    drawFrame(c.getContext('2d'), i, set);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  });
  return FR;
}

export class CartoonBlasts {
  constructor(scene) {
    this.scene = scene;
    this.live = [];
    this.pool = [];
  }

  // Draws the frames now (the first blast would otherwise wait for them).
  warmup() { frames(); }

  spawn(pos) {
    const F = frames();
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
    this.live.push({ s, age: 0 });
  }

  update(dt) {
    const F = frames();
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
      b.s.material.map = F[f];
      const k = SIZE * (1 + b.age * 0.25); // (it keeps swelling a little)
      b.s.scale.set(k, k, 1);
    }
  }
}
