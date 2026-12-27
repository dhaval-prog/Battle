// Things along the street (world/street/layout.js for where), made from a few shared parts so they cost a few
// draw calls between them: everything plain in one toon material coloured per vertex (poles, wires, AC units,
// scooters, crates, pallets, sign frames), the signs' faces in one glowing material from one atlas, the roller
// shutters in a mesh of their own (they dent: street/break.js).
//  - Utility poles along the pavements by the kerb (concrete, tapering, a crossarm with insulators, a transformer on
//    some), power wires sagging between them and phone wires lower down, service drops to the walls; solid.
//  - Blade signs out from the walls (original shop names: 약국, 분식, PC방, 노래방, 편의점, 철물점, 세탁소, 미용실), lit
//    from inside; lightboxes over shop doors.
//  - AC units on the walls between the windows, their pipes running down; roller shutters over ground-floor windows,
//    some rolled up, some half down.
//  - Parked scooters by the kerb, crates and pallets by the containers and in corners (the stacks solid: cover).
// The watercolour dressing has the south and east faces of five buildings (world/wcBuilding.js): the props here go
// on the other faces and on BLDG 3 and the wing, so they don't double up.
//   buildProps(scene, solids, layout, town, { lite }) -> { group, breakables, footprints, signFaces, shutters }
import * as THREE from 'three';
import { toonRamp } from '../look.js';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
import { STREET } from './layout.js';

export const PROPS = {
  pole: { every: 13, h: 9.2, // (tall enough that every wire clears the roof terraces and the bridge by a head: they're at 4.56 m)
    r0: 0.15, r1: 0.1, arm: 1.7, inset: 0.35 },
  wire: { sag: 0.45, r: 0.012, seg: 8 },
  sign: { y: 3.0, w: 0.5, h: 1.6, out: 0.95, depth: 0.16 },
  box: { h: 0.55, depth: 0.14 },
  ac: { w: 0.82, h: 0.58, d: 0.3, y: [2.45, 3.25] },
  shutter: { slat: 0.075, housing: 0.28, depth: 0.2 },
  scooters: 7, crates: 14,
  glow: 1.7, // the signs' faces (over 1: the bloom takes them)
};
export const SHOPS = [['약국', '#2f9a52', '#ffffff', '✚'], ['분식', '#e0442e', '#fff6d8', ''], ['PC방', '#2a4fd0', '#e8f2ff', ''], ['노래방', '#8a2ab8', '#ffe0ff', '♪'],
  ['편의점', '#1d8a8a', '#f4fff8', ''], ['철물점', '#d08a1a', '#1a1208', ''], ['세탁소', '#3a8ad8', '#ffffff', ''], ['미용실', '#d83a7a', '#fff0f6', '']];
const FONT = '"Noto Sans CJK KR", "Noto Sans KR", "WenQuanYi Zen Hei", "Apple SD Gothic Neo", sans-serif';

// The signs' atlas: on the left half, each shop's name down a tall cell (blade signs: 8 of 128 x 512); on the right
// half, across a wide one (lightboxes: 8 of 512 x 128).
let SIGNS = null;
function signAtlas() {
  if (SIGNS) return SIGNS;
  const c = canvas(2048, 512), x = c.getContext('2d');
  SHOPS.forEach(([name, bg, fg, mark], i) => {
    // tall
    const x0 = i * 128;
    x.fillStyle = bg; x.fillRect(x0, 0, 128, 512);
    x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = 6; x.strokeRect(x0 + 8, 8, 112, 496);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    const chars = [...(mark ? mark : ''), ...[...name]], n = chars.length, step = Math.min(110, 470 / n);
    x.font = `900 ${Math.round(step * 0.86)}px ${FONT}`;
    chars.forEach((ch, k) => x.fillText(ch, x0 + 64, 256 + (k - (n - 1) / 2) * step));
  });
  SHOPS.forEach(([name, bg, fg, mark], i) => {
    // wide (in the right half: 2 columns of 4 rows)
    const x0 = 1024 + (i % 2) * 512, y0 = Math.floor(i / 2) * 128;
    x.fillStyle = bg; x.fillRect(x0, y0, 512, 128);
    x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(x0, y0, 512, 44);
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `900 84px ${FONT}`;
    x.fillText((mark ? mark + ' ' : '') + name, x0 + 256, y0 + 68);
  });
  SIGNS = canvasTex(c);
  return SIGNS;
}
const tallUV = (i) => [i * 128 / 2048 + 0.001, 0.002, (i + 1) * 128 / 2048 - 0.001, 0.998];
const wideUV = (i) => { const x0 = 1024 + (i % 2) * 512, y0 = Math.floor(i / 2) * 128; return [x0 / 2048 + 0.001, 1 - (y0 + 128) / 512 + 0.004, (x0 + 512) / 2048 - 0.001, 1 - y0 / 512 - 0.004]; };

