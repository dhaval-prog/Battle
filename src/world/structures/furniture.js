// Small things the code-built structures share (world/structures/: the deck's café, the wing's roof, the courtyard,
// the water tower's yard), pushed into a Builder through a matrix (place(x, y, z, yaw): +z its front), coloured per
// vertex: sandbags, café tables and chairs, plastic tables and chairs, planters with shrubs, styrofoam vegetable
// boxes, oil drums, benches, a parasol, plants (low-poly balls of leaves). Each returns the footprint it covers
// ([w, d] in its own frame) so the caller can make it solid or not.
import * as THREE from 'three';

const _p = new THREE.Vector3(), _n = new THREE.Vector3();

// a low-poly ball (lat-long, seg around, seg/2 up), squashed by sy
export function ball(B, x, y, z, r, seg = 6, sy = 1) {
  const rows = Math.max(2, seg >> 1), base = B.count;
  for (let j = 0; j <= rows; j++) {
    const ph = (j / rows) * Math.PI;
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * Math.PI * 2;
      _n.set(Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th));
      _p.set(x + _n.x * r, y + _n.y * r * sy, z + _n.z * r);
      B.vert(_p, _n, [i / seg, j / rows]);
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = base + j * (seg + 1) + i, b = a + seg + 1;
    B.I.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return B;
}

// a shrub: a few green balls, each its own shade
export function shrub(B, x, y, z, r, rnd, tint = [0.32, 0.5, 0.24]) {
  const n = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, d = r * 0.45 * rnd(), f = 0.8 + rnd() * 0.35;
    B.colour(tint[0] * f, tint[1] * f, tint[2] * f);
    ball(B, x + Math.cos(a) * d, y + r * (0.5 + rnd() * 0.5), z + Math.sin(a) * d, r * (0.55 + rnd() * 0.3), 6, 0.85);
  }
}

// a row of sandbags `len` long, `rows` high (each course offset half a bag), along x from -len/2
export function sandbags(B, m, len, rows, rnd) {
  B.at(m);
  const bw = 0.55, bh = 0.15, bd = 0.32;
  for (let r = 0; r < rows; r++) {
    const off = r % 2 ? bw / 2 : 0, y = r * bh * 0.92;
    for (let x = -len / 2 + off; x < len / 2 - 0.05; x += bw) {
      const x1 = Math.min(x + bw - 0.02, len / 2), f = 0.85 + rnd() * 0.25;
      B.colour(0.6 * f, 0.55 * f, 0.4 * f);
      B.box(x + 0.02, y + 0.02, -bd / 2, x1 - 0.02, y + bh, bd / 2); // (the bag)
      B.box(x, y, -bd / 2 + 0.03, x1, y + bh - 0.03, bd / 2 - 0.03); // (its fat middle: rounder at a glance)
    }
  }
  return [len, bd, rows * bh * 0.92 + 0.02];
}

