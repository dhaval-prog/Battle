// The forest breaks (world/roomForest.js): its trees, stumps, fallen trunk and rocks take damage from bullets and
// grenades, and give way.
//  - Hit, a tree shudders (bark flying off where it was hit: fx/impacts.js); badly hurt (past half) it leans away
//    from the hits and drops leaves with each one.
//  - Broken, it cracks at the foot (a splintered stump left, sharp spikes of wood standing out of it), creaks and
//    goes over away from what broke it, slowly at first and faster as it falls (a falling pole: its angle's
//    acceleration 3g/2L sin a); it hits the ground in a crash of dust and leaves, bounces a little, and comes
//    apart: the crown collapses into a shower of leaves and the trunk splits into logs that roll apart, settle,
//    and sink away into the forest floor with the chips and splinters. Nothing of it stops anyone once it goes
//    (its collision is taken out: world/solids.js hide).
//  - A stump bursts into chips, the fallen trunk splits into three logs that roll apart, a rock cracks into
//    stones. All of it sinks away after a while.
//  - A grenade hurts everything near it, by how near (FOREST_BREAK.blast); young pines go in one blast.
// Offline, the game works it all out; online, the server keeps every piece's health (server/src/forest.js) and
// each player's game shows what it says (net: 'tree' messages, and the forest as it is for those who join late).
// All put back for the next match (reset).
import * as THREE from 'three';
import { FOREST_RULES, forestBlast, fallTurn, shotDamage } from './forestRules.js';

export const FOREST_BREAK = {
  ...FOREST_RULES, // hp, blast (shared with the online server: world/forestRules.js)
  lean: 0.06, // rad: how far a badly hurt tree leans
  creak: 0.55, // s: cracking at the foot before it goes over
  apart: 0.45, // s on the ground before it comes apart
  stay: 3.5, sink: 1.6, // s the pieces lie, then sink away
  chips: 220, stones: 160, leaves: 340, // pooled pieces
};
const G = 14; // gravity for the pieces (m/s²)
const UP = new THREE.Vector3(0, 1, 0);
const _c = new THREE.Color(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new THREE.Vector3();
const rand = (a, b) => a + Math.random() * (b - a);

// A pool of small pieces (one instanced mesh): thrown, tumbling, bouncing, lying, then sinking away.
export class Pieces {
  constructor(root, geo, mat, max, { leaf = false } = {}) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = !leaf; this.mesh.receiveShadow = true;
    this.mesh.name = leaf ? 'forest_break_leaves' : 'forest_break_pieces';
    root.add(this.mesh);
    this.list = []; this.max = max; this.leaf = leaf;
  }
  add(pos, vel, size, color, life) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({ pos: pos.clone(), vel: vel.clone(), size, color: color.clone(), life, t: 0, rot: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6))), spin: new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(), w: rand(3, 12) * (this.leaf ? 0.4 : 1), rest: false, ph: rand(0, 6) });
  }
  update(dt, ground) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      p.t += dt;
      if (p.t > p.life + FOREST_BREAK.sink) { L.splice(i, 1); continue; }
      if (!p.rest) {
        if (this.leaf) { // (drifting down, fluttering)
          p.vel.y = Math.max(p.vel.y - 6 * dt, -1.3);
          p.vel.x *= Math.exp(-1.5 * dt); p.vel.z *= Math.exp(-1.5 * dt);
          p.pos.x += Math.sin(p.t * 3 + p.ph) * 0.9 * dt; p.pos.z += Math.cos(p.t * 2.3 + p.ph) * 0.9 * dt;
        } else p.vel.y -= G * dt;
        p.pos.addScaledVector(p.vel, dt);
        p.rot.premultiply(_q.setFromAxisAngle(p.spin, p.w * dt));
        const g = ground(p.pos.x, p.pos.z, p.pos.y + 0.5) + p.size * (this.leaf ? 0.02 : 0.35);
        if (p.pos.y < g) {
          p.pos.y = g;
          if (this.leaf || Math.abs(p.vel.y) < 1.2) { p.rest = true; p.vel.set(0, 0, 0); }
          else { p.vel.y *= -0.3; p.vel.x *= 0.55; p.vel.z *= 0.55; p.w *= 0.5; }
        }
      }
      if (p.t > p.life) p.pos.y -= (p.size * 1.2 + 0.05) * dt / FOREST_BREAK.sink; // (sinking away)
    }
    const m = this.mesh;
    for (let i = 0; i < L.length; i++) {
      const p = L[i], k = p.t > p.life ? Math.max(0.01, 1 - (p.t - p.life) / FOREST_BREAK.sink) : Math.min(1, p.t / 0.05 + 0.3);
      m.setMatrixAt(i, _m.compose(p.pos, p.rot, _s.setScalar(p.size * k)));
      m.setColorAt(i, p.color);
    }
    m.count = L.length;
    if (L.length) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  clear() { this.list.length = 0; this.mesh.count = 0; }
}

