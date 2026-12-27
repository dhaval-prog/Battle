// The street's cloth, all in one mesh that moves in the wind in its shader (each vertex pushed along its normal, more
// the further from where it's held: kflap) and tears when shot (ktear: ribbons cut out of it from its free edge,
// flapping harder; world/street/break.js's shot and blast pass it on):
//  - Awnings over the shop windows: striped or plain in a few colours, short or long, sagging, some old and torn,
//    some rolled up against the wall.
//  - Laundry on lines strung across the narrow alleys: shirts, towels, sheets pegged on.
//  - Strings of little flags across the market lane.
//  - Tarps (world/street/furniture.js's market stalls and the covered stacks in the yard: Fabric.sheet).
// Seen only (not solid): bullets pass through it, tearing it as they go. Put back whole by reset (a new round).
//   new Fabric({ lite }) .sheet(m, w, d, opts) .hang(m, w, h, opts) .rope(pts)   .build(scene, layout, town, ops)
//   .shot(from, dir, t) -> torn or not   .blast(at, r)   .update(dt)   .reset()
import * as THREE from 'three';
import { toonRamp } from '../look.js';
import { Builder, seeded, place } from './build.js';
import { STREET } from './layout.js';
import { streetZones, zoneAt } from './ground.js';

export const FABRIC = {
  wind: { amp: 0.06, speed: 2.2, gust: 0.4 }, // m the free edge moves; how fast; how much gusts add
  tear: { shot: 0.34, blast: 0.7, flap: 2.2 }, // how much a shot or a blast tears; how much harder a torn one flaps
  awning: { chance: 0.55, out: [0.8, 1.3], drop: 0.45, valance: 0.22, rise: 0.45 },
  laundry: { y: [3.1, 3.8], every: 5, max: 9 },
};
const STRIPES = [[[0.85, 0.2, 0.18], [0.96, 0.94, 0.88]], [[0.15, 0.45, 0.3], [0.94, 0.92, 0.86]], [[0.2, 0.35, 0.7], [0.95, 0.95, 0.92]], [[0.95, 0.7, 0.15], [0.98, 0.95, 0.85]], [[0.55, 0.25, 0.55], [0.92, 0.88, 0.92]]];
const PLAIN = [[0.82, 0.32, 0.2], [0.2, 0.5, 0.55], [0.32, 0.36, 0.42], [0.72, 0.62, 0.28], [0.5, 0.2, 0.22]];
const CLOTHES = [[0.92, 0.92, 0.9], [0.3, 0.45, 0.75], [0.9, 0.55, 0.6], [0.95, 0.85, 0.3], [0.35, 0.65, 0.45], [0.2, 0.2, 0.25], [0.85, 0.4, 0.25], [0.6, 0.75, 0.9]];

const _o = new THREE.Vector3(), _d = new THREE.Vector3();
function hitBox(o, d, c, h, far) {
  let t0 = 0, t1 = far;
  for (const a of ['x', 'y', 'z']) {
    const lo = c[a] - h[a], hi = c[a] + h[a];
    if (Math.abs(d[a]) < 1e-9) { if (o[a] < lo || o[a] > hi) return Infinity; continue; }
    let ta = (lo - o[a]) / d[a], tb = (hi - o[a]) / d[a]; if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return Infinity;
  }
  return t0;
}

export function fabricMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp(), side: THREE.DoubleSide });
  m.userData.time = { value: 0 }; m.userData.gust = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.kTime = m.userData.time; sh.uniforms.kGust = m.userData.gust;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 kcloth; uniform float kTime; uniform float kGust; varying vec2 vKU; varying float vKT; varying float vKS;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
