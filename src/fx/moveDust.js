// Dust kicked up by moving over things (the vault's hand on the top and its landing, a hard landing, a slide,
// sliding down a wall), in the colour of what it's off and as much as that gives (DUST_OF: the tiles and walls
// pale and plenty, wood a little sawdust, a sofa hardly any lint, the forest's soil brown, grass a little). Soft
// smoke puffs (fx/particles.js, the game's `effects.smoke`), low and short-lived.
// kickDust(smoke, at, kind, { n, power, dir, out, up }).
import * as THREE from 'three';
import { grade } from './fxLook.js';

// kind: the footsteps' surfaces (tile, wood, fabric, grass, needles) and the bullets' (wall, floor, metal, stone,
// dirt). c, c1: its colour starting and fading; a: how thick; k: how many.
export const DUST_OF = {
  tile: { c: [0.76, 0.67, 0.54], c1: [0.88, 0.83, 0.74], a: 1, k: 1 },
  floor: { c: [0.76, 0.67, 0.54], c1: [0.88, 0.83, 0.74], a: 1, k: 1 },
  wall: { c: [0.72, 0.69, 0.64], c1: [0.84, 0.82, 0.78], a: 0.9, k: 1 },
  stone: { c: [0.62, 0.61, 0.58], c1: [0.74, 0.73, 0.7], a: 0.8, k: 0.8 },
  wood: { c: [0.72, 0.6, 0.44], c1: [0.84, 0.75, 0.62], a: 0.6, k: 0.7 },
  metal: { c: [0.56, 0.55, 0.53], c1: [0.68, 0.67, 0.65], a: 0.45, k: 0.5 },
  fabric: { c: [0.6, 0.6, 0.65], c1: [0.72, 0.72, 0.76], a: 0.3, k: 0.4 },
  needles: { c: [0.44, 0.36, 0.26], c1: [0.56, 0.48, 0.38], a: 0.85, k: 1 },
  dirt: { c: [0.44, 0.36, 0.26], c1: [0.56, 0.48, 0.38], a: 0.85, k: 1 },
  grass: { c: [0.5, 0.49, 0.37], c1: [0.62, 0.6, 0.5], a: 0.45, k: 0.6 },
  sand: { c: [0.7, 0.6, 0.44], c1: [0.8, 0.72, 0.58], a: 1, k: 1.2 },
};
// (seen in the same warm light as every other effect: fx/fxLook.js)
for (const d of Object.values(DUST_OF)) { d.c = grade(d.c); d.c1 = grade(d.c1); }
const rand = (a, b) => a + Math.random() * (b - a);

// at: where (world); n: puffs before the surface's share; power 0..1: how hard (faster, bigger, thicker);
// dir: the way it's thrown (else round about); out: a face's normal to throw it off (a wall), up: how much it rises.
export function kickDust(smoke, at, kind, { n = 3, power = 0.5, dir = null, out = null, up = 0.4, size = 1 } = {}) {
  const D = DUST_OF[kind] ?? DUST_OF.tile, m = Math.max(1, Math.round(n * D.k));
  for (let i = 0; i < m; i++) {
    const a = Math.random() * Math.PI * 2, sp = rand(0.4, 1.2) * (0.5 + power);
    const v = new THREE.Vector3(Math.cos(a) * sp, rand(0.15, 0.5) * up * (1 + power), Math.sin(a) * sp);
    if (dir) v.addScaledVector(dir, rand(0.6, 1.4) * (0.4 + power));
    if (out) v.addScaledVector(out, rand(0.3, 0.8));
    smoke.spawn({
      pos: new THREE.Vector3(at.x + rand(-0.1, 0.1), at.y + 0.12, at.z + rand(-0.1, 0.1)), vel: v,
      drag: 2.4, gravity: 0.03, size: rand(0.18, 0.28) * size, size1: rand(0.6, 1.1) * (0.7 + power * 0.6) * size, grow: 0.5,
      life: rand(0.6, 1.1) * (0.8 + power * 0.5), frame0: 8, frame1: 50, color: D.c, color1: D.c1,
      alpha: Math.min(0.6, (0.22 + power * 0.3) * D.a), fadeIn: 0.05, fadeOut: 0.5, wind: 0.2, spin: rand(-0.8, 0.8),
    });
  }
}