// items: what can break (made by roomForest.js: see there); mats: { bark, cut } for the logs and stumps;
// leafMap: the fallen leaves' picture; culler(): the scenery's culler (world/cull.js), or null; ground(x, z, y);
// effects: fx/explosion.js Effects (its smoke for the dust; shake); sound(name, pos, volume).
// kinds: { [kind]: { hit(it, amount, from, at, blast), break(it, from), settle(it) }, update(dt, camera), reset() }: the
// pieces of other kinds (the town's: world/townBreak.js), with their health kept here like the forest's.
export function createForestBreak({ root, solids, items, mats, leafMap, culler, ground, effects, sound, kinds = null }) {
  const F = FOREST_BREAK;
  const chipGeo = new THREE.BoxGeometry(1, 0.45, 0.28);
  const stoneGeo = new THREE.IcosahedronGeometry(0.6, 0);
  const leafGeo = new THREE.PlaneGeometry(0.5, 0.5);
  const chips = new Pieces(root, chipGeo, new THREE.MeshStandardMaterial({ roughness: 0.95 }), F.chips);
  const stones = new Pieces(root, stoneGeo, new THREE.MeshStandardMaterial({ roughness: 0.95 }), F.stones);
  const leaves = new Pieces(root, leafGeo, new THREE.MeshStandardMaterial({ map: leafMap, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 }), F.leaves, { leaf: true });
  const bark = new THREE.Color(0x6a3418), wood = new THREE.Color(0xd8a068), stoneC = new THREE.Color(0x6e8580), pine = new THREE.Color(0xe2bf8a);
  const falling = []; // trees going over, and what's left lying
  const logs = []; // logs rolling and lying, then sinking
  const stumps = []; // the splintered stumps left where trees broke
  const byFace = items.filter((it) => it.faces?.length).flatMap((it) => it.faces.map(([a, b]) => [a, b, it]));
  const byFace0 = byFace.length;
  for (const [i, it] of items.entries()) { it.i = i; it.faces0 = it.faces?.length ?? 0; it.max = it.hp; it.shake = 0; it.lean = 0; it.leanDir = new THREE.Vector3(1, 0, 0); }
  kinds?.attach?.(items);

  const C = () => culler?.() ?? null;
  // An instanced copy (a tree, a rock) put at matrix m (16 numbers), or gone.
  function place(it, m) {
    if (C()?.moveCopy(it.meshes[0], it.idx, m)) return;
    for (const mesh of it.meshes) { mesh.setMatrixAt(it.idx, _m.fromArray(m ?? it.mat)); mesh.instanceMatrix.needsUpdate = true; }
  }
  function hide(it) {
    if (it.mesh) { it.mesh.visible = false; return; }
    if (C()?.hideCopy(it.meshes[0], it.idx, true)) return;
    for (const mesh of it.meshes) { mesh.setMatrixAt(it.idx, _m.makeScale(0, 0, 0)); mesh.instanceMatrix.needsUpdate = true; }
  }
  // A tree's matrix tilted about its foot by `a` (rad) towards dir.
  function tilted(it, a, dir, out) {
    _w.crossVectors(UP, dir).normalize();
    _m.makeTranslation(it.pos.x, it.pos.y, it.pos.z).multiply(_m2.makeRotationAxis(_w, a)).multiply(new THREE.Matrix4().makeTranslation(-it.pos.x, -it.pos.y, -it.pos.z));
    return _m.multiply(_m2.fromArray(it.mat)).toArray(out);
  }
  const _arr = new Array(16);

  function dust(at, n, spread, size = 1) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, 6.28), v = rand(0.5, 2.2);
      effects.smoke.spawn({
        pos: new THREE.Vector3(at.x + Math.cos(a) * spread * Math.random(), at.y + rand(0.1, 0.6), at.z + Math.sin(a) * spread * Math.random()),
        vel: new THREE.Vector3(Math.cos(a) * v, rand(0.3, 1.1), Math.sin(a) * v), drag: 1.6, gravity: 0.02,
        size: rand(0.8, 1.4) * size, size1: rand(3, 5) * size, grow: 0.4, life: rand(1.8, 3.2), frame0: 4, frame1: 56,
        color: [0.95, 0.82, 0.66], color1: [1.15, 1.05, 0.92], alpha: 0.42, fadeIn: 0.05, fadeOut: 0.6, wind: 0.4, spin: rand(-0.5, 0.5),
      });
    }
  }
  function burstChips(at, dir, n, speed = 5, size = 0.35, life = F.stay) {
    for (let i = 0; i < n; i++) {
      _v.set(rand(-1, 1), rand(0.3, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(0.4, 1) * speed);
      if (dir) _v.addScaledVector(dir, speed * 0.4);
      chips.add(_w.copy(at).add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.2, 0.4), rand(-0.3, 0.3))), _v, size * rand(0.4, 1.3), Math.random() < 0.55 ? wood : bark, life * rand(0.8, 1.2));
    }
  }
  function burstLeaves(at, n, spread, color) {
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(at.x + rand(-spread, spread), at.y + rand(-spread * 0.4, spread * 0.6), at.z + rand(-spread, spread));
      leaves.add(p, new THREE.Vector3(rand(-2, 2), rand(0, 2.5), rand(-2, 2)), rand(0.6, 1.1), _c.copy(color).offsetHSL(rand(-0.02, 0.02), 0, rand(-0.08, 0.08)), rand(2.5, 5));
    }
  }

  // A splintered stump where a tree broke: the trunk's foot, its top torn into spikes.
  function makeStump(it) {
    const r = it.r, h = rand(0.55, 0.95) * Math.min(1.4, 0.6 + r);
    const g = new THREE.CylinderGeometry(r * 0.92, r * 1.08, h, 14, 2, false);
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      if (P.getY(i) > h / 2 - 1e-3) { // (the top: spikes and splinters)
        const a = Math.atan2(P.getZ(i), P.getX(i)), d = Math.hypot(P.getX(i), P.getZ(i));
        const spike = (0.5 + 0.5 * Math.sin(a * 7 + it.pos.x)) * (0.5 + 0.5 * Math.sin(a * 3 + it.pos.z)) * r * 1.6 * (d / r);
        P.setY(i, h / 2 + spike * rand(0.6, 1.2) - (d < r * 0.3 ? r * 0.4 : 0));
      }
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, [mats.bark, mats.cut, mats.cut]);
    m.position.set(it.pos.x, it.pos.y + h / 2 - 0.05, it.pos.z); m.rotation.y = rand(0, 6);
    m.castShadow = m.receiveShadow = true; m.name = 'forest_break_stump';
    root.add(m); stumps.push(m);
  }
  // A log (a piece of trunk) lying from a to b, rolling off with vel.
  function makeLog(a, b, r, vel, life = F.stay) {
    const len = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r, r * 1.05, len, 12, 1, false);
    const m = new THREE.Mesh(g, [mats.bark, mats.cut, mats.cut]);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(UP, _v.subVectors(b, a).normalize());
    m.castShadow = m.receiveShadow = true; m.name = 'forest_break_log';
    root.add(m);
    const axis = _v.clone();
    logs.push({ m, vel: vel.clone(), r, t: 0, life, axis, roll: new THREE.Vector3().crossVectors(UP, axis).normalize(), w: 0 });
  }

  // Broken: what happens to each kind.
  function breakIt(it, from) {
    if (it.broken) return;
    it.broken = true; it.hp = 0;
    for (const [a, b] of it.faces ?? []) solids.hide(a, b);
    if (kinds?.[it.kind]) { kinds[it.kind].break(it, from); for (const o of items) if (o.onItem === it && !o.broken) breakIt(o, from); return; } // (and what stood on it)
    if (it.kind === 'tree') {
      const dir = new THREE.Vector3().subVectors(it.pos, from ?? _v.set(it.pos.x - 1, 0, it.pos.z)).setY(0);
      if (dir.lengthSq() < 1e-4) dir.set(rand(-1, 1), 0, rand(-1, 1));
      dir.normalize().applyAxisAngle(UP, fallTurn(it.i)); // (the same for every player online)
      // (the copy away; a model of it falling in its place)
      hide(it);
      const pivot = new THREE.Group(), body = it.proxy();
      pivot.position.copy(it.pos); body.matrixAutoUpdate = false;
      body.matrix.copy(new THREE.Matrix4().makeTranslation(-it.pos.x, -it.pos.y, -it.pos.z).multiply(_m2.fromArray(it.mat)));
      pivot.add(body); root.add(pivot);
      // (it was leaning: it goes on from there)
      const a0 = Math.max(0.02, it.lean * Math.max(0, dir.dot(it.leanDir)));
      falling.push({ it, pivot, body, dir, axis: new THREE.Vector3().crossVectors(UP, dir).normalize(), a: a0, w: 0, t: 0, phase: 'creak', bounced: false });
      makeStump(it);
      burstChips(_v.copy(it.pos).setY(it.pos.y + 0.6), dir, it.young ? 8 : 18, 4, it.young ? 0.2 : 0.35);
      dust(it.pos, it.young ? 2 : 4, it.r * 2, it.young ? 0.6 : 1);
      sound('treeCrack', it.pos, it.young ? 0.6 : 1);
    } else if (it.kind === 'stump') {
      hide(it);
      burstChips(_v.copy(it.pos).setY(it.pos.y + 0.4), null, 34, 6, 0.32);
      dust(it.pos, 4, 0.8);
      sound('treeCrack', it.pos, 0.7);
    } else if (it.kind === 'log') {
      hide(it);
      const a = it.pos.clone().addScaledVector(it.axis, -it.len / 2), seg = it.len / 3;
      for (let k = 0; k < 3; k++) {
        const p0 = a.clone().addScaledVector(it.axis, seg * k + 0.08), p1 = a.clone().addScaledVector(it.axis, seg * (k + 1) - 0.08);
        const side = new THREE.Vector3().crossVectors(UP, it.axis).normalize().multiplyScalar(rand(-2.5, 2.5));
        makeLog(p0, p1, it.r * rand(0.9, 1), side.setY(rand(1.5, 3)).addScaledVector(it.axis, (k - 1) * 1.6));
        burstChips(p1, null, 8, 4, 0.3);
      }
      dust(it.pos, 5, it.len * 0.4);
      sound('treeCrack', it.pos, 0.9);
    } else if (it.kind === 'plank') {
      // (a light pine board's piece: snapped out, splinters thrown through, away from what broke it)
      hide(it);
      const dir = from ? new THREE.Vector3().subVectors(it.pos, from).normalize() : null;
      for (let k = 0; k < 9; k++) {
        _v.set(rand(-1, 1), rand(0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 4));
        if (dir) _v.addScaledVector(dir, 3);
        chips.add(_w.copy(it.pos).add(new THREE.Vector3(0, rand(-it.h, it.h) * 0.4, rand(-it.r, it.r) * 0.8)), _v, rand(0.08, 0.22), _c.copy(pine).offsetHSL(0, 0, rand(-0.08, 0.05)), F.stay * rand(0.8, 1.1));
      }
      dust(it.pos, 1, it.r, 0.35);
      sound('treeCrack', it.pos, 0.35);
    } else if (it.kind === 'rock') {
      hide(it);
      const s = it.size;
      for (let k = 0; k < 10 + Math.round(s * 6); k++) {
        _v.set(rand(-1, 1), rand(0.4, 1.4), rand(-1, 1)).normalize().multiplyScalar(rand(1.5, 5));
        stones.add(_w.copy(it.pos).add(new THREE.Vector3(rand(-s, s) * 0.6, rand(0.1, s), rand(-s, s) * 0.6)), _v, rand(0.25, 0.75) * s, _c.copy(stoneC).offsetHSL(0, 0, rand(-0.08, 0.06)), F.stay * rand(0.9, 1.3));
      }
      dust(it.pos, 5, s, 0.8 + s * 0.3);
      sound('rockBreak', it.pos, 0.6 + s * 0.2);
    }
  }

  // Damage to one: shaken, leaning, broken at none left. from: where the damage came from (it falls away from it).
  function damage(it, amount, from, at) {
    if (it.broken || amount <= 0) return;
    it.hp -= amount;
    if (from) { it.leanDir.subVectors(it.pos, from).setY(0); if (it.leanDir.lengthSq() < 1e-4) it.leanDir.set(1, 0, 0); it.leanDir.normalize(); }
    if (it.hp <= 0) { breakIt(it, from); return; }
    if (kinds?.[it.kind]) { kinds[it.kind].hit(it, amount, from, at, !at); return; }
    if (it.kind === 'tree') {
      it.shake = Math.min(1.2, it.shake + 0.35 + amount / 120);
      const hurt = 1 - it.hp / it.max;
      it.lean = F.lean * Math.max(0, (hurt - 0.5) / 0.5);
      if (hurt > 0.4 && !it.young) burstLeaves(_v.copy(it.pos).setY(it.pos.y + it.h * 0.6), 2 + Math.round(amount / 25), it.h * 0.25, it.leafColor);
    } else if (it.kind === 'plank' && at) {
      for (let k = 0; k < 3; k++) chips.add(at, _v.set(rand(-1.5, 1.5), rand(0.5, 2), rand(-1.5, 1.5)), rand(0.05, 0.1), pine, rand(0.8, 1.4));
    } else if (it.kind === 'rock' && at) {
      for (let k = 0; k < 2; k++) stones.add(at, _v.set(rand(-1.5, 1.5), rand(1, 3), rand(-1.5, 1.5)), rand(0.08, 0.16), stoneC, rand(1, 2));
    }
  }

  // A blast's damage to one (and leaves shaken down from a tree near it).
  function blastHit(it, amount, at) {
    if (amount <= 0) return;
    damage(it, amount, at, null);
    if (it.kind === 'tree' && !it.broken && amount > F.blast.damage * 0.45) burstLeaves(_v.copy(it.pos).setY(it.pos.y + it.h * 0.6), 10, it.h * 0.25, it.leafColor);
  }

  return {
    items,
    // A bullet's hit on face id (solids.lastId) at `at`, along dir, from `from`, doing `amount`.
    shot(id, at, from, amount) {
      for (const [a, b, it] of byFace) if (id >= a && id < b) { damage(it, shotDamage(it, amount), from, at); return true; }
      return false;
    },
    // A grenade at `at` (or a bigger blast: B, as FOREST_RULES.blast).
    blast(at, B) {
      for (const it of items) if (!it.broken) blastHit(it, forestBlast(it, at, B), at);
    },
    // Faces a hole in item i's wall made (world/wallHole.js: its pieces round the hole), its own from now on
    // (shot, and gone with it when it breaks); and the item a face is part of (the item itself, or null).
    addFaces(i, ids) {
      const it = items[i];
      if (!it) return;
      for (const id of ids) { it.faces.push([id, id + 1]); byFace.push([id, id + 1, it]); }
      if (it.broken) for (const id of ids) solids.hideId(id);
    },
    // The holes' faces dropped (gone from the map: solids.uncarve, a new match).
    dropFaces() { byFace.length = byFace0; for (const it of items) if (it.faces) it.faces.length = it.faces0; },
    owner(id) {
      for (const [a, b, it] of byFace) if (id >= a && id < b) return it.broken ? null : it;
      return null;
    },
    // The face id (solids.lastId) a shot hit: the number of the item it's part of, or -1.
    itemOf(id) {
      for (const [a, b, it] of byFace) if (id >= a && id < b) return it.i;
      return -1;
    },
    // Online: the server's word on item i: its health now, from a shot (from, at) or a blast (at = blast: 1).
    net(i, hp, from, at, blast = false) {
      const it = items[i];
      if (!it || it.broken) return;
      const amount = Math.max(0, it.hp - hp);
      if (blast) blastHit(it, amount, from); else damage(it, amount, from, at);
      if (!it.broken) { if (hp <= 0) breakIt(it, from); else it.hp = hp; }
    },
    // Online, joining a match under way: item i as it is (hp; 0 broken), at once, without the show.
    settle(i, hp) {
      const it = items[i];
      if (!it || it.broken || hp >= it.hp) return;
      if (hp > 0) {
        it.hp = hp;
        if (it.kind === 'tree') { it.lean = F.lean * Math.max(0, (1 - hp / it.max - 0.5) / 0.5); it.moved = it.lean > 0; }
        return;
      }
      it.broken = true; it.hp = 0;
      for (const [a, b] of it.faces ?? []) solids.hide(a, b);
      if (kinds?.[it.kind]) { kinds[it.kind].settle(it); for (const o of items) if (o.onItem === it && !o.broken) this.settle(o.i, 0); return; }
      hide(it);
      if (it.kind === 'tree') makeStump(it);
    },
    update(dt, camera) {
      // Shaken and leaning trees (their copy moved about its foot).
      for (const it of items) {
        if (it.kind !== 'tree' || it.broken || (it.shake <= 0 && !it.lean && !it.moved)) continue;
        it.shake = Math.max(0, it.shake - dt * 2.4);
        it.t = (it.t ?? 0) + dt;
        const a = it.lean + it.shake * 0.012 * Math.sin(it.t * 26) * (it.young ? 2 : 1);
        if (Math.abs(a) < 1e-4 && !it.lean) { place(it, null); it.moved = false; continue; }
        place(it, tilted(it, a, it.leanDir, _arr)); it.moved = true;
      }
      // Trees going over.
      for (let i = falling.length - 1; i >= 0; i--) {
        const f = falling[i], it = f.it;
        f.t += dt;
        if (f.phase === 'creak') { // (cracking at the foot, shuddering)
          f.a += Math.sin(f.t * 40) * 0.002;
          if (f.t > (it.young ? 0.2 : F.creak)) { f.phase = 'fall'; f.t = 0; }
        } else if (f.phase === 'fall') {
          const L = Math.max(2, it.h * 0.55);
          f.w += (1.5 * G / L) * Math.sin(Math.max(0.03, f.a)) * dt;
          f.a += f.w * dt;
          if (f.a >= 1.47) { // (down: a bounce, then still)
            f.a = 1.47;
            if (!f.bounced && f.w > 0.6) { f.w *= -0.22; f.bounced = true; } else f.w = 0;
            if (f.landT == null) {
              f.landT = 0;
              const top = _v.copy(it.pos).addScaledVector(f.dir, it.h * 0.55);
              dust(_w.copy(it.pos).addScaledVector(f.dir, it.h * 0.3), it.young ? 4 : 10, it.h * 0.35, it.young ? 0.8 : 1.4);
              burstLeaves(top.setY(it.pos.y + 1.5), it.young ? 25 : 70, it.h * 0.22, it.leafColor);
              sound('treeFall', top, it.young ? 0.5 : 1);
              if (camera && !it.young) { const d = camera.position.distanceTo(top); if (d < 40) effects.shake = Math.max(effects.shake, 0.5 * (1 - d / 40)); }
            }
          }
          if (f.landT != null) { f.landT += dt; if (f.landT > F.apart) { f.phase = 'apart'; f.t = 0; comeApart(f); } }
        } else if (f.phase === 'apart') { // (the crown collapsing into leaves, sinking)
          const k = Math.min(1, f.t / 0.9);
          f.pivot.scale.setScalar(Math.max(0.001, 1 - k * k));
          f.pivot.position.y = it.pos.y - k * 1.5;
          if (k >= 1) { root.remove(f.pivot); falling.splice(i, 1); continue; } // (not disposed: its geometry shares the standing trees' buffers)
        }
        f.pivot.quaternion.setFromAxisAngle(f.axis, f.a);
      }
      // Logs rolling and lying, then sinking.
      for (let i = logs.length - 1; i >= 0; i--) {
        const l = logs[i];
        l.t += dt;
        const p = l.m.position, g = ground(p.x, p.z, p.y + 1) + l.r;
        if (p.y > g + 1e-3 || l.vel.y > 0) { l.vel.y -= G * dt; }
        p.addScaledVector(l.vel, dt);
        if (p.y < g && l.t < l.life) { p.y = g; l.vel.y = Math.abs(l.vel.y) > 1.5 ? -l.vel.y * 0.25 : 0; l.vel.x *= Math.exp(-2.2 * dt); l.vel.z *= Math.exp(-2.2 * dt); }
        // (rolling: turning about its own length as it moves across it)
        const across = l.vel.x * l.roll.x + l.vel.z * l.roll.z;
        l.m.rotateOnWorldAxis(l.axis, -across / Math.max(0.2, l.r) * dt);
        if (l.t > l.life) { p.y -= (l.r * 2.4 + 0.1) * dt / F.sink; l.vel.set(0, 0, 0); }
        if (l.t > l.life + F.sink) { root.remove(l.m); l.m.geometry.dispose(); logs.splice(i, 1); }
      }
      chips.update(dt, ground); stones.update(dt, ground); leaves.update(dt, ground);
      kinds?.update(dt, camera);
    },
    // Everything as new (a new match).
    reset() {
      for (const f of falling) root.remove(f.pivot);
      for (const l of logs) { root.remove(l.m); l.m.geometry.dispose(); }
      for (const s of stumps) { root.remove(s); s.geometry.dispose(); }
      falling.length = logs.length = stumps.length = 0;
      chips.clear(); stones.clear(); leaves.clear();
      kinds?.reset();
      solids.unhide();
      const c = C();
      if (c) c.restoreCopies();
      for (const it of items) {
        it.hp = it.max; it.broken = false; it.shake = 0; it.lean = 0; it.moved = false;
        if (it.mesh) it.mesh.visible = true;
        if (it.meshes) place(it, null); // (a copy the culler draws: as placed again; one it doesn't, the TV unit's boards: its matrix back)
      }
    },
  };

  // Down and still: the crown goes to leaves, the trunk to logs that roll apart.
  function comeApart(f) {
    const it = f.it, dir = f.dir;
    const base = it.pos.clone().setY(it.pos.y + it.r * 0.9);
    if (!it.young) {
      const n = 3, len = it.h * 0.62, side = new THREE.Vector3().crossVectors(UP, dir).normalize();
      for (let k = 0; k < n; k++) {
        const a = base.clone().addScaledVector(dir, 0.9 + (len / n) * k + 0.1), b = base.clone().addScaledVector(dir, 0.9 + (len / n) * (k + 1) - 0.1);
        const r = it.r * (1 - k * 0.22) * 0.9;
        a.y = b.y = it.pos.y + r;
        makeLog(a, b, r, side.clone().multiplyScalar(rand(-1.8, 1.8)).setY(rand(0.6, 1.6)).addScaledVector(dir, rand(-0.3, 0.6)));
        burstChips(b, null, 6, 3, 0.3);
      }
    }
    const crown = it.pos.clone().addScaledVector(dir, it.h * (it.young ? 0.5 : 0.7)).setY(it.pos.y + 1.2);
    burstLeaves(crown, it.young ? 40 : 120, it.h * 0.2, it.leafColor);
    burstChips(crown, null, it.young ? 6 : 16, 3.5, 0.3);
    dust(crown, it.young ? 3 : 6, it.h * 0.2, 1.1);
    sound('treeCrack', crown, 0.5);
  }
}
