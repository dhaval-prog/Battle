// Grass over the ground: real 3D tufts of soft, tapered blades (made in code, world/foliage.js's look),
// each tuft one instance, so there can be many of them.
//  - Each blade is a curved strip, wide at the root and rounded off at the tip, leaning out from the tuft's
//    middle; coloured from the ground's own green at the root to warm, sunlit yellow-green at the tip, and
//    its normals point up, so it is lit exactly like the ground it grows from and melts into it.
//  - Tufts vary: size, a little hue, now and then a dry, straw-coloured one, and a few have small flower
//    heads (white, yellow, pink or violet). They sway in the wind, in gusts rolling across the map.
//  - Everywhere inside the border except the brown ground: not on the forest's sand road (or its verges),
//    its steep stony banks, nor in the mud and puddles round the forest; thinner on the needles under the
//    forest's trees (chance); not in or right round the houses, not on the towers' pads.
//  - The ground is split into square cells, one instanced mesh each, so the camera only draws the cells in
//    view; cells further than `reach` are hidden (update(camera) each frame).
import * as THREE from 'three';
import { HOUSES, houseRect, insideBorder, borderDistance, BORDER } from './layout.js';
import { wetness } from './props.js';
import { PAL, PlantBuilder, foliageMaterial, rng } from './foliage.js';

const CELL = 16;   // metres
const TUFT = 0.42; // a tuft's radius, metres (at size 1)
const SINK = 0.03; // metres the roots go into the ground
// A dry tuft's tint: the straw colour over the blades' own green.
const DRY = new THREE.Color(PAL.grassDry.r / PAL.grassMid.r, PAL.grassDry.g / PAL.grassMid.g, PAL.grassDry.b / PAL.grassMid.b).multiplyScalar(0.8);

// One tuft of `blades` blades (about 0.25-0.5 m tall), foot at y 0, plus two flower heads (shown only on
// the tufts that have them).
function tuftGeometry(blades) {
  const b = new PlantBuilder(), r = rng(9), UPN = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  const ROWS = [0, 0.38, 0.72, 1];
  const tips = [];
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + r() * 0.8, d = TUFT * Math.sqrt(0.08 + r() * 0.9);
    const root = new THREE.Vector3(Math.cos(a) * d * 0.6, 0, Math.sin(a) * d * 0.6);
    const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const h = 0.24 + r() * 0.26, lean = 0.05 + r() * 0.16 + d * 0.4, w = 0.028 + r() * 0.018;
    const face = new THREE.Vector3(-out.z, 0, out.x).applyAxisAngle(UPN, (r() - 0.5) * 1.2); // the blade's width
    const row = ROWS.map((t) => {
      const p = root.clone().addScaledVector(out, lean * t * t).setY(h * t * (1 - 0.18 * t * t * (lean / 0.3)));
      const half = w * Math.pow(1 - t, 0.7) * (t === 1 ? 0 : 1);
      return [p.clone().addScaledVector(face, -half), p.clone().addScaledVector(face, half), t];
    });
    const col = (t) => (t < 0.5 ? c.copy(PAL.grassRoot).lerp(PAL.grassMid, t * 2) : c.copy(PAL.grassMid).lerp(PAL.grassTip, (t - 0.5) * 2)).clone();
    for (let k = 0; k < ROWS.length - 1; k++) {
      const [a0, a1, t0] = row[k], [b0, b1, t1] = row[k + 1];
      const s0 = t0 * t0, s1 = t1 * t1;
      b.v(a0, UPN, col(t0), [0.5, 0.5], s0); b.v(a1, UPN, col(t0), [0.5, 0.5], s0); b.v(b1, UPN, col(t1), [0.5, 0.5], s1);
      if (k < ROWS.length - 2) { b.v(a0, UPN, col(t0), [0.5, 0.5], s0); b.v(b1, UPN, col(t1), [0.5, 0.5], s1); b.v(b0, UPN, col(t1), [0.5, 0.5], s1); }
    }
    tips.push(row[ROWS.length - 1][0]);
  }
  // Flower heads: a small star of petals on two tall blades' tips.
  [0, Math.floor(blades / 2)].forEach((i, j) => {
    const tip = tips[i].clone().setY(tips[i].y + 0.03), petal = PAL.petals[j === 0 ? 0 : 1 + (i % 3)];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2, e = new THREE.Vector3(Math.cos(a) * 0.035, 0.008, Math.sin(a) * 0.035), s = new THREE.Vector3(-Math.sin(a) * 0.014, 0, Math.cos(a) * 0.014);
      b.v(tip, UPN, petal, [0.5, 0.5], 1, 1); b.v(tip.clone().add(e).add(s), UPN, petal, [0.5, 0.5], 1, 1); b.v(tip.clone().add(e).sub(s), UPN, petal, [0.5, 0.5], 1, 1);
    }
  });
  return b.geometry();
}

