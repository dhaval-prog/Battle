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
//   townBreakables({ solids, town, cover }) -> items (for createForestBreak's list)
//   townKinds({ root, effects, sound, ground, onExplode, onCollapse }) -> kinds (createForestBreak's `kinds`)
import * as THREE from 'three';
import { FOREST_RULES } from './forestRules.js';
import { Pieces } from './forestBreak.js';

export const TOWN_BREAK = {
  chunks: 320, dust: 0.9, // pooled chunks; dust scale
  shake: { t: 0.22, wall: 0.05, house: 0.035 }, // s a hit shakes a piece; how far (m), at most
  scar: 0.5, // health left when it's scarred
  smoke: { from: 0.6, heavy: 0.3, every: 0.28 }, // a building smokes below this much health, heavily below `heavy`; s between puffs
  collapse: { creak: 0.8, fall: 2.6, under: 1.04 }, // s groaning before it goes; s coming down; how far it sinks (times its height)
  rubble: 34, // lumps in a building's heap
  boom: [0, 0.35, 0.8], // s: the fuel stop's fireballs
};
// What each is made of: its chips' colour.
const COLOR = {
  concrete_barrier: 0x9d9b95, orange_barrier: 0xe06a28, construction_barricade_barrier: 0xd8d3c8,
  standalone_walls: 0x9b8e7c, wall2: 0x7f6a55, wall3: 0xa2705a, wall4: 0x8e8270,
  ashlar: 0x9b8e7c, brick: 0x9a5640, render: 0xd8d0c0, ruin: 0x8e5a46, // (the code-built walls' kinds: world/structures/walls.js)
  house: 0x8c7c68, station: 0x8f8a82, tower: 0x6a4630, subwayhouse2: 0x5e4c40, stonehouse4: 0x7e7468, house1: 0x8a7660, cornerblock: 0x8a8884,
};
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const rand = (a, b) => a + Math.random() * (b - a);

// The town's pieces that break, in a fixed order (the same for everyone: the server's table is made from it).
export function townBreakables({ solids, town, cover }) {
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
  // The buildings.
  for (const H of town?.houses ?? []) {
    const kind = H.name === 'fuelstop' ? 'station' : H.name === 'watertower' ? 'tower' : 'house';
    const b = H.box, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
    items.push({ kind, hp: R[kind], pos: new THREE.Vector3(c.x, b.min.y, c.z), r: Math.min(s.x, s.z) / 2, h: s.y, foot: [s.x / 2, s.z / 2, 0], mesh: H.group, faces: facesOf(H.group), color: COLOR[H.name] ?? COLOR[kind], box: b.clone() });
  }
  return items;
}

const BUILDING = new Set(['house', 'station', 'tower']);

export function townKinds({ root, effects, sound, ground, onExplode = () => {}, onCollapse = () => {} }) {
  const T = TOWN_BREAK;
  const chunks = new Pieces(root, new THREE.BoxGeometry(1, 0.7, 0.8), new THREE.MeshStandardMaterial({ roughness: 0.95 }), T.chunks);
  chunks.mesh.name = 'town_break_chunks';
  const shaking = new Set(), falling = [], heaps = [], booms = [];
  let buildings = [], scars = new Set();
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

  return {
    wall: piece, barrier: piece, house: piece, station: piece, tower: piece,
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
    },
    attach(items) { buildings = items.filter((it) => BUILDING.has(it.kind)); },
  };
}