// kcloth: x how free (0 held .. 1 its loose edge), y its own seed, z how torn
float fr = kcloth.x, sd = kcloth.y, tr = kcloth.z;
float wv = sin(kTime * ${FABRIC.wind.speed.toFixed(2)} + sd * 6.28 + position.x * 0.9 + position.z * 0.7) * 0.7 + sin(kTime * ${(FABRIC.wind.speed * 2.3).toFixed(2)} + sd * 13.0 + position.y * 2.0) * 0.3;
transformed += objectNormal * wv * fr * ${FABRIC.wind.amp.toFixed(3)} * (1.0 + kGust * ${FABRIC.wind.gust.toFixed(2)} * 3.0) * (1.0 + tr * ${FABRIC.tear.flap.toFixed(2)});
vKU = uv; vKT = tr; vKS = sd;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vKU; varying float vKT; varying float vKS;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
// torn: ribbons cut up from the loose edge, more and longer the more it's torn; ragged ends
if (vKT > 0.01) {
  float rib = fract(vKU.x * (5.0 + floor(vKS * 4.0)) + vKS * 3.1), ragged = fract(sin(floor(vKU.x * 40.0) * 12.9898 + vKS * 78.2) * 43758.5);
  if (rib < 0.18 + vKT * 0.32 && vKU.y > 1.0 - vKT * (0.75 + 0.25 * ragged)) discard;
  if (vKU.y > 1.0 - vKT * 0.2 * ragged && ragged > 0.6) discard;
}`);
  };
  m.customProgramCacheKey = () => 'street-fabric';
  return m;
}

export class Fabric {
  constructor({ lite = false } = {}) {
    this.lite = lite; this.B = new Builder({ kcloth: 3 }); this.R = new Builder(); this.pieces = []; this.mesh = null; this.time = 0; this.gust = 0;
  }
  // a grid of cols x rows quads in local space: p(u, v) -> Vector3, free(u, v) -> 0..1, colour(u, v) -> [r, g, b]
  grid(m, cols, rows, p, free, colour, { seed = Math.random(), tear = 0, box = null } = {}) {
    const B = this.B, r0 = B.mark();
    B.at(m);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const us = [i / cols, (i + 1) / cols], vs = [j / rows, (j + 1) / rows];
      B.colour(...colour((us[0] + us[1]) / 2, (vs[0] + vs[1]) / 2));
      const c = [[us[0], vs[0]], [us[1], vs[0]], [us[1], vs[1]], [us[0], vs[1]]];
      const P = c.map(([u, v]) => p(u, v)), n = new THREE.Vector3().subVectors(P[1], P[0]).cross(new THREE.Vector3().subVectors(P[3], P[0])).normalize();
      const s = B.count;
      c.forEach(([u, v], k) => { B.set('kcloth', free(u, v), seed, tear); B.vert(P[k], n, [u, v]); });
      B.I.push(s, s + 1, s + 2, s, s + 2, s + 3);
    }
    const range = B.range(r0);
    if (box) { const inv = m.clone().invert(); this.pieces.push({ m: m.clone(), inv, centre: box.c, half: box.h, range, tear0: tear, tear }); }
    return range;
  }
  // a sheet held along its back edge (local z 0, x -w/2..w/2) running out d along +z, dropping `drop` by its front,
  // sagging, with a valance hanging off the front; stripes: two colours across
  sheet(m, w, d, { drop = 0.3, sag = 0.08, valance = 0, colours = [[0.8, 0.3, 0.2]], stripe = 0, tear = 0, seed, held = 'back' } = {}) {
    const cols = this.lite ? 4 : 8, rows = this.lite ? 2 : 4;
    const col = (u) => (stripe ? colours[Math.floor(u * stripe) % colours.length] : colours[0]);
    const freeOf = held === 'all' ? (u, v) => 0.25 + 0.5 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) : (u, v) => v;
    this.grid(m, cols, rows, (u, v) => new THREE.Vector3((u - 0.5) * w, -drop * v - sag * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * (held === 'all' ? 1 : 0.6), v * d), freeOf, col,
      { seed, tear, box: { c: new THREE.Vector3(0, -drop / 2 - valance / 2, d / 2), h: new THREE.Vector3(w / 2, drop / 2 + valance / 2 + 0.08, d / 2 + 0.05) } });
    if (valance > 0) {
      this.grid(m, cols, 1, (u, v) => new THREE.Vector3((u - 0.5) * w, -drop - v * valance, d + 0.002), (u, v) => 0.8 + 0.2 * v, (u) => { const c = col(u); return [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85]; }, { seed, tear });
    }
  }
  // something hanging from its top edge (a garment, a flag): w wide, h down, in local x/y (facing +z)
  hang(m, w, h, { colour = [0.9, 0.9, 0.9], seed, tear = 0, shape = 'rect' } = {}) {
    const tri = shape === 'tri';
    return this.grid(m, this.lite ? 2 : 3, this.lite ? 2 : 3, (u, v) => new THREE.Vector3((u - 0.5) * w * (tri ? 1 - v : 1), -v * h, 0), (u, v) => v * 1.4, () => colour,
      { seed, tear, box: { c: new THREE.Vector3(0, -h / 2, 0), h: new THREE.Vector3(w / 2, h / 2, 0.08) } });
  }
  // a rope or line (still; in the rope mesh)
  rope(pts, r = 0.008, col = [0.85, 0.85, 0.82]) { this.R.at(new THREE.Matrix4()).colour(...col).tube(pts, r, 3); }

  // The street's own cloth: awnings over the windows, laundry across the alleys, flags over the market
  build(scene, layout, town, solids) {
    const F = FABRIC, rnd = seeded(331), S = STREET;
    const ops = (town.openings ?? []).map((o) => {
      const along = o.face === 'n' || o.face === 's', wx = along ? o.x : o.x + o.out, wz = along ? o.z + o.out : o.z;
      return { face: o.face, a0: (along ? o.x : o.z) + o.u0, a1: (along ? o.x : o.z) + o.u1, y0: o.y0 + 0.06, y1: o.y1 + 0.06, door: o.y0 < 0.3, wall: along ? wz : wx, x: along ? o.x + (o.u0 + o.u1) / 2 : wx, z: along ? wz : o.z + (o.u0 + o.u1) / 2 };
    });
    const wcFace = (bi, f) => layout.runs.some((r) => r.b === bi && r.face === f && r.wc) || (['BLDG 2', 'BLDG 4', 'BLDG 1', 'Garage', 'Corner block'].includes(layout.bld[bi].name) && (f === 's' || f === 'e'));
    for (const [bi, b] of layout.bld.entries()) for (const f of ['n', 's', 'w', 'e']) {
      const nx = f === 'e' ? 1 : f === 'w' ? -1 : 0, nz = f === 's' ? 1 : f === 'n' ? -1 : 0, wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1;
      const fo = ops.filter((o) => o.face === f && Math.abs(o.wall - wall) < 0.6 && (nx ? o.z > b.z0 && o.z < b.z1 : o.x > b.x0 && o.x < b.x1));
      const yaw = Math.atan2(nx, nz), at = (a, y, out = 0) => (nx ? [wall + nx * out, y, a] : [a, y, wall + nz * out]);
      // ---- awnings over the ground-floor windows (not on world/wcBuilding.js's faces) ----
      if (!wcFace(bi, f)) for (const o of fo.filter((o) => !o.door && o.y0 < 2.5)) {
        if (rnd() > F.awning.chance) continue;
        const p = at((o.a0 + o.a1) / 2, o.y1 + F.awning.rise), q = at((o.a0 + o.a1) / 2, 0, 1.4);
        if (layout.inBuilding(q[0], q[2], 0.1)) continue;
        const m = place(...p, yaw), w = o.a1 - o.a0 + 0.5, kind = rnd();
        if (kind < 0.15) {
          // rolled up: a fat roll against the wall
          const c = PLAIN[Math.floor(rnd() * PLAIN.length)]; this.R.at(m).colour(...c).tube([new THREE.Vector3(-w / 2, -0.05, 0.12), new THREE.Vector3(w / 2, -0.05, 0.12)], 0.09, 8);
          this.R.colour(0.25, 0.25, 0.25).box(-w / 2 - 0.04, -0.15, 0, -w / 2, 0.05, 0.2).box(w / 2, -0.15, 0, w / 2 + 0.04, 0.05, 0.2);
          continue;
        }
        const striped = rnd() < 0.6, cs = striped ? STRIPES[Math.floor(rnd() * STRIPES.length)] : [PLAIN[Math.floor(rnd() * PLAIN.length)]];
        const d = F.awning.out[0] + rnd() * (F.awning.out[1] - F.awning.out[0]), tear = rnd() < 0.18 ? 0.25 + rnd() * 0.3 : 0;
        this.sheet(m, w, d, { drop: F.awning.drop * (0.8 + rnd() * 0.5), sag: 0.03 + rnd() * 0.08, valance: rnd() < 0.7 ? F.awning.valance : 0, colours: cs, stripe: striped ? Math.max(4, Math.round(w / 0.3)) : 0, tear, seed: rnd() });
        // its frame: arms from the wall to the front corners
        this.R.at(m).colour(0.2, 0.2, 0.22);
        for (const s of [-1, 1]) this.R.tube([new THREE.Vector3(s * w / 2, -0.55, 0.01), new THREE.Vector3(s * w / 2, -F.awning.drop, d)], 0.014, 4);
        this.R.box(-w / 2, -0.03, 0, w / 2, 0.04, 0.06);
      }
      // ---- laundry across a narrow lane ----
      for (let a = (nx ? b.z0 : b.x0) + 1.5; a < (nx ? b.z1 : b.x1) - 1.5; a += F.laundry.every + rnd() * 3) {
        if (this.lines >= F.laundry.max) break;
        const g = at(a, 0, 0.05), across = layout.lane(g[0], g[2], nx, nz);
        if (!(across > 2.5 && across < S.alley + 1) || zoneAt(layout, town, g[0] + nx * across / 2, g[2] + nz * across / 2) === 'yard') continue;
        const y = F.laundry.y[0] + rnd() * (F.laundry.y[1] - F.laundry.y[0]);
        if (fo.some((o) => Math.max(o.a0, a - 0.3) < Math.min(o.a1, a + 0.3) && o.y0 < y + 0.2 && o.y1 > y - 0.2)) continue;
        const p0 = new THREE.Vector3(...at(a, y, 0.02)), p1 = new THREE.Vector3(...at(a, y + (rnd() - 0.5) * 0.3, across - 0.02));
        const sag = 0.25 + rnd() * 0.15, pts = [];
        for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3().lerpVectors(p0, p1, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0))); }
        this.rope(pts);
        this.R.colour(0.3, 0.3, 0.3).box(p0.x - 0.03, p0.y - 0.03, p0.z - 0.03, p0.x + 0.03, p0.y + 0.03, p0.z + 0.03).box(p1.x - 0.03, p1.y - 0.03, p1.z - 0.03, p1.x + 0.03, p1.y + 0.03, p1.z + 0.03);
        const lineYaw = Math.atan2(-nz, nx); // (each garment's plane holds the line)
        for (let t = 0.12; t < 0.9; t += 0.1 + rnd() * 0.12) {
          const p = new THREE.Vector3().lerpVectors(p0, p1, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0)), sheet = rnd() < 0.2;
          const w = sheet ? 0.9 : 0.35 + rnd() * 0.3, h = sheet ? 1.1 : 0.4 + rnd() * 0.35;
          this.hang(place(p.x, p.y, p.z, lineYaw), w, h, { colour: CLOTHES[Math.floor(rnd() * CLOTHES.length)], seed: rnd() });
          if (sheet) t += 0.12;
        }
        this.lines = (this.lines ?? 0) + 1;
      }
    }
    // ---- flags across the market lane ----
    const Z = layout.zones ?? (layout.zones = streetZones(layout, town)), R = Z.marketRoad;
    if (R) {
      const cols = [[0.9, 0.2, 0.2], [0.95, 0.8, 0.15], [0.2, 0.55, 0.85], [0.25, 0.7, 0.35], [0.95, 0.95, 0.92]];
      for (let u = R.u0 + 2; u < R.u1 - 1; u += 4.5) {
        const [mx, mz] = R.axis === 'x' ? [u, R.mid] : [R.mid, u], [qx, qz] = R.axis === 'x' ? [0, 1] : [1, 0];
        const dA = layout.lane(mx, mz, -qx, -qz), dB = layout.lane(mx, mz, qx, qz);
        if (!(dA + dB < 16)) continue;
        const A = new THREE.Vector3(mx - qx * (dA - 0.05), 4.1, mz - qz * (dA - 0.05)), Bv = new THREE.Vector3(mx + qx * (dB - 0.05) + qz * 1.2, 4.2, mz + qz * (dB - 0.05) + qx * 1.2);
        const pts = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push(new THREE.Vector3().lerpVectors(A, Bv, t).add(new THREE.Vector3(0, -0.5 * 4 * t * (1 - t), 0))); }
        this.rope(pts, 0.006, [0.3, 0.3, 0.3]);
        const yawL = Math.atan2(-(Bv.z - A.z), Bv.x - A.x);
        for (let i = 1; i < 14; i++) { const t = i / 14, p = new THREE.Vector3().lerpVectors(A, Bv, t).add(new THREE.Vector3(0, -0.5 * 4 * t * (1 - t), 0)); this.hang(place(p.x, p.y, p.z, yawL), 0.26, 0.34, { colour: cols[i % cols.length], seed: i * 0.37, shape: 'tri' }); }
      }
    }
  }
  finish(scene) {
    const group = new THREE.Group(); group.name = 'street_fabric';
    if (this.B.count) {
      const g = this.B.geometry();
      this.mesh = new THREE.Mesh(g, fabricMaterial()); this.mesh.name = 'street_cloth'; this.mesh.castShadow = this.mesh.receiveShadow = true; group.add(this.mesh);
      this.tearAttr = g.attributes.kcloth; this.tear0 = this.tearAttr.array.slice();
    }
    if (this.R.count) { const m = new THREE.Mesh(this.R.geometry(), new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() })); m.name = 'street_cloth_frames'; m.castShadow = true; group.add(m); this.frames = m; }
    group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
    scene.add(group); this.group = group;
    return group;
  }
  setTear(p, t) {
    p.tear = Math.min(1, t); const A = this.tearAttr; if (!A) return;
    for (let i = p.range[0]; i < p.range[1]; i++) A.setZ(i, p.tear);
    // (its valance, made right after it: the next range if it shares its seed)
    const nxt = this.pieces[this.pieces.indexOf(p) + 1], end = nxt ? nxt.range[0] : A.count;
    for (let i = p.range[1]; i < end && A.getY(i) === A.getY(p.range[0]); i++) A.setZ(i, p.tear);
    A.needsUpdate = true;
  }
  // a shot along dir from `from` that went t m: every piece it passes through is torn (bullets go on through)
  shot(from, dir, t) {
    let hit = null;
    for (const p of this.pieces) {
      _o.copy(from).applyMatrix4(p.inv); _d.copy(dir).transformDirection(p.inv);
      const k = hitBox(_o, _d, p.centre, p.half, t + 0.05);
      if (k < Infinity) { this.setTear(p, p.tear + FABRIC.tear.shot); hit = from.clone().addScaledVector(dir, k); }
    }
    return hit;
  }
  blast(at, r = 6) {
    for (const p of this.pieces) { const c = p.centre.clone().applyMatrix4(p.m), d = c.distanceTo(at); if (d < r) this.setTear(p, p.tear + FABRIC.tear.blast * (1 - d / r) + 0.2); }
    this.gust = Math.max(this.gust, 1);
  }
  update(dt) {
    if (!this.mesh) return;
    this.time += dt; this.gust = Math.max(0, this.gust - dt * 0.5) ;
    const wave = 0.5 + 0.5 * Math.sin(this.time * 0.37) * Math.sin(this.time * 0.11 + 1.3); // (gusts coming and going)
    this.mesh.material.userData.time.value = this.time; this.mesh.material.userData.gust.value = Math.max(this.gust, wave * 0.6);
  }
  reset() {
    if (this.tearAttr) { this.tearAttr.array.set(this.tear0); this.tearAttr.needsUpdate = true; }
    for (const p of this.pieces) p.tear = p.tear0;
  }
}