export class Grass {
  // ground(x, z): the ground's height; surface(x, z): what the forest floor is there ('sand' on the road) or
  // null outside the forest; avoid(x, z): true where none may grow (the towers' pads).
  // density: patches per square metre; reach: metres out to which cells are drawn.
  // chance(x, z): how likely a patch is there, 0..1 (thinner under the trees).
  // blades: per tuft (fewer on phones).
  constructor(scene, { ground, surface = () => null, chance = () => 1, avoid = () => false, density = 1.8, reach = 60, blades = 12 }) {
    this.reach = reach;
    const mat = foliageMaterial({ wind: 0.07, wrap: 0.6, rim: 0, map: null, flowers: true });
    const geo = tuftGeometry(blades);
    const houses = HOUSES.map((h) => houseRect(h, 1.2));
    const ok = (x, z) => insideBorder(x, z) && borderDistance(x, z) > 0.6
      && !houses.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1)
      && surface(x, z) !== 'sand' && wetness(x, z) < 0.18 && !avoid(x, z);
    // The border's box, in cells.
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of BORDER) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const r = rng(4242), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    this.group = new THREE.Group();
    this.group.name = 'grass';
    this.cells = [];
    const per = Math.round(CELL * CELL * density);
    let total = 0;
    for (let cz = Math.floor(z0 / CELL); cz * CELL < z1; cz++) for (let cx = Math.floor(x0 / CELL); cx * CELL < x1; cx++) {
      const at = [];
      for (let i = 0; i < per; i++) {
        const x = (cx + r()) * CELL, z = (cz + r()) * CELL, turn = r(), size = 0.7 + r() * 0.55, tint = r(), keep = r();
        if (!ok(x, z) || keep > chance(x, z)) continue;
        // The ground under its card: lowest point, and how steep (no grass on the stony banks).
        const d = TUFT * size, y = ground(x, z), ys = [ground(x + d, z), ground(x - d, z), ground(x, z + d), ground(x, z - d)];
        const lo = Math.min(y, ...ys), hi = Math.max(y, ...ys);
        if ((hi - lo) / (2 * d) > 0.8) continue;
        at.push([x, Math.max(lo, y - 0.06), z, turn, size, tint]);
      }
      if (!at.length) continue;
      const im = new THREE.InstancedMesh(geo, mat, at.length);
      const fl = new Float32Array(at.length);
      at.forEach(([x, y, z, turn, size, tint], i) => {
        im.setMatrixAt(i, M.compose(P.set(x, y - SINK * size, z), Q.setFromAxisAngle(UP, turn * Math.PI * 2), S.set(size, size * (0.8 + tint * 0.4), size)));
        // A little lighter or darker; one in twelve dry and straw-coloured; one in fifteen in flower.
        if (tint > 0.92) im.setColorAt(i, DRY);
        else im.setColorAt(i, col.setScalar(0.88 + tint * 0.24));
        fl[i] = (turn * 997) % 1 < 0.07 ? 1 : 0;
      });
      im.geometry = geo.clone();
      im.geometry.setAttribute('iFlower', new THREE.InstancedBufferAttribute(fl, 1));
      im.computeBoundingSphere();
      im.receiveShadow = true;
      im.userData.ghost = true;
      im.name = 'grass cell';
      this.group.add(im);
      this.cells.push({ im, x: (cx + 0.5) * CELL, z: (cz + 0.5) * CELL });
      total += at.length;
    }
    this.count = total;
    scene.add(this.group);
  }

  // Shows only the cells within reach of the camera.
  update(camera) {
    const p = camera.position, R = this.reach + CELL * 0.71;
    for (const c of this.cells) c.im.visible = Math.hypot(c.x - p.x, c.z - p.z) < R;
  }
}
