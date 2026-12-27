// The town breaks (world/town.js, world/coverProps.js): every piece of the courtyard's walls, every road barrier,
// the four houses, the water tower and the fuel stop take damage from bullets and blasts, and give way. Their
// health is kept with the forest's (world/forestBreak.js: the same table, the same online messages; the server
// keeps it in server/src/forest.js), by the shared rules in world/forestRules.js (FOREST_RULES.town, .shot, .blastKind).
//  - Hit, a piece shudders and chips of what it's made of fly off where it was hit; a blast throws more, with dust.
//    Past half its health it's scarred (darker).
//  - A wall piece or a barrier, broken, bursts into chunks and dust, and stops nothing from then on. A wall piece
//    stacked on a broken one comes down with it (`on`: the server does the same).
//  - A building, badly hurt, smokes from its roof (thicker as it gets worse). Broken, it groans and shudders, then
//    comes down: it sinks into its own dust, chunks spilling off its top, the ground shaking near it, and leaves a
//    heap of rubble. Whoever was in it or on it drops to the ground.
//  - The fuel stop, broken, goes up: fireballs, and a blast that hurts everyone near it (offline the game's
//    blast; online the server's). Then it comes down like the others.
// All of it put back for the next match (reset).
//  - The roof terraces (world/structures/terrace.js): each parapet section chips under fire and a grenade close by
//    knocks it off: it bursts, two slabs of it tumble off the building (real falling: weight, bounce, tumbling,
//    settling; they stay where they land till the next match, and hurt whoever they land on, offline), and what
//    hung on it (its pipe run, the dish, the railing) falls with it. A raised screen on a section comes down with it.
//    An AC unit dents and throws sparks; badly hurt its fan stops and it smokes; broken it tips over off its skid.
//    A water tank springs a leak when broken: water bursts out, it slumps, a puddle spreads round it.
//   townBreakables({ solids, town, cover, kits }) -> items (for createForestBreak's list)
//   townKinds({ root, effects, sound, ground, onExplode, onCollapse, onCrush, lite }) -> kinds (createForestBreak's `kinds`)
import * as THREE from 'three';
import { FOREST_RULES } from './forestRules.js';
import { Pieces } from './forestBreak.js';
import { hideRange, showRange } from './street/build.js';
import { WALL_UNITS } from './wallUnits.js';

export const TOWN_BREAK = {
  chunks: 320, dust: 0.9, // pooled chunks; dust scale
  shake: { t: 0.22, wall: 0.05, house: 0.035 }, // s a hit shakes a piece; how far (m), at most
  scar: 0.5, // health left when it's scarred
  smoke: { from: 0.6, heavy: 0.3, every: 0.28 }, // a building smokes below this much health, heavily below `heavy`; s between puffs
  collapse: { creak: 0.8, fall: 2.6, under: 1.04 }, // s groaning before it goes; s coming down; how far it sinks (times its height)
  rubble: 34, // lumps in a building's heap
  boom: [0, 0.35, 0.8], // s: the fuel stop's fireballs
  // the terraces' falling pieces: at most this many moving at once (fewer on a phone), gravity, how much a landing
  // keeps of the speed down (bounce) and along (slide), when it's at rest; a slab landing faster than `crush` m/s
  // hurts whoever is within `crushR` m of it (offline: online the server has no falling pieces)
  debris: { max: 24, lite: 10, g: 9.8, bounce: 0.25, slide: 0.55, rest: 0.25, crush: 4, crushR: 0.9, slabs: 2 },
  unit: { tip: 0.55, smoke: 9, leak: 2.6, puddle: 1.7, slump: 0.8 }, // s an AC unit takes to tip; s it smokes; the tank's leak (s), its puddle's radius (m), how far it slumps
};
// What each is made of: its chips' colour.
const COLOR = {
  concrete_barrier: 0x9d9b95, orange_barrier: 0xe06a28, construction_barricade_barrier: 0xd8d3c8,
  standalone_walls: 0x9b8e7c, wall2: 0x7f6a55, wall3: 0xa2705a, wall4: 0x8e8270,
  ashlar: 0x9b8e7c, brick: 0x9a5640, render: 0xd8d0c0, ruin: 0x8e5a46, // (the code-built walls' kinds: world/structures/walls.js)
  house: 0x8c7c68, station: 0x8f8a82, tower: 0x6a4630, subwayhouse2: 0x5e4c40, stonehouse4: 0x7e7468, house1: 0x8a7660, cornerblock: 0x8a8884,
  parapet: 0xcdc3b2, screen: 0xa8a59e,
};
const FURN_COLOR = { table: 0x8c5e38, flip: 0x8c5e38, crates: 0x9a7248, boxes: 0xb88f60, shelf: 0x8a8e94, door: 0x73512f };
const OUT = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }; // (each face's outward way, x z)
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const rand = (a, b) => a + Math.random() * (b - a);