// a round café table and its chairs (n around it)
export function cafeTable(B, m, rnd, chairs = 2) {
  B.at(m);
  B.colour(0.18, 0.18, 0.19).cyl(0, 0, 0.22, 0, 0.03, 10); // base
  B.colour(0.2, 0.2, 0.21).cyl(0, 0, 0.03, 0.03, 0.72, 6);
  B.colour(0.82, 0.78, 0.7).cyl(0, 0, 0.32, 0.72, 0.75, 14); // top
  for (let i = 0; i < chairs; i++) {
    const a = (i / chairs) * Math.PI * 2 + rnd() * 0.4, d = 0.62;
    const c = new THREE.Matrix4().makeRotationY(-a + Math.PI / 2 + (rnd() - 0.5) * 0.4).setPosition(Math.cos(a) * d, 0, Math.sin(a) * d);
    chair(B, m.clone().multiply(c), [0.22, 0.3, 0.28]);
  }
  B.at(m);
  return [0.64, 0.64, 0.75];
}
// a metal café chair facing +z
export function chair(B, m, col = [0.25, 0.25, 0.26]) {
  B.at(m); B.colour(...col);
  for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) B.box(x - 0.015, 0, z - 0.015, x + 0.015, 0.45, z + 0.015);
  B.box(-0.21, 0.43, -0.21, 0.21, 0.46, 0.21);
  B.box(-0.21, 0.46, -0.21, 0.21, 0.88, -0.18);
  return [0.42, 0.42, 0.9];
}
// a plastic table (square, white or green) with plastic stools round it
export function plasticTable(B, m, rnd, col = [0.88, 0.88, 0.85]) {
  B.at(m); B.colour(...col);
  B.box(-0.4, 0.68, -0.4, 0.4, 0.72, 0.4);
  for (const [x, z] of [[-0.34, -0.34], [0.34, -0.34], [-0.34, 0.34], [0.34, 0.34]]) B.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.68, z + 0.025);
  for (const [x, z] of [[0, -0.7], [0, 0.7], [0.72, 0.1]]) {
    const f = 0.9 + rnd() * 0.15; B.colour(0.75 * f, 0.18 * f, 0.15 * f);
    B.cyl(x + (rnd() - 0.5) * 0.1, z + (rnd() - 0.5) * 0.1, 0.17, 0, 0.42, 8);
  }
  return [0.8, 0.8, 0.72];
}
// a parasol on a pole
export function parasol(B, m, r = 1.1, col = [0.86, 0.32, 0.24]) {
  B.at(m);
  B.colour(0.85, 0.85, 0.82).cyl(0, 0, 0.02, 0, 2.3, 6);
  const n = 8, top = new THREE.Vector3(0, 2.45, 0);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a0) * r, 2.05, Math.sin(a0) * r), p1 = new THREE.Vector3(Math.cos(a1) * r, 2.05, Math.sin(a1) * r);
    const f = i % 2 ? 1 : 0.82; B.colour(col[0] * f + (i % 2 ? 0.12 : 0), col[1] * f + (i % 2 ? 0.5 : 0), col[2] * f + (i % 2 ? 0.5 : 0));
    B.quad(p1, p0, top, top.clone()); B.quad(p0, p1, top, top.clone()); // (both sides)
  }
}
// a planter box with a shrub or two
export function planter(B, m, w, d, h, rnd, col = [0.42, 0.3, 0.2]) {
  B.at(m);
  B.colour(...col).box(-w / 2, 0, -d / 2, w / 2, h, d / 2);
  B.colour(col[0] * 0.75, col[1] * 0.75, col[2] * 0.75).box(-w / 2 - 0.02, h - 0.04, -d / 2 - 0.02, w / 2 + 0.02, h, d / 2 + 0.02);
  B.colour(0.25, 0.18, 0.12).box(-w / 2 + 0.04, h - 0.06, -d / 2 + 0.04, w / 2 - 0.04, h - 0.03, d / 2 - 0.04); // (soil)
  for (let x = -w / 2 + 0.3; x < w / 2; x += 0.55) shrub(B, x, h - 0.05, 0, Math.min(0.32, d * 0.6), rnd);
  return [w, d, h];
}
// a white styrofoam box of greens (a rooftop vegetable plot)
export function styroBox(B, m, rnd) {
  B.at(m);
  B.colour(0.93, 0.93, 0.9).box(-0.3, 0, -0.2, 0.3, 0.28, 0.2);
  B.colour(0.3, 0.22, 0.15).box(-0.27, 0.22, -0.17, 0.27, 0.26, 0.17);
  for (let i = 0; i < 4; i++) { const f = 0.85 + rnd() * 0.3; B.colour(0.35 * f, 0.6 * f, 0.25 * f); ball(B, -0.2 + i * 0.13, 0.3, (rnd() - 0.5) * 0.15, 0.09, 5, 1.2); }
  return [0.6, 0.4, 0.4];
}
// an oil drum (ribbed), painted `col`, rust at the bottom
export function drum(B, m, col, rnd) {
  B.at(m);
  B.colour(...col).cyl(0, 0, 0.29, 0.06, 0.88, 12);
  B.colour(0.38, 0.24, 0.15).cyl(0, 0, 0.295, 0, 0.08, 12, { open: true });
  for (const y of [0.3, 0.6]) B.colour(col[0] * 0.8, col[1] * 0.8, col[2] * 0.8).cyl(0, 0, 0.3, y, y + 0.03, 12, { open: true });
  B.colour(0.3, 0.3, 0.3).cyl(0.15, 0.05, 0.03, 0.88, 0.9, 6);
  return [0.6, 0.6, 0.9];
}
// a park bench: concrete feet, wooden slats
export function bench(B, m, len = 1.8) {
  B.at(m);
  for (const x of [-len / 2 + 0.2, len / 2 - 0.2]) { B.colour(0.6, 0.58, 0.55).box(x - 0.06, 0, -0.22, x + 0.06, 0.42, 0.22); B.box(x - 0.06, 0.42, 0.16, x + 0.06, 0.85, 0.24); }
  for (let i = 0; i < 4; i++) B.colour(0.55, 0.36, 0.2).box(-len / 2, 0.42, -0.22 + i * 0.1, len / 2, 0.45, -0.14 + i * 0.1);
  for (let i = 0; i < 2; i++) B.colour(0.5, 0.33, 0.19).box(-len / 2, 0.58 + i * 0.14, 0.2, len / 2, 0.68 + i * 0.14, 0.23);
  return [len, 0.48, 0.85];
}
// a pallet with crates on it
export function crates(B, m, rnd, n = 3) {
  B.at(m);
  B.colour(0.55, 0.42, 0.28);
  for (let i = 0; i < 3; i++) B.box(-0.6, 0, -0.5 + i * 0.44, 0.6, 0.1, -0.38 + i * 0.44);
  for (let i = 0; i < 5; i++) B.box(-0.6 + i * 0.28, 0.1, -0.5, -0.5 + i * 0.28, 0.14, 0.5);
  let h = 0.14;
  for (let i = 0; i < n; i++) {
    const f = 0.85 + rnd() * 0.3, x = i % 2 ? 0.28 : -0.28, y = 0.14 + Math.floor(i / 2) * 0.42;
    B.colour(0.66 * f, 0.5 * f, 0.32 * f).box(x - 0.28, y, -0.36, x + 0.27, y + 0.4, 0.36);
    B.colour(0.45 * f, 0.33 * f, 0.2 * f).box(x - 0.285, y + 0.17, -0.365, x + 0.275, y + 0.23, 0.365);
    h = Math.max(h, y + 0.4);
  }
  return [1.2, 1.0, h];
}
