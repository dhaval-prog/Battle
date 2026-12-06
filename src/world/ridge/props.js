// Verdant Ridge's props, built from the kit (kit.js): vehicles, street lights, fences, market stalls, shipping
// containers, the quarry's machines, boats, docks, bridges, rocks, a playground. Each is solid where it
// should give cover. pos(x, z) gives the ground height (plan.heightAt) so props sit on the ground.
import * as THREE from 'three';
import { FURNITURE as F } from './buildings.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const CAR_COLORS = [0xe63946, 0x1d70b8, 0xf4a261, 0x2a9d8f, 0xffffff, 0x222222, 0xffd166, 0x8338ec, 0x06d6a0, 0xc0c0c0];

// A car (4.2 m), its front to +z.
export function car(k, x, y, z, yaw, color) {
  k.push(x, y, z, yaw);
  const w = 0.9;
  // Body: lower block with a sloped bonnet and boot, cabin with sloped screens.
  k.hexa([V3(-w, 0.32, -2.1), V3(w, 0.32, -2.1), V3(w, 0.32, 2.1), V3(-w, 0.32, 2.1), V3(-w + 0.05, 0.92, -2.05), V3(w - 0.05, 0.92, -2.05), V3(w - 0.05, 0.85, 2.1), V3(-w + 0.05, 0.85, 2.1)], 'car', color);
  k.hexa([V3(-w + 0.08, 0.92, -1.3), V3(w - 0.08, 0.92, -1.3), V3(w - 0.08, 0.9, 0.9), V3(-w + 0.08, 0.9, 0.9), V3(-w + 0.16, 1.42, -0.95), V3(w - 0.16, 1.42, -0.95), V3(w - 0.16, 1.42, 0.35), V3(-w + 0.16, 1.42, 0.35)], 'car', color);
  // Windows (dark glass, not breakable: they're part of the car's cover).
  k.face([V3(-w + 0.1, 0.95, 0.93), V3(w - 0.1, 0.95, 0.93), V3(w - 0.17, 1.4, 0.38), V3(-w + 0.17, 1.4, 0.38)], 'dark', 0x8fb8d8);
  k.face([V3(w - 0.1, 0.95, -1.33), V3(-w + 0.1, 0.95, -1.33), V3(-w + 0.17, 1.4, -0.98), V3(w - 0.17, 1.4, -0.98)], 'dark', 0x8fb8d8);
  for (const s of [-1, 1]) k.face(s > 0 ? [V3(s * (w - 0.07), 0.96, -1.25), V3(s * (w - 0.07), 0.96, 0.85), V3(s * (w - 0.15), 1.38, 0.32), V3(s * (w - 0.15), 1.38, -0.92)] : [V3(s * (w - 0.07), 0.96, 0.85), V3(s * (w - 0.07), 0.96, -1.25), V3(s * (w - 0.15), 1.38, -0.92), V3(s * (w - 0.15), 1.38, 0.32)], 'dark', 0x8fb8d8);
  // Wheels, lights, bumpers.
  for (const [wx, wz] of [[-w, -1.35], [w, -1.35], [-w, 1.35], [w, 1.35]]) {
    k.cyl(wx + (wx > 0 ? -0.12 : -0.12), 0.34, wz, 0.34, 0.24, 'dark', 0xffffff, { axis: 'x', n: 10 });
    k.cyl(wx + (wx > 0 ? 0.11 : -0.13), 0.34, wz, 0.18, 0.02, 'steel', 0xd0d0d0, { axis: 'x', n: 8 });
  }
  k.box(-w - 0.02, 0.3, 2.08, w + 0.02, 0.5, 2.2, 'dark', 0xffffff); k.box(-w - 0.02, 0.3, -2.2, w + 0.02, 0.5, -2.08, 'dark', 0xffffff);
  for (const s of [-1, 1]) { k.box(s * 0.62 - 0.18, 0.62, 2.08, s * 0.62 + 0.18, 0.74, 2.12, 'light', 0xffffff); k.box(s * 0.65 - 0.15, 0.62, -2.12, s * 0.65 + 0.15, 0.74, -2.07, 'paint', 0xd00000); }
  k.pop();
}
// A military truck (6.8 m) with a canvas back.
export function truck(k, x, y, z, yaw, color = 0x556b2f) {
  k.push(x, y, z, yaw);
  k.box(-1.15, 0.55, -3.4, 1.15, 0.85, 3.3, 'steel', 0x333333);
  k.box(-1.15, 0.85, 1.3, 1.15, 2.5, 3.2, 'car', color);
  k.face([V3(-1.0, 1.7, 3.21), V3(1.0, 1.7, 3.21), V3(1.0, 2.35, 3.21), V3(-1.0, 2.35, 3.21)], 'dark', 0x8fb8d8);
  k.box(-1.2, 0.85, -3.4, 1.2, 1.4, 1.2, 'car', color);
  k.hexa([V3(-1.2, 1.4, -3.4), V3(1.2, 1.4, -3.4), V3(1.2, 1.4, 1.2), V3(-1.2, 1.4, 1.2), V3(-1.2, 2.9, -3.4), V3(1.2, 2.9, -3.4), V3(1.2, 2.9, 1.2), V3(-1.2, 2.9, 1.2)], 'fabric', 0x6b7a3f, '-y');
  for (const wz of [-2.6, -1.4, 2.2]) for (const s of [-1, 1]) k.cyl(s * 1.0 - 0.17, 0.5, wz, 0.5, 0.34, 'dark', 0xffffff, { axis: 'x', n: 10 });
  k.pop();
}
// A jeep.
export function jeep(k, x, y, z, yaw, color = 0x6b8e23) {
  k.push(x, y, z, yaw);
  k.box(-0.9, 0.45, -1.9, 0.9, 1.15, 1.9, 'car', color);
  k.box(-0.85, 1.15, -1.0, 0.85, 1.2, 1.0, 'dark', 0x333333);
  k.box(-0.86, 1.2, 0.7, 0.86, 1.75, 0.78, 'steel', 0x444444);
  k.cyl(0, 0.9, -2.0, 0.38, 0.22, 'dark', 0xffffff, { axis: 'z', n: 10 });
  for (const [wx, wz] of [[-0.95, -1.25], [0.95, -1.25], [-0.95, 1.25], [0.95, 1.25]]) k.cyl(wx - 0.15, 0.42, wz, 0.42, 0.3, 'dark', 0xffffff, { axis: 'x', n: 10 });
  k.pop();
}
// A street light: pole and an arm with a lamp, the arm over +z.
export function streetLight(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  k.cyl(0, 0, 0, 0.16, 0.35, 'concrete', 0xb0b0b0, { n: 8 });
  k.cyl(0, 0.35, 0, 0.08, 5.6, 'steel', 0x3d4a57, { n: 8, r2: 0.06 });
  k.box(-0.05, 5.8, 0, 0.05, 5.9, 1.5, 'steel', 0x3d4a57);
  k.box(-0.22, 5.68, 1.2, 0.22, 5.86, 1.85, 'paint', 0x3d4a57);
  k.box(-0.18, 5.62, 1.26, 0.18, 5.68, 1.8, 'light', 0xffffff);
  k.pop();
}
// Picket fence from a to b (low: you can step over it at a gap only; it gives low cover).
export function picketFence(k, ax, az, bx, bz, ground, color = 0xffffff) {
  const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 0.22)), yaw = Math.atan2(bx - ax, bz - az);
  const y = ground((ax + bx) / 2, (az + bz) / 2);
  k.push(ax, y, az, yaw);
  for (let i = 0; i <= n; i++) { const t = (i / n) * L; k.box(-0.035, 0, t - 0.05, 0.035, 0.95, t + 0.05, 'paint', color); }
  for (const h of [0.3, 0.72]) k.box(-0.05, h, 0, -0.035, h + 0.08, L, 'paint', color);
  k.pop();
}
// Chain-link fence with posts from a to b (see-through; bullets and the view pass, bodies don't).
export function chainFence(k, ax, az, bx, bz, ground, h = 2.6) {
  const L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), n = Math.max(1, Math.round(L / 3));
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
    k.frame(x, ground(x, z) - 0.2, z, yaw); k.cyl(0, 0, 0, 0.05, h + 0.2, 'steel', 0x8c959d, { n: 6 });
  }
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1;
    const y0 = ground(x0, z0), y1 = ground(x1, z1);
    k.frame(0, 0, 0, 0);
    k.face([V3(x0, y0 + 0.05, z0), V3(x1, y1 + 0.05, z1), V3(x1, y1 + h, z1), V3(x0, y0 + h, z0)], 'chain', 0xb8c2cc);
    k.face([V3(x1, y1 + 0.05, z1), V3(x0, y0 + 0.05, z0), V3(x0, y0 + h, z0), V3(x1, y1 + h, z1)], 'chain', 0xb8c2cc);
    // Barbed wire on top.
    k.box(Math.min(x0, x1) - 0.02, Math.min(y0, y1) + h + 0.12, Math.min(z0, z1) - 0.02, Math.max(x0, x1) + 0.02, Math.max(y0, y1) + h + 0.16, Math.max(z0, z1) + 0.02, 'steel', 0x6c757d);
  }
}
// A shipping container (6 x 2.44 x 2.6 m) along z; open: its +z doors swung open, hollow inside.
export function container(k, x, y, z, yaw, color, open = false) {
  k.push(x, y, z, yaw);
  const w = 1.22, l = 3.0, h = 2.6, t = 0.08;
  if (!open) k.box(-w, 0, -l, w, h, l, 'metal', color);
  else {
    k.box(-w, 0, -l, w, 0.12, l, 'wood', 0x8d6e63);
    k.box(-w, h - t, -l, w, h, l, 'metal', color);
    k.box(-w, 0, -l, -w + t, h, l, 'metal', color); k.box(w - t, 0, -l, w, h, l, 'metal', color);
    k.box(-w, 0, -l, w, h, -l + t, 'metal', color);
    k.box(-w - 1.15, 0.05, l - 0.05, -w, h - 0.05, l + 0.03, 'metal', color); k.box(w, 0.05, l - 0.05, w + 1.15, h - 0.05, l + 0.03, 'metal', color);
  }
  for (const s of [-1, 1]) for (const e of [-1, 1]) k.box(s * w - 0.08 * (s > 0 ? 1 : 0), 0, e * l - 0.08 * (e > 0 ? 1 : 0), s * w + 0.08 * (s < 0 ? 1 : 0), h, e * l + 0.08 * (e < 0 ? 1 : 0), 'steel', 0x444444);
  k.pop();
}
// Market stall: a table of produce under a striped canopy on four poles.
export function stall(k, x, y, z, yaw, color) {
  k.push(x, y, z, yaw);
  for (const [px, pz] of [[-1.3, -0.9], [1.3, -0.9], [-1.3, 0.9], [1.3, 0.9]]) k.box(px - 0.04, 0, pz - 0.04, px + 0.04, pz < 0 ? 2.5 : 2.2, pz + 0.04, 'wood', 0x8d6e63);
  k.hexa([V3(-1.5, 2.5, -1.1), V3(1.5, 2.5, -1.1), V3(1.5, 2.2, 1.2), V3(-1.5, 2.2, 1.2), V3(-1.5, 2.55, -1.1), V3(1.5, 2.55, -1.1), V3(1.5, 2.25, 1.2), V3(-1.5, 2.25, 1.2)], 'fabric', color);
  k.box(-1.3, 0, 0.2, 1.3, 0.85, 0.9, 'wood', 0xb08968);
  const goods = [0xe74c3c, 0xf39c12, 0x27ae60, 0xf1c40f, 0x8e44ad];
  for (let i = 0; i < 5; i++) k.box(-1.2 + i * 0.5, 0.85, 0.28, -0.8 + i * 0.5, 1.02, 0.82, 'paint', goods[(i + Math.round(x)) % goods.length]);
  F.crate(k, -0.9, 0, -0.5, 0.55); F.crate(k, 0.8, 0, -0.55, 0.55, 0.3);
  k.pop();
}
export function bench(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  k.box(-0.8, 0.42, -0.22, 0.8, 0.47, 0.22, 'wood', 0xa47148); k.box(-0.8, 0.5, -0.24, 0.8, 0.85, -0.2, 'wood', 0xa47148);
  for (const s of [-1, 1]) k.box(s * 0.7 - 0.04, 0, -0.22, s * 0.7 + 0.04, 0.46, 0.2, 'steel', 0x2c3e50);
  k.pop();
}
// Playground: swings, a slide and a climbing frame.
export function playground(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  k.box(-7, 0, -5, 7, 0.04, 5, 'fabric', 0xe9c46a);
  // Swings.
  for (const s of [-1, 1]) k.hexa([V3(-3.4 + s * 0, 0, -2.6 + s * 0.6 - 0.05), V3(-3.3, 0, -2.6 + s * 0.6 - 0.05), V3(-3.3, 0, -2.6 + s * 0.6 + 0.05), V3(-3.4, 0, -2.6 + s * 0.6 + 0.05), V3(-3.4, 2.4, -2.6 - 0.05), V3(-3.3, 2.4, -2.6 - 0.05), V3(-3.3, 2.4, -2.6 + 0.05), V3(-3.4, 2.4, -2.6 + 0.05)], 'steel', 0xe63946);
  for (const s of [-1, 1]) k.hexa([V3(2.3, 0, -2.6 + s * 0.6 - 0.05), V3(2.4, 0, -2.6 + s * 0.6 - 0.05), V3(2.4, 0, -2.6 + s * 0.6 + 0.05), V3(2.3, 0, -2.6 + s * 0.6 + 0.05), V3(2.3, 2.4, -2.6 - 0.05), V3(2.4, 2.4, -2.6 - 0.05), V3(2.4, 2.4, -2.6 + 0.05), V3(2.3, 2.4, -2.6 + 0.05)], 'steel', 0xe63946);
  k.box(-3.4, 2.35, -2.65, 2.4, 2.45, -2.55, 'steel', 0xe63946);
  for (const sx of [-1.8, 0.8]) { k.box(sx - 0.01, 0.55, -2.62, sx + 0.01, 2.35, -2.58, 'steel', 0x999999); k.box(sx + 0.59, 0.55, -2.62, sx + 0.61, 2.35, -2.58, 'steel', 0x999999); k.box(sx - 0.05, 0.5, -2.8, sx + 0.65, 0.56, -2.4, 'paint', 0x2a9d8f); }
  // Slide with a ladder platform.
  k.box(3.5, 0, 1.0, 4.7, 1.8, 2.2, 'paint', 0x3a86ff);
  k.stairs(3.6, 4.6, 3.6, 0, 6, 0.3, 0.23, 'paint', 0xffbe0b, -1);
  k.hexa([V3(3.6, 1.8, 1.0), V3(4.6, 1.8, 1.0), V3(4.6, 0.1, -2.6), V3(3.6, 0.1, -2.6), V3(3.6, 1.9, 1.0), V3(4.6, 1.9, 1.0), V3(4.6, 0.2, -2.6), V3(3.6, 0.2, -2.6)], 'paint', 0xff006e);
  // Climbing frame.
  for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) k.box(-5.5 + i * 0.8 - 0.03, 0, 1.2 + j * 0.8 - 0.03, -5.5 + i * 0.8 + 0.03, 1.6, 1.2 + j * 0.8 + 0.03, 'steel', 0x8338ec);
  k.box(-5.55, 1.6, 1.15, -3.05, 1.66, 2.85, 'steel', 0x8338ec);
  k.pop();
}
// Concrete jersey barrier (2 m).
export function barrier(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  k.hexa([V3(-0.3, 0, -1), V3(0.3, 0, -1), V3(0.3, 0, 1), V3(-0.3, 0, 1), V3(-0.12, 0.85, -1), V3(0.12, 0.85, -1), V3(0.12, 0.85, 1), V3(-0.12, 0.85, 1)], 'concrete', 0xd8d8d8);
  k.pop();
}
// Sandbag wall (2 m), knee to chest height.
export function sandbags(k, x, y, z, yaw, rows = 3) {
  k.push(x, y, z, yaw);
  for (let r = 0; r < rows; r++) for (let i = 0; i < 4; i++) { const o = (r % 2) * 0.25; k.box(-1 + i * 0.5 + o - 0.24, r * 0.25, -0.3, -1 + i * 0.5 + o + 0.24, r * 0.25 + 0.24, 0.3, 'fabric', 0xc2b280); }
  k.pop();
}
// Radar: a dish on a turntable on a lattice base.
export function radar(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  k.box(-2, 0, -2, 2, 0.4, 2, 'concrete', 0xc0c0c0);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.hexa([V3(a * 1.6 - 0.08, 0.4, b * 1.6 - 0.08), V3(a * 1.6 + 0.08, 0.4, b * 1.6 - 0.08), V3(a * 1.6 + 0.08, 0.4, b * 1.6 + 0.08), V3(a * 1.6 - 0.08, 0.4, b * 1.6 + 0.08),
    V3(a * 0.5 - 0.06, 5, b * 0.5 - 0.06), V3(a * 0.5 + 0.06, 5, b * 0.5 - 0.06), V3(a * 0.5 + 0.06, 5, b * 0.5 + 0.06), V3(a * 0.5 - 0.06, 5, b * 0.5 + 0.06)], 'steel', 0xdcdde1);
  k.cyl(0, 5, 0, 0.7, 0.6, 'steel', 0x7f8c8d, { n: 10 });
  k.push(0, 6.5, 0, 0);
  // Dish: a shallow cone facing +z, tilted up.
  const n = 14, R = 2.6;
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
    const P = (a, r, d) => V3(Math.cos(a) * r, Math.sin(a) * r * 0.9 + 0.6, d - r * r * 0.12);
    k.face([P(a0, 0, 0.3), P(a0, R, 0.3), P(a1, R, 0.3)], 'paint', 0xf5f6fa); k.face([P(a0, 0, 0.3), P(a1, R, 0.3), P(a0, R, 0.3)], 'paint', 0xe1e1e1);
  }
  k.box(-0.06, 0.6, 0.3, 0.06, 0.72, 1.9, 'steel', 0x7f8c8d); k.cyl(0, 0.66, 1.9, 0.15, 0.3, 'paint', 0xc0392b, { axis: 'z', n: 8 });
  k.pop();
  k.pop();
}
// Lattice communication tower (h m) with red and white bands and antennas.
export function commTower(k, x, y, z, h = 26) {
  k.push(x, y, z, 0);
  const seg = 8;
  for (let i = 0; i < seg; i++) {
    const y0 = (i / seg) * h, y1 = ((i + 1) / seg) * h, r0 = 1.6 * (1 - (i / seg) * 0.75), r1 = 1.6 * (1 - ((i + 1) / seg) * 0.75), c = i % 2 ? 0xffffff : 0xe74c3c;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.hexa([V3(a * r0 - 0.07, y0, b * r0 - 0.07), V3(a * r0 + 0.07, y0, b * r0 - 0.07), V3(a * r0 + 0.07, y0, b * r0 + 0.07), V3(a * r0 - 0.07, y0, b * r0 + 0.07),
      V3(a * r1 - 0.06, y1, b * r1 - 0.06), V3(a * r1 + 0.06, y1, b * r1 - 0.06), V3(a * r1 + 0.06, y1, b * r1 + 0.06), V3(a * r1 - 0.06, y1, b * r1 + 0.06)], 'steel', c);
    k.box(-r1, y1 - 0.06, -r1, r1, y1, -r1 + 0.06, 'steel', 0xbdc3c7); k.box(-r1, y1 - 0.06, r1 - 0.06, r1, y1, r1, 'steel', 0xbdc3c7);
  }
  k.cyl(0, h, 0, 0.05, 4, 'steel', 0xbdc3c7, { n: 6 }); k.cyl(0.3, h - 3, 0.3, 0.25, 1.2, 'paint', 0xffffff, { n: 8 });
  k.box(-0.15, h + 3.9, -0.15, 0.15, h + 4.2, 0.15, 'light', 0xff4040);
  k.pop();
}
// Excavator on tracks, its arm reaching forwards (+z) and down.
export function excavator(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  for (const s of [-1, 1]) { k.box(s * 1.3 - 0.4, 0, -2, s * 1.3 + 0.4, 0.9, 2, 'dark', 0xffffff); }
  k.box(-1.1, 0.9, -1.8, 1.1, 1.1, 1.6, 'steel', 0x333333);
  k.box(-1.5, 1.1, -2.3, 1.5, 2.2, 1.3, 'paint', 0xf4b400);
  k.box(-1.4, 2.2, -0.2, 0.2, 3.6, 1.3, 'paint', 0xf4b400);
  k.face([V3(-1.3, 2.4, 1.31), V3(0.1, 2.4, 1.31), V3(0.1, 3.5, 1.31), V3(-1.3, 3.5, 1.31)], 'dark', 0x8fb8d8);
  k.box(-1.5, 1.1, -2.6, 1.5, 2.0, -2.2, 'steel', 0x555555);
  // Boom and stick.
  k.hexa([V3(0.4, 1.9, 0.6), V3(1.0, 1.9, 0.6), V3(1.0, 2.3, 0.6), V3(0.4, 2.3, 0.6), V3(0.45, 4.6, 3.8), V3(0.95, 4.6, 3.8), V3(0.95, 4.95, 3.8), V3(0.45, 4.95, 3.8)].map((v, i) => [0, 1, 2, 3, 4, 5, 6, 7][i] !== undefined ? v : v), 'paint', 0xf4b400);
  k.hexa([V3(0.45, 4.6, 3.6), V3(0.95, 4.6, 3.6), V3(0.95, 4.95, 3.6), V3(0.45, 4.95, 3.6), V3(0.5, 1.4, 5.6), V3(0.9, 1.4, 5.6), V3(0.9, 1.7, 5.6), V3(0.5, 1.7, 5.6)], 'paint', 0xf4b400);
  k.hexa([V3(0.2, 0.3, 5.2), V3(1.2, 0.3, 5.2), V3(1.2, 0.3, 6.2), V3(0.2, 0.3, 6.2), V3(0.2, 1.5, 5.3), V3(1.2, 1.5, 5.3), V3(1.2, 1.5, 5.9), V3(0.2, 1.5, 5.9)], 'steel', 0x555555);
  k.pop();
}
// Dump truck with a tipping body full of rock.
export function dumpTruck(k, x, y, z, yaw) {
  k.push(x, y, z, yaw);
  for (const wz of [-2.4, 2.2]) for (const s of [-1, 1]) k.cyl(s * 1.4 - 0.3, 0.95, wz, 0.95, 0.6, 'dark', 0xffffff, { axis: 'x', n: 12 });
  k.box(-1.3, 0.9, -3.4, 1.3, 1.5, 3.4, 'steel', 0x333333);
  k.box(-1.4, 1.5, 1.6, 0.4, 3.4, 3.4, 'paint', 0xe67e22);
  k.face([V3(-1.3, 2.5, 3.41), V3(0.3, 2.5, 3.41), V3(0.3, 3.2, 3.41), V3(-1.3, 3.2, 3.41)], 'dark', 0x8fb8d8);
  k.hexa([V3(-1.6, 1.5, -3.6), V3(1.6, 1.5, -3.6), V3(1.6, 1.5, 1.4), V3(-1.6, 1.5, 1.4), V3(-1.7, 3.1, -3.9), V3(1.7, 3.1, -3.9), V3(1.7, 3.3, 1.4), V3(-1.7, 3.3, 1.4)], 'metal', 0xe67e22);
  k.pop();
}
// Conveyor on legs, rising along +z.
export function conveyor(k, x, y, z, yaw, len = 14, rise = 6) {
  k.push(x, y, z, yaw);
  k.hexa([V3(-0.5, 0.8, 0), V3(0.5, 0.8, 0), V3(0.5, rise, len), V3(-0.5, rise, len), V3(-0.5, 1.1, 0), V3(0.5, 1.1, 0), V3(0.5, rise + 0.3, len), V3(-0.5, rise + 0.3, len)], 'steel', 0x5d6d7e);
  for (let i = 1; i <= 3; i++) { const t = i / 3.6, yy = 0.8 + (rise - 0.8) * t; for (const s of [-1, 1]) k.box(s * 0.45 - 0.06, 0, t * len - 0.06, s * 0.45 + 0.06, yy, t * len + 0.06, 'steel', 0xf39c12); }
  k.pop();
}
// Rowing boat / motor boat on the water.
export function boat(k, x, y, z, yaw, color = 0xffffff, len = 4.2) {
  k.push(x, y, z, yaw);
  const w = 0.75, l = len / 2;
  k.hexa([V3(-w * 0.5, -0.3, -l), V3(w * 0.5, -0.3, -l), V3(0.05, -0.3, l), V3(-0.05, -0.3, l), V3(-w, 0.35, -l), V3(w, 0.35, -l), V3(0.1, 0.45, l + 0.3), V3(-0.1, 0.45, l + 0.3)], 'car', color);
  k.box(-w + 0.05, 0.3, -l + 0.1, w - 0.05, 0.36, l - 0.4, 'wood', 0xb08968);
  k.box(-w + 0.1, 0.36, -0.2, w - 0.1, 0.45, 0.2, 'wood', 0x8d6e63);
  k.box(-0.18, 0.2, -l - 0.4, 0.18, 0.75, -l, 'dark', 0x333333);
  k.pop();
}
// A wooden dock from (x, z) out along +z (len) at deck height y, on posts.
export function dock(k, x, y, z, yaw, len = 9, w = 2.2) {
  k.push(x, y, z, yaw);
  k.box(-w / 2, -0.18, 0, w / 2, 0, len, 'wood', 0xb08968);
  for (let t = 0; t <= len; t += 2.25) for (const s of [-1, 1]) k.cyl(s * (w / 2 - 0.1), -2.2, t, 0.11, 2.6, 'wood', 0x6d4c41, { n: 6 });
  k.pop();
}
// A bridge (deck y, along +z, len, width w) with railings, and ramps down to the ground at each end.
export function bridge(k, x, y, z, yaw, len, w, ground, road = true) {
  k.push(x, 0, z, yaw);
  const ramp = road ? 7 : 4;
  const endY = [ground(x - Math.sin(yaw) * (len / 2 + ramp), z - Math.cos(yaw) * (len / 2 + ramp)), ground(x + Math.sin(yaw) * (len / 2 + ramp), z + Math.cos(yaw) * (len / 2 + ramp))];
  const L = len / 2;
  // Deck.
  k.box(-w / 2, y - 0.45, -L, w / 2, y, L, road ? 'concrete' : 'wood', road ? 0xc9c9c9 : 0xb08968);
  // Ramps.
  for (const [s, ey] of [[-1, endY[0]], [1, endY[1]]]) {
    const z0 = s * L, z1 = s * (L + ramp);
    const c = s < 0
      ? [V3(-w / 2, ey - 0.6, z1), V3(w / 2, ey - 0.6, z1), V3(w / 2, y - 0.45, z0), V3(-w / 2, y - 0.45, z0), V3(-w / 2, ey + 0.02, z1), V3(w / 2, ey + 0.02, z1), V3(w / 2, y, z0), V3(-w / 2, y, z0)]
      : [V3(-w / 2, y - 0.45, z0), V3(w / 2, y - 0.45, z0), V3(w / 2, ey - 0.6, z1), V3(-w / 2, ey - 0.6, z1), V3(-w / 2, y, z0), V3(w / 2, y, z0), V3(w / 2, ey + 0.02, z1), V3(-w / 2, ey + 0.02, z1)];
    k.hexa(c, road ? 'concrete' : 'wood', road ? 0xc9c9c9 : 0xb08968);
  }
  // Railings / parapets.
  for (const sx of [-1, 1]) {
    if (road) k.box(sx * w / 2 - (sx > 0 ? 0.3 : 0), y, -L, sx * w / 2 + (sx < 0 ? 0.3 : 0), y + 0.95, L, 'concrete', 0xe0e0e0);
    else {
      k.box(sx * w / 2 - 0.05, y + 0.95, -L, sx * w / 2 + 0.05, y + 1.05, L, 'wood', 0x795548);
      for (let t = -L; t <= L; t += 1.5) k.box(sx * w / 2 - 0.05, y, t - 0.05, sx * w / 2 + 0.05, y + 1.0, t + 0.05, 'wood', 0x795548);
    }
  }
  // Piers.
  for (const t of road ? [-L * 0.45, L * 0.45] : [0]) k.box(-w / 2 + 0.4, -3, t - 0.5, w / 2 - 0.4, y - 0.45, t + 0.5, road ? 'concrete' : 'wood', road ? 0xb0b0b0 : 0x6d4c41);
  if (road) for (const t of [-L, L]) for (const sx of [-1, 1]) streetLight(k, sx * (w / 2 - 0.1), y + 0.95, t, sx > 0 ? -Math.PI / 2 : Math.PI / 2);
  k.pop();
}
// Rock: a lumpy boulder (an icosahedron pushed in and out by noise, flattened underneath), sunk into the
// ground; now and then a smaller one leaning on it. Cover and sniper perches.
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), P = g.attributes.position; return Array.from({ length: P.count }, (_, i) => V3(P.getX(i), P.getY(i), P.getZ(i))); })();
export function rock(k, x, y, z, s, seed) {
  const r = (i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return v - Math.floor(v); };
  const tint = [0xb8b2ac, 0xa9a49e, 0xc2bab0, 0x9f9a96][Math.floor(r(50) * 4)];
  const lump = (px, py, pz, size, sd, sx, sy, sz) => {
    const bump = (v) => 1 + 0.22 * Math.sin(v.x * 2.7 + sd) * Math.cos(v.z * 3.1 + sd * 1.7) + 0.12 * Math.sin(v.y * 5.3 + sd * 2.3);
    const pts = ICO.map((v) => { const b = bump(v); return V3(px + v.x * b * size * sx, py + Math.max(-0.25, v.y) * b * size * sy, pz + v.z * b * size * sz); });
    for (let i = 0; i < pts.length; i += 3) k.face([pts[i], pts[i + 1], pts[i + 2]], 'rock', tint);
  };
  k.push(x, y - 0.15 * s, z, r(0) * Math.PI * 2);
  lump(0, 0.25 * s, 0, s, seed, 1.1 + r(1) * 0.4, 0.7 + r(2) * 0.5, 0.9 + r(3) * 0.3);
  if (r(40) > 0.45) lump((r(41) - 0.5) * s * 1.6, 0.15 * s, s * 0.95, s * 0.5, seed + 3, 1, 0.8, 1);
  k.pop();
}
export function trashBin(k, x, y, z, color = 0x2e7d32) { k.cyl(x, y, z, 0.32, 1.0, 'paint', color, { n: 8 }); k.cyl(x, y + 1.0, z, 0.36, 0.08, 'paint', 0x1b5e20, { n: 8 }); }
export function hydrant(k, x, y, z) { k.cyl(x, y, z, 0.13, 0.7, 'paint', 0xd62828, { n: 8 }); k.cyl(x, y + 0.7, z, 0.15, 0.12, 'paint', 0xd62828, { n: 8, r2: 0.05 }); }
export function signPost(k, x, y, z, yaw, word) {
  k.push(x, y, z, yaw);
  k.box(-0.05, 0, -0.05, 0.05, 2.3, 0.05, 'steel', 0x666666);
  k.sign(0, 2.6, 0.06, 2.4, 0.6, word);
  k.pop();
}
export { CAR_COLORS };