// The town's pieces that break, in a fixed order (the same for everyone: the server's table is made from it).
export function townBreakables({ solids, town, cover, kits = [] }) {
  const R = FOREST_RULES.town, items = [];
  const facesOf = (...objs) => { const f = []; for (const o of objs) o?.traverse((m) => { const r = solids.ranges.get(m); if (r) f.push(r); }); return f; };
  // The courtyard's wall pieces (rows of them in the stone wall: each stands on the one below).
  const walls = [];
  for (const P of town?.panels ?? []) {
    if (!P.seen) continue;
    const it = { kind: 'wall', hp: R.wall, pos: new THREE.Vector3(P.x, P.y, P.z), r: P.len / 2, h: P.h, foot: [P.len / 2, P.thick / 2, P.yaw], mesh: P.seen, faces: facesOf(P.solid), color: COLOR[P.file] ?? COLOR.wall2 };
    walls.push(it); items.push(it);
  }
  for (const it of walls) {
    if (it.pos.y < 0.3) continue;
    const below = walls.find((o) => o !== it && Math.abs(o.pos.x - it.pos.x) < 0.05 && Math.abs(o.pos.z - it.pos.z) < 0.05 && Math.abs(o.pos.y + o.h - it.pos.y) < 0.05);
    if (below) it.onItem = below;
  }
  // The road barriers.
  for (const P of cover?.pieces ?? []) {
    if (!P.seen) continue;
    P.solid.updateMatrixWorld(true);
    const p = P.solid.getWorldPosition(new THREE.Vector3()), yaw = _e.setFromQuaternion(P.solid.getWorldQuaternion(_q), 'YXZ').y;
    items.push({ kind: 'barrier', hp: R.barrier, pos: p.setY(p.y - P.high / 2), r: P.len / 2, h: P.high, foot: [P.len / 2, P.deep / 2, yaw], mesh: P.seen, faces: facesOf(P.solid), color: COLOR[P.file] ?? COLOR.concrete_barrier });
  }
  // The roof terraces: the parapet's sections, the screens standing on them, the AC units and water tanks.
  const secs = new Map();
  for (const P of town?.roofs?.parapets ?? []) {
    const seen = kits.find((k) => k.name === P.name)?.parapets?.[P.i];
    if (!seen) continue;
    const [x0, y0, z0, x1, y1, z1] = P.sec.box;
    const it = { kind: 'parapet', hp: R.parapet, pos: new THREE.Vector3(P.x + (x0 + x1) / 2, P.y + y0, P.z + (z0 + z1) / 2), r: Math.max(x1 - x0, z1 - z0) / 2, h: y1 - y0 + 0.12,
      foot: [(x1 - x0) / 2, (z1 - z0) / 2, 0], mesh: seen, faces: facesOf(P.sec.solid), color: COLOR.parapet, out: OUT[P.sec.f], attached: P.attached ?? null, stains: P.stains ?? null, size: [x1 - x0, y1 - y0, z1 - z0] };
    secs.set(P.name + '#' + P.i, it); items.push(it);
  }
  for (const Q of town?.roofs?.screens ?? []) {
    const below = secs.get(Q.name + '#' + Q.on);
    const it = { kind: 'parapet', hp: R.parapet, pos: Q.pos.clone(), r: Q.r, h: Q.h, foot: Q.foot, mesh: Q.seen, faces: facesOf(Q.solid), color: COLOR.screen, out: below?.out ?? [0, 1], attached: null, size: [Q.foot[0] * 2, Q.h, Q.foot[1] * 2], screen: true };
    if (below) it.onItem = below;
    items.push(it);
  }
  for (const U of town?.roofs?.units ?? []) items.push({ kind: 'unit', hp: R.unit * (U.sub === 'tank' ? 0.8 : 1), pos: U.pos.clone(), r: U.r, h: U.h, foot: U.foot, mesh: U.seen, faces: facesOf(U.solid), color: U.color, unit: U });
  // The kit buildings' furniture that breaks (world/kit/assemble.js FURN_KINDS): what's seen of it is its range of
  // vertices in the building's furniture mesh (world/kit/building.js); its collision, its own hidden box.
  for (const F of town?.furniture ?? []) {
    const kit = kits.find((k) => k.name === F.name), [x0, y0, z0, x1, y1, z1] = F.box;
    if (!kit?.furn) continue;
    items.push({ kind: 'furniture', sub: F.kind, hp: FOREST_RULES.furniture[F.kind] ?? 120, pos: new THREE.Vector3(F.x + (x0 + x1) / 2, F.y + y0, F.z + (z0 + z1) / 2), r: Math.max(x1 - x0, z1 - z0) / 2, h: y1 - y0,
      foot: [(x1 - x0) / 2, (z1 - z0) / 2, 0], mesh: F.solid, faces: facesOf(F.solid), color: FURN_COLOR[F.kind] ?? 0x8a6040, furn: { geo: kit.furn.geometry, range: F.range, f: F } });
  }
  // The buildings.
  for (const H of town?.houses ?? []) {
    const kind = H.name === 'fuelstop' ? 'station' : H.name === 'watertower' ? 'tower' : 'house';
    const b = H.box, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    items.push({ kind, hp: R[kind], pos: new THREE.Vector3(c.x, b.min.y, c.z), r: Math.min(s.x, s.z) / 2, h: s.y, foot: [s.x / 2, s.z / 2, 0], mesh: H.group, faces: facesOf(H.group), color: COLOR[H.name] ?? COLOR[kind], box: b.clone() });
  }
  // The AC units on the walls (world/wallUnits.js): last, so every piece before keeps its number (the server's list).
  for (const U of WALL_UNITS) { const f = facesOf(U.solid); if (f.length) items.push({ kind: 'unit', hp: R.unit * 0.7, pos: U.pos.clone(), r: U.r, h: U.h, foot: U.foot, mesh: U.seen, faces: f, color: U.color, unit: U }); }
  return items;
}

const BUILDING = new Set(['house', 'station', 'tower']);