export function propsMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.2;'); };
  m.customProgramCacheKey = () => 'street-props';
  return m;
}

const HIDDEN = new THREE.MeshBasicMaterial({ visible: false });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
export function buildProps(scene, solids, layout, town, { lite = false } = {}) {
  const S = STREET, K = PROPS, rnd = seeded(31);
  const group = new THREE.Group(); group.name = 'street_props';
  const coll = new THREE.Group(); coll.name = 'street_props_collision';
  const B = new Builder(), F = new Builder(), SH = new Builder();
  const breakables = [], footprints = [], signs = [];
  const solid = (x, y, z, w, h, d, yaw = 0, metal = false) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), HIDDEN); b.position.set(x, y + h / 2, z); b.rotation.y = yaw; b.visible = false; if (metal) b.userData.metal = true; coll.add(b); return b; };
  const taken = []; // (spots used: [x, z, r])
  const clear = (x, z, r) => !taken.some(([a, b, q]) => Math.hypot(a - x, b - z) < q + r);
  const take = (x, z, r) => taken.push([x, z, r]);
  // the openings in world terms: each { face, x, z (its middle on the wall), u0, u1 (world, along the face), y0, y1, door, b }
  const ops = (town.openings ?? []).map((o) => {
    const along = o.face === 'n' || o.face === 's';
    const wx = along ? o.x : o.x + o.out, wz = along ? o.z + o.out : o.z;
    return { face: o.face, x: along ? o.x + (o.u0 + o.u1) / 2 : wx, z: along ? wz : o.z + (o.u0 + o.u1) / 2, a0: (along ? o.x : o.z) + o.u0, a1: (along ? o.x : o.z) + o.u1, y0: o.y0 + 0.06, y1: o.y1 + 0.06, door: o.y0 < 0.3, wall: along ? wz : wx };
  });
  const faceOps = (b, f) => { const wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1; return ops.filter((o) => o.face === f && Math.abs(o.wall - wall) < 0.6 && (f === 'n' || f === 's' ? o.x > b.x0 && o.x < b.x1 : o.z > b.z0 && o.z < b.z1)); };
  const wcFace = (bi, f) => layout.runs.some((r) => r.b === bi && r.face === f && r.wc) || (['BLDG 2', 'BLDG 4', 'BLDG 1', 'Garage', 'Corner block'].includes(layout.bld[bi].name) && (f === 's' || f === 'e'));

  // ---- utility poles and wires ----
  const poles = [];
  for (const r of layout.runs) {
    const len = Math.hypot(r.bx - r.ax, r.bz - r.az); if (len < 6 || r.P < 0.9) continue;
    const ux = (r.bx - r.ax) / len, uz = (r.bz - r.az) / len, n = Math.max(1, Math.floor(len / K.pole.every));
    const line = [];
    for (let k = 0; k <= n; k++) {
      const t = n ? 1.2 + (k / n) * (len - 2.4) : len / 2;
      const x = r.ax + ux * t - r.nx * K.pole.inset, z = r.az + uz * t - r.nz * K.pole.inset;
      if (!clear(x, z, 3) || ops.some((o) => o.door && Math.hypot(o.x - x, o.z - z) < 1.6)) continue;
      if (layout.lane(r.nx ? r.wall : x, r.nx ? z : r.wall, r.nx, r.nz) < STREET.busy) continue; // (a narrow lane: kept clear)
      const y = r.top, yaw = Math.atan2(ux, uz);
      take(x, z, 1);
      // the pole: tapering, octagonal; a crossarm across the road's line; insulators; a transformer on one in three
      B.at(place(x, y, z, yaw)).colour(0.62, 0.6, 0.56);
      const seg = 4; for (let i = 0; i < seg; i++) { const a0 = (i / seg) * K.pole.h, a1 = ((i + 1) / seg) * K.pole.h, rr = K.pole.r0 + (K.pole.r1 - K.pole.r0) * ((i + 0.5) / seg); B.cyl(0, 0, rr, a0, a1, 8, { open: i < seg - 1 }); }
      // (across the wires: they run along the run, the pole's local z)
      B.colour(0.25, 0.24, 0.23).box(-K.pole.arm / 2, K.pole.h - 0.5, -0.07, K.pole.arm / 2, K.pole.h - 0.38, 0.07);
      B.colour(0.85, 0.85, 0.82); for (const s of [-0.75, 0, 0.75]) B.cyl(s, 0, 0.035, K.pole.h - 0.38, K.pole.h - 0.24, 6);
      B.colour(0.3, 0.29, 0.28).box(-0.4, 7.35, -0.05, 0.4, 7.45, 0.05); // (the phone line's bracket)
      B.colour(0.5, 0.5, 0.48).box(-0.08, 1.6, -0.15, 0.08, 2.6, 0.15); // (a plate, a band of tape: posters)
      B.colour(0.92, 0.9, 0.82).box(-0.17, 1.9, -0.12, 0.17, 2.3, 0.12);
      if (poles.length % 3 === 1) { B.colour(0.45, 0.48, 0.46); B.cyl(0.32, 0, 0.24, K.pole.h - 2.2, K.pole.h - 1.1, 10); B.colour(0.3, 0.3, 0.3).box(0.12, K.pole.h - 1.9, -0.06, 0.2, K.pole.h - 1.5, 0.06); }
      solid(x, y, z, 0.3, K.pole.h, 0.3);
      footprints.push({ x, z, w: 0.34, d: 0.34, yaw, r: 0.3, a: 0.45 });
      const pole = { x, z, y, yaw, ux, uz, top: y + K.pole.h, r };
      poles.push(pole); line.push(pole);
    }
    // wires between neighbours on this run: three power, one phone
    for (let k = 0; k + 1 < line.length; k++) wireSet(line[k], line[k + 1]);
  }
  // across the road: the nearest pole on the other side, if near enough
  const done = new Set();
  for (const p of poles) {
    let best = null, bd = 16;
    for (const q of poles) { if (q === p || q.r === p.r || q.r.nx !== -p.r.nx || q.r.nz !== -p.r.nz) continue; const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } }
    const key = best && [poles.indexOf(p), poles.indexOf(best)].sort().join();
    if (best && !done.has(key)) { done.add(key); wire(V(p.x, p.top - 1.0, p.z), V(best.x, best.top - 1.0, best.z), 0.5); }
  }
  // service drops: from a pole to the nearest wall's top corner
  for (const p of poles) {
    const b = layout.bld[p.r.b], wx = p.r.nx ? p.r.wall : Math.max(b.x0 + 0.3, Math.min(b.x1 - 0.3, p.x + p.ux * 2.5)), wz = p.r.nx ? Math.max(b.z0 + 0.3, Math.min(b.z1 - 0.3, p.z + p.uz * 2.5)) : p.r.wall;
    const wy = Math.min(b.h - 0.6, 4.2);
    wire(V(p.x, p.top - 0.45, p.z), V(wx, wy, wz), 0.3);
    B.at(new THREE.Matrix4()).colour(0.2, 0.2, 0.2).box(wx - 0.06, wy - 0.06, wz - 0.06, wx + 0.06, wy + 0.06, wz + 0.06);
  }
  function wireSet(a, b) {
    for (const s of [-0.75, 0, 0.75]) wire(V(a.x + a.uz * 0 + Math.cos(a.yaw) * s, a.top - 0.24, a.z - Math.sin(a.yaw) * s), V(b.x + Math.cos(b.yaw) * s, b.top - 0.24, b.z - Math.sin(b.yaw) * s), K.wire.sag);
    wire(V(a.x, a.y + 7.4, a.z), V(b.x, b.y + 7.4, b.z), K.wire.sag * 1.3);
  }
  function wire(p0, p1, sag) {
    const pts = []; for (let i = 0; i <= K.wire.seg; i++) { const t = i / K.wire.seg; pts.push(new THREE.Vector3().lerpVectors(p0, p1, t).add(V(0, -sag * 4 * t * (1 - t), 0))); }
    // (never over a roof terrace lower than a head under it: such a wire isn't strung at all)
    if (pts.some((q) => layout.bld.some((b) => q.x > b.x0 + 0.2 && q.x < b.x1 - 0.2 && q.z > b.z0 + 0.2 && q.z < b.z1 - 0.2 && q.y < b.h + 2.2))) return;
    B.at(new THREE.Matrix4()).colour(0.08, 0.08, 0.09).tube(pts, K.wire.r, 3);
  }

  // ---- along the walls: blade signs, lightboxes, AC units, shutters ----
  let shop = 0;
  const rndW = seeded(53);
  for (const [bi, b] of layout.bld.entries()) for (const f of ['n', 's', 'w', 'e']) {
    if (wcFace(bi, f)) continue;
    const rnd = rndW; // (this section's own: the walls' things, seen only)
    const nx = f === 'e' ? 1 : f === 'w' ? -1 : 0, nz = f === 's' ? 1 : f === 'n' ? -1 : 0;
    const wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1, [a0, a1] = nx ? [b.z0, b.z1] : [b.x0, b.x1];
    const at = (a, out, y) => (nx ? V(wall + nx * out, y, a) : V(a, y, wall + nz * out));
    const yawOut = Math.atan2(nx, nz); // (a thing's +z out of the wall)
    const fo = faceOps(b, f), groundY = (a) => { const p = at(a, 0.4, 0); return layout.groundY(p.x, p.z); };
    const busy = (a, y0, y1, pad) => fo.some((o) => Math.max(o.a0, a - pad) < Math.min(o.a1, a + pad) && o.y0 < y1 && o.y1 > y0);
    // a blade sign near one end of the face (and another at the other end on a long face)
    const ends = (a1 - a0) > 12 ? [a0 + 1.4, a1 - 1.4] : [rnd() < 0.5 ? a0 + 1.4 : a1 - 1.4];
    for (const a of ends) {
      const y = K.sign.y + 0.06, W = K.sign;
      if (busy(a, y - 0.2, y + W.h + 0.2, 0.15)) continue;
      { const p = at(a, 0, 0); if (layout.lane(p.x, p.z, nx, nz) < STREET.busy) continue; } // (none out over a narrow lane)
      const p = at(a, 0, y), m = place(p.x, p.y, p.z, yawOut), i = shop++ % SHOPS.length;
      // its bracket and frame, then its two faces (lit)
      const b0 = B.mark();
      B.at(m).colour(0.18, 0.18, 0.2).box(-0.03, W.h - 0.1, 0, 0.03, W.h - 0.02, W.out + 0.05).box(-0.03, 0.02, 0, 0.03, 0.1, W.out + 0.05);
      B.colour(0.85, 0.84, 0.8).box(-W.depth / 2, 0, W.out - W.w, W.depth / 2, W.h, W.out);
      const f0 = F.mark();
      F.at(m).colour(K.glow, K.glow, K.glow);
      const u = tallUV(i), r = (z0, z1, x0) => [V(x0, 0.04, z0), V(x0, 0.04, z1), V(x0, W.h - 0.04, z1), V(x0, W.h - 0.04, z0)];
      // (each face reading the right way round from its side)
      F.quad(...r(W.out - 0.03, W.out - W.w + 0.03, W.depth / 2 + 0.002), V(1, 0, 0), [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]);
      const q = r(W.out - W.w + 0.03, W.out - 0.03, -W.depth / 2 - 0.002); F.quad(...q, V(-1, 0, 0), [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]);
      const sgn = { kind: 'sign', m: m.clone(), half: V(W.depth / 2 + 0.03, W.h / 2, W.w / 2), centre: V(0, W.h / 2, W.out - W.w / 2), faces: F.range(f0), frame: B.range(b0), hp: 3, shop: i };
      signs.push(sgn); breakables.push(sgn);
    }
    // a lightbox over each ground-floor door (a shop front)
    for (const o of fo.filter((o) => o.door)) {
      const a = (o.a0 + o.a1) / 2, w = Math.min(3.2, o.a1 - o.a0 + 1.4), y = o.y1 + 0.18;
      if (busy(a, y, y + K.box.h, w / 2 - 0.1)) continue;
      const p = at(a, 0, y), m = place(p.x, p.y, p.z, yawOut), i = shop++ % SHOPS.length;
      const b0 = B.mark();
      B.at(m).colour(0.2, 0.2, 0.22).box(-w / 2, 0, 0, w / 2, K.box.h, K.box.depth);
      const f0 = F.mark(), u = wideUV(i);
      F.at(m).colour(K.glow, K.glow, K.glow).quad(V(-w / 2 + 0.04, 0.04, K.box.depth + 0.002), V(w / 2 - 0.04, 0.04, K.box.depth + 0.002), V(w / 2 - 0.04, K.box.h - 0.04, K.box.depth + 0.002), V(-w / 2 + 0.04, K.box.h - 0.04, K.box.depth + 0.002), V(0, 0, 1), [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]]);
      const sgn = { kind: 'sign', m: m.clone(), half: V(w / 2, K.box.h / 2, K.box.depth / 2 + 0.02), centre: V(0, K.box.h / 2, K.box.depth / 2), faces: F.range(f0), frame: B.range(b0), hp: 4, shop: i, box: true };
      signs.push(sgn); breakables.push(sgn);
    }
    // AC units between the windows, their pipes down to the ground
    for (let a = a0 + 1.2; a < a1 - 1.2; a += 2.2 + rnd() * 3) {
      if (rnd() < 0.45) continue;
      const y = K.ac.y[0] + rnd() * (K.ac.y[1] - K.ac.y[0] - K.ac.h);
      if (busy(a, y - 0.3, y + K.ac.h + 0.3, K.ac.w / 2 + 0.25) || signs.some((s) => new THREE.Vector3().setFromMatrixPosition(s.m).distanceTo(at(a, 0, y)) < 1.3)) continue;
      const p = at(a, 0, y), m = place(p.x, p.y, p.z, yawOut), A = K.ac;
      B.at(m).colour(0.86, 0.86, 0.82).box(-A.w / 2, 0, 0.03, A.w / 2, A.h, A.d);
      B.colour(0.12, 0.12, 0.13); B.at(m.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))).cyl(A.w * 0.12, -A.h / 2, A.h * 0.36, A.d - 0.01, A.d + 0.004, 14); // (its fan's grille, on the front: the turn takes the cylinder's y to z)
      B.at(m).colour(0.4, 0.4, 0.42); for (let k = 0; k < 5; k++) B.box(-A.w * 0.02 + (k - 2) * 0.07 + A.w * 0.12, A.h * 0.15, A.d, -A.w * 0.02 + (k - 2) * 0.07 + A.w * 0.12 + 0.012, A.h * 0.85, A.d + 0.01);
      B.colour(0.3, 0.3, 0.32).box(-A.w / 2 + 0.05, -0.04, 0, -A.w / 2 + 0.09, 0.02, A.d + 0.05).box(A.w / 2 - 0.09, -0.04, 0, A.w / 2 - 0.05, 0.02, A.d + 0.05);
      // its pipes: down the wall, taped, to a drain at the foot
      const g = groundY(a) + 0.02;
      B.colour(0.78, 0.74, 0.66); B.tube([V(-A.w / 2 - 0.05, A.h * 0.4, 0.05), V(-A.w / 2 - 0.08, A.h * 0.3, 0.05), V(-A.w / 2 - 0.08, g - y + 0.1, 0.05)], 0.028, 5);
    }
    // roller shutters over the ground-floor windows (and shut over a shop's side door now and then)
    for (const o of fo.filter((o) => !o.door && o.y0 < 2.5)) {
      if (rnd() < 0.35) continue;
      const a = (o.a0 + o.a1) / 2, w = o.a1 - o.a0 + 0.16, top = o.y1 + 0.05, down = rnd() < 0.4 ? 0 : 0.3 + rnd() * 0.25; // (how far down: a fraction of the window)
      const p = at(a, 0, top), m = place(p.x, p.y, p.z, yawOut), Sh = K.shutter;
      // the housing (a box) and the guides down each side
      B.at(m).colour(0.66, 0.66, 0.64).box(-w / 2 - 0.05, 0, 0.0, w / 2 + 0.05, Sh.housing, Sh.depth);
      B.colour(0.5, 0.5, 0.5).box(-w / 2 - 0.05, -(o.y1 - o.y0) - 0.05, 0.0, -w / 2 + 0.01, 0, 0.07).box(w / 2 - 0.01, -(o.y1 - o.y0) - 0.05, 0.0, w / 2 + 0.05, 0, 0.07);
      if (down > 0) {
        const hh = (o.y1 - o.y0 + 0.05) * down, n = Math.max(2, Math.round(hh / Sh.slat)), s0 = SH.mark(), tint = 0.72 + rnd() * 0.18;
        SH.at(m);
        for (let k = 0; k < n; k++) {
          const ya = -k * Sh.slat, yb = ya - Sh.slat, c = tint * (k % 2 ? 0.92 : 1);
          // (each slat: a bulge out, a crease in; split across in pieces so a dent has vertices to move)
          const cols = Math.max(3, Math.round(w / 0.25));
          for (let j = 0; j < cols; j++) {
            const xa = -w / 2 + (j / cols) * w, xb = -w / 2 + ((j + 1) / cols) * w;
            SH.colour(c, c, c * 0.97);
            SH.quad(V(xa, ya - Sh.slat * 0.5, 0.06), V(xb, ya - Sh.slat * 0.5, 0.06), V(xb, ya, 0.035), V(xa, ya, 0.035));
            SH.colour(c * 0.82, c * 0.82, c * 0.8);
            SH.quad(V(xa, yb, 0.035), V(xb, yb, 0.035), V(xb, ya - Sh.slat * 0.5, 0.06), V(xa, ya - Sh.slat * 0.5, 0.06));
          }
        }
        SH.colour(0.35, 0.35, 0.36); SH.box(-w / 2, -hh - 0.04, 0.03, w / 2, -hh, 0.075); // (its bottom bar)
        breakables.push({ kind: 'shutter', m: m.clone(), half: V(w / 2, hh / 2 + 0.02, 0.06), centre: V(0, -hh / 2, 0.04), range: SH.range(s0), dents: 0 });
      }
    }
  }

  // ---- scooters by the kerbs (their spots taken on every setting, so the crates after them, solid, land the same:
  // the server's map is one) ----
  {
    const rnd = seeded(43);
    let placed = 0;
    for (let k = 0; k < 80 && placed < K.scooters; k++) {
      const r = layout.runs[Math.floor(rnd() * layout.runs.length)]; if (!r || r.P < 1) continue;
      const len = Math.hypot(r.bx - r.ax, r.bz - r.az), t = 1 + rnd() * (len - 2), ux = (r.bx - r.ax) / len, uz = (r.bz - r.az) / len;
      const x = r.ax + ux * t - r.nx * 0.55, z = r.az + uz * t - r.nz * 0.55;
      if (!clear(x, z, 1.1) || !layout.free(x, z, 0.1) && layout.groundY(x, z) <= S.pad || ops.some((o) => o.door && Math.hypot(o.x - x, o.z - z) < 1.8)) continue;
      take(x, z, 1);
      const yaw = Math.atan2(r.nx, r.nz) + (rnd() < 0.5 ? 0.5 : -0.5) + Math.PI, y = r.top;
      if (!lite) { scooter(place(x, y, z, yaw), rnd); footprints.push({ x, z, w: 0.5, d: 1.6, yaw, r: 0.25, a: 0.4 }); }
      placed++;
    }
  }
  function scooter(m, rnd) {
    const col = [[0.85, 0.2, 0.18], [0.2, 0.45, 0.8], [0.95, 0.95, 0.92], [0.25, 0.6, 0.35], [0.95, 0.7, 0.15]][Math.floor(rnd() * 5)];
    const wheel = (z) => { B.at(m.clone().multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2))).colour(0.08, 0.08, 0.08).cyl(0.22, z, 0.22, -0.06, 0.06, 12); B.colour(0.6, 0.6, 0.62).cyl(0.22, z, 0.1, -0.065, 0.065, 8); };
    wheel(-0.58); wheel(0.6);
    B.at(m).colour(...col);
    B.box(-0.2, 0.3, -0.75, 0.2, 0.68, -0.05); // (the body under the seat)
    B.box(-0.17, 0.2, -0.1, 0.17, 0.32, 0.5); // (the floorboard)
    B.box(-0.18, 0.3, 0.42, 0.18, 0.95, 0.62); // (the front shield)
    B.colour(0.1, 0.1, 0.1).box(-0.17, 0.68, -0.7, 0.17, 0.78, -0.08); // (the seat)
    B.colour(0.3, 0.3, 0.32).box(-0.03, 0.95, 0.5, 0.03, 1.05, 0.56).box(-0.33, 1.02, 0.48, 0.33, 1.06, 0.54); // (the steering head, the bars)
    B.colour(0.85, 0.85, 0.82).box(-0.07, 0.8, 0.62, 0.07, 0.9, 0.66); // (the headlamp)
    B.colour(0.75, 0.75, 0.78).box(-0.3, 1.08, 0.5, -0.25, 1.2, 0.52).box(0.25, 1.08, 0.5, 0.3, 1.2, 0.52); // (mirrors)
    B.colour(0.5, 0.15, 0.1).box(-0.15, 0.78, -0.78, 0.15, 1.0, -0.5); // (a delivery box on some: a top case)
  }

  // ---- crates and pallets: by the containers' ends and in corners ----
  {
    const rnd = seeded(47);
    const spots = [];
    for (const u of town.yard?.units ?? []) {
      const p = new THREE.Vector3().setFromMatrixPosition(u.m); if (p.y > S.pad + 0.5) continue;
      const yaw = Math.atan2(u.m.elements[8], u.m.elements[10]);
      for (const e of [-1, 1]) spots.push([p.x + Math.sin(yaw) * e * (u.L / 2 + 0.9) + Math.cos(yaw) * (rnd() - 0.5) * 1.2, p.z + Math.cos(yaw) * e * (u.L / 2 + 0.9) - Math.sin(yaw) * (rnd() - 0.5) * 1.2, yaw + (rnd() - 0.5) * 0.5]);
    }
    for (const b of layout.bld) for (const [cx, cz, sx, sz] of [[b.x0, b.z0, -1, -1], [b.x1, b.z0, 1, -1], [b.x0, b.z1, -1, 1], [b.x1, b.z1, 1, 1]]) spots.push([cx + sx * 0.8, cz + sz * 0.8, rnd() * 0.4]);
    let placed = 0;
    for (const [x, z, yaw] of spots.sort(() => rnd() - 0.5)) {
      if (placed >= K.crates) break;
      if (!layout.free(x, z, 0.75) || !clear(x, z, 1.1)) { if (!(layout.groundY(x, z) > S.pad && clear(x, z, 1.1) && !layout.inBuilding(x, z, 0.4))) continue; }
      take(x, z, 1);
      const y = layout.groundY(x, z), m = place(x, y, z, yaw), kind = rnd();
      // a pallet, then on it: plastic crates stacked, or wooden crates, or nothing
      B.at(m).colour(0.62, 0.48, 0.3);
      for (const s of [-0.5, 0, 0.5]) B.box(-0.6, 0, s - 0.05, 0.6, 0.1, s + 0.05);
      for (let k = 0; k < 7; k++) B.box(-0.6 + k * 0.19, 0.1, -0.55, -0.6 + k * 0.19 + 0.14, 0.13, 0.55);
      let h = 0.13;
      if (kind < 0.45) {
        const col = [[0.2, 0.45, 0.75], [0.85, 0.25, 0.2], [0.2, 0.6, 0.35], [0.9, 0.7, 0.15]][Math.floor(rnd() * 4)], n = 1 + Math.floor(rnd() * 3);
        for (let i = 0; i < n; i++) for (const sx of [-0.28, 0.28]) { B.colour(...col).box(sx - 0.27, h, -0.38, sx + 0.27, h + 0.3, 0.38); B.colour(col[0] * 0.6, col[1] * 0.6, col[2] * 0.6).box(sx - 0.2, h + 0.18, -0.385, sx + 0.2, h + 0.26, 0.385); }
        h += n * 0.3;
      } else if (kind < 0.8) {
        const n = 1 + Math.floor(rnd() * 2);
        for (let i = 0; i < n; i++) { const s = 0.5 - i * 0.06, t = 0.55 + rnd() * 0.15; B.colour(0.66 * t / 0.6, 0.5 * t / 0.6, 0.3 * t / 0.6).box(-s, h, -s, s, h + s * 1.4, s); B.colour(0.45, 0.33, 0.2).box(-s - 0.01, h + s * 0.6, -s - 0.01, s + 0.01, h + s * 0.75, s + 0.01); h += s * 1.4; }
      }
      if (h > 0.5) solid(x, y, z, 1.2, h, 1.1, yaw);
      footprints.push({ x, z, w: 1.2, d: 1.1, yaw, r: 0.3, a: 0.45, y });
      placed++;
    }
  }

  // ---- meshes ----
  const mat = propsMaterial();
  const out = { group, coll, breakables, footprints, signs, props: null, signFaces: null, shutters: null };
  if (B.count) { out.props = new THREE.Mesh(B.geometry(), mat); out.props.name = 'street_props'; out.props.castShadow = out.props.receiveShadow = true; group.add(out.props); }
  if (F.count) {
    const fm = new THREE.MeshBasicMaterial({ map: signAtlas(), vertexColors: true, toneMapped: true });
    out.signFaces = new THREE.Mesh(F.geometry(), fm); out.signFaces.name = 'street_sign_faces'; group.add(out.signFaces);
  }
  if (SH.count) {
    out.shutters = new THREE.Mesh(SH.geometry(), propsMaterial()); out.shutters.name = 'street_shutters'; out.shutters.castShadow = out.shutters.receiveShadow = true;
    out.shutters.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage); group.add(out.shutters);
  }
  for (const s of breakables) s.inv = s.m.clone().invert();
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  if (coll.children.length) { scene.add(coll); coll.updateMatrixWorld(true); solids.add(coll); }
  out.outline = [out.props, out.shutters].filter(Boolean);
  return out;
}