export function townKinds({ root, effects, sound, ground, onExplode = () => {}, onCollapse = () => {}, onCrush = () => {}, onFurniture = () => {}, lite = false }) {
  const T = TOWN_BREAK;
  const bodies = [], moved = [], tips = [], leaks = [], made = [], smokers = []; // (the terraces' pieces: world/structures/terrace.js)
  const chunks = new Pieces(root, new THREE.BoxGeometry(1, 0.7, 0.8), new THREE.MeshStandardMaterial({ roughness: 0.95 }), T.chunks);
  chunks.mesh.name = 'town_break_chunks';
  const shaking = new Set(), falling = [], heaps = [], booms = [];
  let buildings = [], scars = new Set(), roofItems = [];
  const scarred = new Map(); // mesh -> its own material(s), put back by reset

  function dust(at, n, spread, size = 1, dark = false) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.28), v = rand(0.4, 2);
      effects.smoke.spawn({
        pos: new THREE.Vector3(at.x + Math.cos(a) * spread * Math.random(), at.y + rand(0, 0.5), at.z + Math.sin(a) * spread * Math.random()),
        vel: new THREE.Vector3(Math.cos(a) * v, rand(0.3, 1.2), Math.sin(a) * v), drag: 1.5, gravity: 0.02,
        size: rand(0.8, 1.5) * size * T.dust, size1: rand(3, 5.5) * size * T.dust, grow: 0.4, life: rand(2, 3.6), frame0: 4, frame1: 56,
        color: dark ? [0.45, 0.42, 0.4] : [0.9, 0.82, 0.7], color1: dark ? [0.6, 0.58, 0.56] : [1.1, 1.02, 0.92], alpha: 0.45, fadeIn: 0.05, fadeOut: 0.6, wind: 0.4, spin: rand(-0.5, 0.5),
      });
    }
  }
  function throwChunks(it, at, dir, n, speed, size, life = 5) {
    _c.set(it.color);
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(0.3, 1) * speed);
      if (dir) _v.addScaledVector(dir, speed * 0.6);
      const col = _c.clone().offsetHSL(rand(-0.02, 0.02), rand(-0.05, 0.05), rand(-0.1, 0.06));
      chunks.add(_w.copy(at), _v, size * rand(0.4, 1.3), col, life * rand(0.8, 1.2));
    }
  }
  // A point on (or in) it near p: its box's nearest point, a little in.
  function nearOn(it, p, out) {
    const [hx, hz, yaw] = it.foot, c = Math.cos(yaw), s = Math.sin(yaw), dx = p.x - it.pos.x, dz = p.z - it.pos.z;
    const lx = THREE.MathUtils.clamp(dx * c - dz * s, -hx, hx), lz = THREE.MathUtils.clamp(dx * s + dz * c, -hz, hz);
    return out.set(it.pos.x + lx * c + lz * s, THREE.MathUtils.clamp(p.y, it.pos.y + 0.2, it.pos.y + it.h), it.pos.z - lx * s + lz * c);
  }
  // Past half its health: darker, scarred.
  function scar(it) {
    if (it.scarred) return;
    it.scarred = true; scars.add(it);
    it.mesh.traverse((m) => {
      if (!m.isMesh || m.userData.outline || !m.material || scarred.has(m)) return;
      scarred.set(m, m.material);
      const dim = (mt) => { const c = mt.clone(); if (c.color) c.color.multiplyScalar(0.72); return c; };
      m.material = Array.isArray(m.material) ? m.material.map(dim) : dim(m.material);
    });
  }
  function shake(it, amount) {
    if (!it.base) it.base = it.mesh.position.clone();
    it.shakeT = T.shake.t;
    it.shakeA = Math.min(BUILDING.has(it.kind) ? T.shake.house : T.shake.wall, (amount / it.max) * (BUILDING.has(it.kind) ? 0.2 : 0.6) + 0.01);
    shaking.add(it);
  }

  const piece = {
    hit(it, amount, from, at, blast) {
      const big = BUILDING.has(it.kind);
      if (blast || !big) shake(it, amount);
      if (at) throwChunks(it, at, from ? _v.subVectors(from, at).normalize().clone() : null, big ? 2 : 3, 3, big ? 0.14 : 0.1, 2.5);
      if (blast && from) {
        const p = nearOn(it, from, new THREE.Vector3()), dir = _v.subVectors(p, from).setY(0).normalize().clone();
        throwChunks(it, p, dir, Math.round(4 + amount / 40), 5, big ? 0.3 : 0.22, 4);
        dust(p, big ? 3 : 2, big ? 1.5 : 0.8, big ? 1.1 : 0.7);
      }
      if (it.hp < it.max * T.scar) scar(it);
    },
    break(it, from) {
      shaking.delete(it); if (it.base) it.mesh.position.copy(it.base);
      if (BUILDING.has(it.kind)) return collapse(it, from);
      it.mesh.visible = false;
      const mid = _w.copy(it.pos).setY(it.pos.y + it.h / 2).clone(), dir = from ? new THREE.Vector3().subVectors(mid, from).setY(0).normalize() : null;
      const n = Math.min(44, Math.round(10 + it.r * 2 * it.h * 7));
      for (let k = 0; k < n; k++) {
        const [hx, hz, yaw] = it.foot, lx = rand(-hx, hx), lz = rand(-hz, hz), c = Math.cos(yaw), s = Math.sin(yaw);
        const p = new THREE.Vector3(it.pos.x + lx * c + lz * s, it.pos.y + rand(0.1, it.h), it.pos.z - lx * s + lz * c);
        throwChunks(it, p, dir, 1, rand(2, 5), rand(0.16, 0.42), 7);
      }
      dust(mid, 4, it.r, 1);
      sound('rockBreak', mid, it.kind === 'wall' ? 0.9 : 0.7);
    },
    settle(it) {
      shaking.delete(it); if (it.base) it.mesh.position.copy(it.base);
      it.mesh.visible = false;
      if (BUILDING.has(it.kind)) heap(it);
    },
  };

  // ---- the roof terraces' pieces ----
  // Something falling for real: moved under the scene where it is (its geometry centred on itself first, put back by
  // reset), then gravity, tumbling, bouncing and sliding on whatever's under it, till it rests.
  function fall(mesh, v, w, { crush = false, keep = true } = {}) {
    const D = T.debris;
    if (bodies.filter((b) => !b.rest).length >= (lite ? D.lite : D.max)) { if (!keep) { mesh.parent?.remove(mesh); return; } }
    if (keep && !mesh.geometry && !moved.some((mv) => mv.mesh === mesh)) moved.push({ mesh, parent: mesh.parent, pos: mesh.position.clone(), quat: mesh.quaternion.clone(), c: null }); // (a group: put back as it was)
    if (keep && mesh.geometry && !mesh.userData.centred) {
      mesh.geometry.computeBoundingBox(); const c = mesh.geometry.boundingBox.getCenter(new THREE.Vector3());
      moved.push({ mesh, parent: mesh.parent, pos: mesh.position.clone(), quat: mesh.quaternion.clone(), c });
      mesh.geometry.translate(-c.x, -c.y, -c.z); mesh.position.add(c); mesh.userData.centred = true;
    }
    mesh.updateMatrixWorld(true); root.attach(mesh); mesh.visible = true;
    const box = new THREE.Box3().setFromObject(mesh), half = Math.max(0.05, Math.min(box.max.y - box.min.y, box.max.x - box.min.x, box.max.z - box.min.z) / 2);
    bodies.push({ m: mesh, v, w, half, rest: false, crush, landed: false });
  }
  function updateBodies(dt) {
    const D = T.debris;
    for (const b of bodies) {
      if (b.rest) continue;
      const m = b.m, p = m.position;
      b.v.y -= D.g * dt; p.addScaledVector(b.v, dt);
      const wl = b.w.length(); if (wl > 1e-3) m.quaternion.premultiply(_q.setFromAxisAngle(_v.copy(b.w).divideScalar(wl), wl * dt));
      const g = ground(p.x, p.z, p.y + 0.4);
      if (p.y - b.half < g) {
        p.y = g + b.half;
        const hard = -b.v.y;
        if (hard > 2) {
          if (!b.landed) { b.landed = true; dust(p, 2, 0.6, 0.6); sound('rockBreak', p, Math.min(1, 0.3 + hard * 0.08)); if (b.crush && hard > D.crush) onCrush(p.clone(), D.crushR); }
          b.v.y = hard * D.bounce; b.v.x *= D.slide; b.v.z *= D.slide; b.w.multiplyScalar(0.5);
        } else {
          b.v.y = 0; const k = Math.pow(0.02, dt); b.v.x *= k; b.v.z *= k; b.w.multiplyScalar(k);
          if (Math.hypot(b.v.x, b.v.z) < D.rest && b.w.length() < D.rest * 2) b.rest = true;
        }
      }
      if (p.y < -50) b.rest = true;
    }
  }
  // A slab of the parapet: a plain box in its colour, made here (taken away by reset).
  const slabMat = new Map();
  function slab(it, at, size) {
    const mat = slabMat.get(it.color) ?? slabMat.set(it.color, new THREE.MeshStandardMaterial({ color: it.color, roughness: 0.95 })).get(it.color);
    const m = new THREE.Mesh(new THREE.BoxGeometry(...size), mat); m.name = 'town_parapet_slab'; m.castShadow = m.receiveShadow = true; m.userData.ghost = true;
    m.position.copy(at); root.add(m); made.push(m); m.userData.centred = true;
    return m;
  }
  const roofPiece = {
    hit(it, amount, from, at, blast) {
      shake(it, amount);
      if (it.kind === 'unit') {
        if (at) { _c.set(0xfff0b0); for (let i = 0; i < 3; i++) chunks.add(_w.copy(at), _v.set(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).multiplyScalar(3), 0.03, _c.clone(), 0.5); zap(at, 0.18, 0.5); } // (sparks, and a short electric arc off it)
        if (it.hp < it.max * 0.5 && !it.unit.stopped) { it.unit.stopped = true; smokers.push({ it, t: T.unit.smoke * 2, puff: 0 }); }
      } else if (at) throwChunks(it, at, from ? _v.subVectors(from, at).normalize().clone() : null, 3, 2.5, 0.08, 2.5);
      if (blast && from) dust(nearOn(it, from, new THREE.Vector3()), 1, 0.5, 0.6); // (no scarring: their materials are the kit's own)
    },
    break(it, from) {
      shaking.delete(it); if (it.base) it.mesh.position.copy(it.base);
      if (it.kind === 'unit') return it.unit.sub === 'tank' ? burst(it, from, false) : it.unit.sub === 'wall' ? drop(it, from, false) : tip(it, from, false);
      // a parapet section (or a screen on one): bursts; slabs of it tumble off outward; what hung on it falls too
      it.mesh.visible = false;
      const [ox, oz] = it.out, away = from ? new THREE.Vector3().subVectors(it.pos, from).setY(0) : new THREE.Vector3(ox, 0, oz);
      if (away.lengthSq() < 1e-4) away.set(ox, 0, oz);
      away.normalize();
      const mid = _w.copy(it.pos).setY(it.pos.y + it.h / 2).clone(), n = Math.min(30, Math.round(12 + it.r * 6));
      for (let k = 0; k < n; k++) {
        const [hx, hz] = it.foot, p = new THREE.Vector3(it.pos.x + rand(-hx, hx), it.pos.y + rand(0.05, it.h), it.pos.z + rand(-hz, hz));
        throwChunks(it, p, away, 1, rand(2, 4.5), rand(0.1, 0.26), 6);
      }
      const [sx, sy, sz] = it.size, ns = Math.abs(it.out[1]) > 0.5, ns2 = lite ? 1 : T.debris.slabs;
      for (let k = 0; k < ns2; k++) {
        const u = (k + 0.5) / ns2 - 0.5, at = new THREE.Vector3(it.pos.x + (ns ? u * sx : 0), it.pos.y + sy * 0.5, it.pos.z + (ns ? 0 : u * sz));
        const m = slab(it, at, ns ? [sx / ns2 * 0.85, sy * 0.8, sz * 0.9] : [sx * 0.9, sy * 0.8, sz / ns2 * 0.85]);
        fall(m, new THREE.Vector3(ox * rand(1.2, 2.4) + away.x * 1.5, rand(1, 2.5), oz * rand(1.2, 2.4) + away.z * 1.5), new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(3), { crush: true, keep: false }); // (past the cap: not thrown at all)
      }
      if (it.attached?.visible !== false && it.attached) fall(it.attached, new THREE.Vector3(ox * rand(0.6, 1.4), rand(0.5, 1.5), oz * rand(0.6, 1.4)), new THREE.Vector3(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).multiplyScalar(1.5));
      if (it.stains && !it.stainKeep) it.stainKeep = hideRange(it.stains.geo, it.stains.range);
      dust(mid, 3, it.r * 0.8, 0.9);
      sound('rockBreak', mid, 0.8);
    },
    settle(it) {
      shaking.delete(it); if (it.base) it.mesh.position.copy(it.base);
      if (it.kind === 'unit') return it.unit.sub === 'tank' ? burst(it, null, true) : it.unit.sub === 'wall' ? drop(it, null, true) : tip(it, null, true);
      it.mesh.visible = false; if (it.attached) it.attached.visible = false;
      if (it.stains && !it.stainKeep) it.stainKeep = hideRange(it.stains.geo, it.stains.range);
    },
  };
  // An AC unit tipping off its skid, away from what broke it (onto its side), smoking a while.
  function tip(it, from, now) {
    const U = it.unit, m = it.mesh; U.broken = U.stopped = true;
    const dir = from ? new THREE.Vector3().subVectors(it.pos, from).setY(0) : new THREE.Vector3(Math.sin(U.yaw ?? 0), 0, Math.cos(U.yaw ?? 0));
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    const reach = Math.abs(dir.x) * it.foot[0] + Math.abs(dir.z) * it.foot[1]; // (roughly to its edge that way)
    m.parent.updateMatrixWorld(true);
    const pivot = m.parent.worldToLocal(it.pos.clone().addScaledVector(dir, reach)), axis = new THREE.Vector3(dir.z, 0, -dir.x);
    const rec = { m, pivot, axis, pos0: m.position.clone(), q0: m.quaternion.clone(), ang: 0, vel: 0, to: Math.PI / 2 * 0.96, done: false };
    tips.push(rec);
    if (now) { rec.ang = rec.to; rec.done = true; poseTip(rec); return; }
    _c.set(0xfff0b0); for (let i = 0; i < 10; i++) chunks.add(_w.copy(it.pos).setY(it.pos.y + it.h * 0.6), _v.set(rand(-1, 1), rand(0.5, 2), rand(-1, 1)).multiplyScalar(4), 0.035, _c.clone(), 0.7);
    throwChunks(it, it.pos.clone().setY(it.pos.y + it.h / 2), dir, 6, 3, 0.1, 4);
    zap(it.pos.clone().setY(it.pos.y + it.h * 0.6), 1.6, 1.2); // (shorting out: arcs, a flash, sparks)
    smokers.push({ it, t: T.unit.smoke, puff: 0 });
    sound('rockBreak', it.pos, 0.6);
  }
  function poseTip(r) {
    _q.setFromAxisAngle(r.axis, r.ang);
    r.m.position.copy(r.pos0).sub(r.pivot).applyQuaternion(_q).add(r.pivot);
    r.m.quaternion.copy(r.q0).premultiply(_q);
  }
  // A wall AC unit broken: it shorts out (arcs and a burst of electric sparks), tears off its brackets and drops off
  // the wall, tumbling, and lies smoking and fizzing where it lands.
  function drop(it, from, now) {
    const U = it.unit, m = it.mesh; U.broken = U.stopped = true;
    const out = new THREE.Vector3(Math.sin(U.yaw ?? 0), 0, Math.cos(U.yaw ?? 0));
    if (now) { m.visible = false; return; }
    const at = it.pos.clone().setY(it.pos.y + it.h / 2);
    zap(at, 2.2, 1.6);
    _c.set(0xbfe4ff); for (let i = 0; i < 16; i++) chunks.add(_w.copy(at), _v.set(rand(-1, 1), rand(0.3, 2), rand(-1, 1)).add(out).multiplyScalar(4), 0.03, _c.clone(), 0.8);
    throwChunks(it, at, out, 5, 2.5, 0.08, 4);
    fall(m, out.clone().multiplyScalar(rand(1.2, 2)).setY(rand(0.6, 1.4)), new THREE.Vector3(rand(-3, 3), rand(-2, 2), rand(-3, 3)));
    smokers.push({ it, t: T.unit.smoke, puff: 0, at: m, fizz: 0 });
    sound('rockBreak', it.pos, 0.6);
  }
  // Electricity: jagged blue-white arcs jumping off a point (re-struck every few frames), a flash, blue sparks.
  const zapMat = new THREE.LineBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const flashTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(230,245,255,1)'); g.addColorStop(0.3, 'rgba(120,190,255,0.6)'); g.addColorStop(1, 'rgba(80,150,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const zaps = [];
  function zap(at, t, size = 1) {
    if (zaps.length > 12) return;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6 * 8 * 3 * 2), 3));
    const line = new THREE.LineSegments(geo, zapMat.clone()); line.frustumCulled = false; line.renderOrder = 5; root.add(line);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    fl.scale.setScalar(0.9 * size); fl.position.copy(at); root.add(fl);
    zaps.push({ at: at.clone(), t, t0: t, size, line, fl, next: 0 });
    sound('shortOut', at, Math.min(0.8, 0.25 + t * 0.25));
  }
  function strike(z) {
    const p = z.line.geometry.attributes.position, a = p.array, n = 3 + Math.floor(Math.random() * 4);
    let k = 0;
    for (let b = 0; b < n; b++) {
      const dir = _v.set(rand(-1, 1), rand(-0.6, 1), rand(-1, 1)).normalize(), len = rand(0.25, 0.7) * z.size;
      let px = z.at.x, py = z.at.y, pz = z.at.z;
      for (let s = 0; s < 8; s++) {
        const f = len / 8, nx = px + dir.x * f + rand(-0.06, 0.06) * z.size, ny = py + dir.y * f + rand(-0.06, 0.06) * z.size, nz = pz + dir.z * f + rand(-0.06, 0.06) * z.size;
        a[k++] = px; a[k++] = py; a[k++] = pz; a[k++] = nx; a[k++] = ny; a[k++] = nz; px = nx; py = ny; pz = nz;
      }
    }
    p.needsUpdate = true; z.line.geometry.setDrawRange(0, k / 3);
  }
  function updateZaps(dt, camera) {
    for (let i = zaps.length - 1; i >= 0; i--) {
      const z = zaps[i]; z.t -= dt;
      if (z.t <= 0) { root.remove(z.line); root.remove(z.fl); z.line.geometry.dispose(); z.line.material.dispose(); z.fl.material.dispose(); zaps.splice(i, 1); continue; }
      if ((z.next -= dt) <= 0) {
        z.next = rand(0.03, 0.08); strike(z);
        const on = Math.random() < 0.75; z.line.visible = on; z.fl.material.opacity = on ? rand(0.5, 1) : 0.1;
        if (Math.random() < 0.5) { _c.set(Math.random() < 0.5 ? 0xbfe4ff : 0xffffff); for (let s = 0; s < 3; s++) chunks.add(_w.copy(z.at), _v.set(rand(-1, 1), rand(0, 1.6), rand(-1, 1)).multiplyScalar(3.5), 0.02, _c.clone(), 0.45); }
      }
      z.line.material.opacity = Math.min(1, z.t / Math.min(0.3, z.t0));
      if (camera) z.fl.position.copy(z.at).addScaledVector(_v.subVectors(camera.position, z.at).normalize(), 0.6 * z.size); // (the glow drawn in front of the wall it's on, not cut by it)
    }
  }
  // A water tank bursting: knocked off its stand for real (thrown away from the hit, tumbling, bouncing on the roof),
  // light-blue water gushing out as it goes, a light-blue puddle spreading under the stand.
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x8fd3f4, emissive: 0x3a86b8, emissiveIntensity: 0.25, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 });
  function burst(it, from, now) {
    const U = it.unit, m = it.mesh; U.broken = true;
    const base = new THREE.Vector3().copy(it.pos);
    m.parent.updateMatrixWorld(true);
    const pivot = m.parent.worldToLocal(base.clone());
    const p = new THREE.Mesh(new THREE.CircleGeometry(1, 20), puddleMat); p.rotation.x = -Math.PI / 2; p.name = 'town_tank_puddle'; p.userData.ghost = true;
    const gy = ground(base.x, base.z, base.y - 0.2);
    p.position.set(base.x, gy + 0.012, base.z); p.scale.setScalar(0.01); root.add(p); made.push(p);
    const dir = from ? new THREE.Vector3().subVectors(from, base).setY(0).normalize() : new THREE.Vector3(1, 0, 0);
    const rec = { it, m, pivot, pos0: m.position.clone(), s0: m.scale.clone(), t: now ? 99 : 0, p, dir, puff: 0, thrown: !now };
    leaks.push(rec);
    if (!now) {
      sound('rockBreak', base, 0.5);
      const away = from ? new THREE.Vector3().subVectors(base, from).setY(0).normalize() : dir.clone().negate();
      fall(m, away.clone().multiplyScalar(rand(2.2, 3.2)).setY(rand(2.2, 3)), new THREE.Vector3(away.z, 0, -away.x).multiplyScalar(rand(3, 5)).add(new THREE.Vector3(0, rand(-1, 1), 0)));
      rec.body = bodies[bodies.length - 1];
      _c.set(0x9fdcff); for (let i = 0; i < 18; i++) chunks.add(_w.copy(base).setY(base.y + it.h * 0.5), _v.set(rand(-1, 1), rand(0.4, 1.6), rand(-1, 1)).multiplyScalar(3.5), rand(0.04, 0.09), _c.clone(), rand(0.5, 0.9)); // (the splash)
    } else m.visible = false;
  }

  // A building coming down.
  function collapse(it, from) {
    const g = it.mesh, dir = from ? new THREE.Vector3().subVectors(it.pos, from).setY(0) : new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1));
    if (dir.lengthSq() < 1e-4) dir.set(1, 0, 0);
    dir.normalize();
    falling.push({ it, t: 0, phase: 'creak', base: g.position.clone(), rot: g.rotation.clone(), axis: new THREE.Vector3(dir.z, 0, -dir.x), puff: 0 });
    sound('collapse', _w.copy(it.pos).setY(it.pos.y + it.h / 2), 1);
    onCollapse(it);
    if (it.kind === 'station') {
      const c = it.pos.clone().setY(it.pos.y + 1.2);
      onExplode(c.clone(), it); // (the blast: offline the game's, online the server's)
      for (const [k, t] of T.boom.entries()) if (k) booms.push({ t, at: c.clone().add(new THREE.Vector3(rand(-1, 1) * it.foot[0] * 0.6, rand(0.5, 3), rand(-1, 1) * it.foot[1] * 0.6)) });
      dust(c, 8, it.r, 1.6, true);
    }
  }
  // Its heap of rubble where it stood (only seen: nothing stops at it).
  function heap(it) {
    const n = T.rubble, geo = new THREE.DodecahedronGeometry(1, 0), mat = new THREE.MeshStandardMaterial({ roughness: 1 });
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    const [hx, hz] = it.foot, M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3();
    _c.set(it.color);
    for (let i = 0; i < n; i++) {
      const u = rand(-1, 1) * Math.sqrt(Math.random()), w = rand(-1, 1) * Math.sqrt(Math.random()), x = it.pos.x + u * hx * 0.9, z = it.pos.z + w * hz * 0.9;
      const tall = (1 - Math.max(Math.abs(u), Math.abs(w))) * Math.min(2.2, it.h * 0.22);
      const sz = rand(0.5, 1.4) * Math.min(1.6, 0.4 + Math.min(hx, hz) * 0.18);
      P.set(x, ground(x, z, it.pos.y + 1) + tall * rand(0.2, 1) - sz * 0.3, z);
      Q.setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)));
      S.set(sz * rand(0.8, 1.6), sz * rand(0.4, 0.8), sz * rand(0.8, 1.4));
      m.setMatrixAt(i, M4.compose(P, Q, S));
      m.setColorAt(i, _c.clone().offsetHSL(0, rand(-0.05, 0.05), rand(-0.14, 0.05)));
    }
    m.castShadow = m.receiveShadow = true; m.name = 'town_rubble'; m.userData.ghost = true;
    root.add(m); heaps.push(m);
  }

  // The kit buildings' furniture: a hit knocks chips and splinters off; broken, it's gone from its building's
  // furniture mesh and falls apart in pieces (world/interior/indoor.js, through onFurniture).
  const furnItems = [];
  const furniture = {
    hit(it, amount, from, at, blast) {
      if (at) throwChunks(it, at, from ? _v.subVectors(from, at).normalize().clone() : null, blast ? 4 : 2, 2.2, 0.05, 2);
      if (!blast) sound(it.sub === 'shelf' ? 'tink' : 'knockWood', at ?? it.pos, 0.5);
    },
    break(it, from) {
      if (!it.furn.keep) it.furn.keep = hideRange(it.furn.geo, it.furn.range);
      onFurniture(it.furn.f, from, false);
      dust(_w.copy(it.pos).setY(it.pos.y + it.h / 2), 1, it.r * 0.6, 0.4);
    },
    settle(it) {
      if (!it.furn.keep) it.furn.keep = hideRange(it.furn.geo, it.furn.range);
      onFurniture(it.furn.f, null, true);
    },
  };
  return {
    wall: piece, barrier: piece, house: piece, station: piece, tower: piece, parapet: roofPiece, unit: roofPiece, furniture,
    // A hole blown in a building's wall (world/wallHole.js): its rubble thrown out towards the blast (n), dust.
    hole(it, c, n, r) {
      throwChunks(it, c, n, Math.round(10 + r * 10), 4.5, 0.32, 6);
      dust(c, 5, r, 0.8);
      sound('rockBreak', c, 0.8);
    },
    update(dt, camera) {
      for (const it of shaking) {
        it.shakeT -= dt;
        if (it.shakeT <= 0) { it.mesh.position.copy(it.base); shaking.delete(it); continue; }
        const a = it.shakeA * (it.shakeT / T.shake.t);
        it.mesh.position.set(it.base.x + rand(-a, a), it.base.y + rand(-a, a) * 0.3, it.base.z + rand(-a, a));
      }
      // Smoke from badly hurt buildings' roofs.
      for (const it of buildings) {
        if (it.broken || it.hp >= it.max * T.smoke.from) continue;
        if (it.hp < it.max * T.scar) scar(it); // (as it was when you joined, too)
        const heavy = it.hp < it.max * T.smoke.heavy;
        it.puff = (it.puff ?? 0) - dt;
        if (it.puff > 0) continue;
        it.puff = T.smoke.every * (heavy ? 0.45 : 1) * rand(0.7, 1.3);
        const [hx, hz] = it.foot, p = new THREE.Vector3(it.pos.x + rand(-hx, hx) * 0.5, it.pos.y + it.h * 0.85, it.pos.z + rand(-hz, hz) * 0.5);
        effects.smoke.spawn({
          pos: p, vel: new THREE.Vector3(rand(-0.2, 0.2), rand(1.2, 2.2), rand(-0.2, 0.2)), drag: 0.6, gravity: -0.05,
          size: rand(1, 1.8), size1: rand(4, 7) * (heavy ? 1.4 : 1), grow: 0.3, life: rand(4, 6.5), frame0: 4, frame1: 56,
          color: heavy ? [0.16, 0.15, 0.15] : [0.42, 0.4, 0.38], color1: heavy ? [0.3, 0.29, 0.28] : [0.65, 0.63, 0.6], alpha: heavy ? 0.55 : 0.38, fadeIn: 0.1, fadeOut: 0.6, wind: 0.8, spin: rand(-0.4, 0.4),
        });
      }
      // Buildings coming down.
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i], it = f.it, g = it.mesh;
        f.t += dt; f.puff -= dt;
        const [hx, hz] = it.foot;
        if (f.phase === 'creak') {
          const a = 0.05 * (f.t / T.collapse.creak);
          g.position.set(f.base.x + rand(-a, a), f.base.y, f.base.z + rand(-a, a));
          if (f.puff <= 0) { f.puff = 0.12; throwChunks(it, new THREE.Vector3(it.pos.x + rand(-hx, hx), it.pos.y + it.h * rand(0.5, 1), it.pos.z + rand(-hz, hz)), null, 2, 1.5, 0.2, 3); }
          if (f.t > T.collapse.creak) { f.phase = 'fall'; f.t = 0; }
        } else {
          const k = Math.min(1, f.t / T.collapse.fall), e = k * k * (1.6 - 0.6 * k);
          g.position.set(f.base.x + rand(-0.04, 0.04), f.base.y - e * it.h * T.collapse.under, f.base.z + rand(-0.04, 0.04));
          g.rotation.copy(f.rot); g.rotateOnWorldAxis(f.axis, e * 0.09);
          if (f.puff <= 0) {
            f.puff = 0.07;
            for (let n = 0; n < 2; n++) { // (dust boiling out round its foot)
              const a = rand(0, 6.28), p = new THREE.Vector3(it.pos.x + Math.cos(a) * hx * 1.05, it.pos.y, it.pos.z + Math.sin(a) * hz * 1.05);
              dust(p, 1, 1, 1.6);
            }
            const top = it.pos.y + it.h * (1 - e * T.collapse.under);
            throwChunks(it, new THREE.Vector3(it.pos.x + rand(-hx, hx), Math.max(it.pos.y + 0.5, top), it.pos.z + rand(-hz, hz)), null, 3, 3.5, rand(0.2, 0.5), 5);
          }
          if (camera) { const d = camera.position.distanceTo(it.pos); if (d < 45) effects.shake = Math.max(effects.shake, 0.45 * (1 - d / 45) * (1 - k * 0.5)); }
          if (k >= 1) {
            g.visible = false; g.position.copy(f.base); g.rotation.copy(f.rot);
            dust(it.pos, 10, Math.max(hx, hz), 2);
            heap(it);
            falling.splice(i, 1);
          }
        }
      }
      for (let i = booms.length - 1; i >= 0; i--) { const b = booms[i]; b.t -= dt; if (b.t <= 0) { effects.explode(b.at, camera); booms.splice(i, 1); } }
      // the terraces: falling pieces, AC units tipping, tanks leaking, hurt units smoking
      updateBodies(dt);
      updateZaps(dt, camera);
      for (const r of tips) {
        if (r.done) continue;
        r.vel += dt * 14 * Math.max(0.2, Math.sin(r.ang + 0.25)); r.ang += r.vel * dt;
        if (r.ang >= r.to) { r.ang = r.to; if (r.vel > 1.5) { r.vel *= -0.25; dust(_w.copy(r.m.parent.localToWorld(r.pivot.clone())), 2, 0.6, 0.6); sound('rockBreak', _w, 0.5); } else r.done = true; }
        poseTip(r);
      }
      for (const L of leaks) {
        if (L.t > 50 && L.p.scale.x >= T.unit.puddle) continue;
        L.t += dt;
        if (!L.thrown) { const k = Math.min(1, L.t / T.unit.leak), sy = 1 - T.unit.slump * k * (2 - k) * 0.5;
          L.m.scale.set(L.s0.x * (1 + 0.08 * k), L.s0.y * sy, L.s0.z * (1 + 0.08 * k)); L.m.position.copy(L.pos0).sub(L.pivot).multiply(_w.set(1 + 0.08 * k, sy, 1 + 0.08 * k)).add(L.pivot); }
        L.p.scale.setScalar(Math.max(0.01, T.unit.puddle * Math.min(1, L.t / (T.unit.leak * 1.6))));
        if (L.t < T.unit.leak && (L.puff -= dt) <= 0) {
          L.puff = 0.05;
          const it = L.it, o = L.thrown ? L.m.position.clone() : it.pos.clone().addScaledVector(L.dir, it.r).setY(it.pos.y + it.h * 0.45);
          effects.smoke.spawn({ pos: o, vel: L.dir.clone().multiplyScalar(rand(1.5, 2.6)).add(new THREE.Vector3(rand(-0.3, 0.3), rand(0, 0.6), rand(-0.3, 0.3))), drag: 0.4, gravity: 0.6,
            size: 0.12, size1: 0.45, grow: 0.6, life: rand(0.6, 0.9), frame0: 4, frame1: 56, color: [0.55, 0.82, 0.98], color1: [0.78, 0.92, 1], alpha: 0.6, fadeIn: 0.02, fadeOut: 0.5, wind: 0.1, spin: 0 });
        }
      }
      for (let i = smokers.length - 1; i >= 0; i--) {
        const S = smokers[i]; S.t -= dt; if (S.t <= 0) { smokers.splice(i, 1); continue; }
        if ((S.puff -= dt) > 0) continue;
        S.puff = rand(0.3, 0.6);
        const it = S.it, sp = S.at ? S.at.getWorldPosition(new THREE.Vector3()).setY(S.at.getWorldPosition(_w).y - it.h * 0.5) : it.pos;
        if (S.at && Math.random() < 0.35) zap(sp.clone().setY(sp.y + it.h * 0.5), 0.25, 0.6); // (still fizzing where it lies)
        effects.smoke.spawn({ pos: new THREE.Vector3(sp.x + rand(-0.3, 0.3), sp.y + it.h, sp.z + rand(-0.3, 0.3)), vel: new THREE.Vector3(rand(-0.1, 0.1), rand(0.6, 1.1), rand(-0.1, 0.1)), drag: 0.6, gravity: -0.05,
          size: 0.3, size1: rand(1.2, 2), grow: 0.4, life: rand(2.5, 3.5), frame0: 4, frame1: 56, color: [0.2, 0.2, 0.2], color1: [0.4, 0.4, 0.4], alpha: 0.4, fadeIn: 0.1, fadeOut: 0.6, wind: 0.8, spin: rand(-0.4, 0.4) });
      }
      chunks.update(dt, ground);
    },
    reset() {
      for (const it of shaking) if (it.base) it.mesh.position.copy(it.base);
      for (const f of falling) { f.it.mesh.position.copy(f.base); f.it.mesh.rotation.copy(f.rot); }
      for (const [m, mat] of scarred) { for (const c of [].concat(m.material)) c.dispose(); m.material = mat; }
      for (const h of heaps) { root.remove(h); h.geometry.dispose(); h.material.dispose(); }
      for (const it of scars) it.scarred = false;
      shaking.clear(); scarred.clear(); scars.clear(); falling.length = heaps.length = booms.length = 0;
      chunks.clear();
      // the terraces' pieces: back where they were, as they were
      for (const r of tips) { r.m.position.copy(r.pos0); r.m.quaternion.copy(r.q0); }
      for (const L of leaks) { L.m.position.copy(L.pos0); L.m.scale.copy(L.s0); }
      for (const mv of moved) { const m = mv.mesh; mv.parent.add(m); if (mv.c) { m.geometry.translate(mv.c.x, mv.c.y, mv.c.z); m.userData.centred = false; } m.position.copy(mv.pos); m.quaternion.copy(mv.quat); m.visible = true; }
      for (const m of made) { root.remove(m); m.geometry.dispose(); }
      for (const it of roofItems) { if (it.stainKeep) { showRange(it.stains.geo, it.stains.range, it.stainKeep); it.stainKeep = null; } it.mesh.visible = true; if (it.attached) it.attached.visible = true; if (it.unit) it.unit.broken = it.unit.stopped = false; }
      for (const z of zaps) { root.remove(z.line); root.remove(z.fl); } zaps.length = 0;
      bodies.length = moved.length = tips.length = leaks.length = made.length = smokers.length = 0;
      for (const it of furnItems) if (it.furn.keep) { showRange(it.furn.geo, it.furn.range, it.furn.keep); it.furn.keep = null; }
    },
    attach(items) { furnItems.length = 0; furnItems.push(...items.filter((it) => it.kind === 'furniture')); buildings = items.filter((it) => BUILDING.has(it.kind)); roofItems = items.filter((it) => it.kind === 'parapet' || it.kind === 'unit'); },
  };
}
