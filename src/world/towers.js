// Towers in the forest, where the map marks them (layout.js TOWERS; models packed by tools/pack-towers.mjs):
//  - a red and white radio mast, 30 m, in the middle of the forest;
//  - two wooden watchtowers (Anime_Assets, tools/pack-anime.mjs), 12 m: one steep flight of stairs up the side
//    to a lookout cabin 7.5 m up, the way onto the stairs facing the road. The stairs are as steep as a
//    ladder (55 degrees), so they are climbed like one: walk into them at the foot, off onto the deck at the top;
//  - four old water towers, a rusty tank on legs, 15 m: a ladder up a leg and on up the tank (the top part
//    added, world/ladder.js) to its roof, facing the road.
// Each stands on level ground: the ground under it and a little round it is levelled (it eases back into the
// hillside over a few metres), and the bushes, grass, stones and young trees there are cleared, so the way
// in is open. It stands clear of the forest's big trunks (moved a few metres off its mark if one is in the
// way), and is solid: you walk round its legs and up the watch towers' stairs, shots and grenades stop at it.
// In order, once the forest is in place: findTowerSpots, levelGround, clearPlants (and Felling.clear, and the
// forest floor scattered round them: nearTowers), then placeTowers once the models are loaded.
import * as THREE from 'three';
import { TOWERS, ROAD } from './layout.js';
import { makeLadder, ladderEntry } from './ladder.js';

// Half the width of each tower's foot (metres; the watch towers' stairs reach out to their corners).
const FOOT = { radio: 1.9, watch: 4.6, water: 2.9 };
export const PAD = 1.2; // level ground this far past the foot
const BLEND = 4;   // then easing back into the hillside over this far
const PLANTS = 3.2; // leaves lower than this above the ground on the pad are taken away (bushes, grass, ferns)

// The way from (x, z) to the nearest point of the road's middle line (world, unit).
function toRoad(x, z) {
  let best = null, bd = Infinity;
  for (let i = 1; i < ROAD.length; i++) {
    const [ax, az] = ROAD[i - 1], [bx, bz] = ROAD[i], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
    if (d < bd) { bd = d; best = [px - x, pz - z]; }
  }
  return new THREE.Vector2(best[0], best[1]).normalize();
}

// Where each tower goes: [{ kind, x, z, yaw, r, h }] (h: the height the ground is levelled to).
// groundAt(x, z): the ground's height; solids: the forest's trunks are found with it.
export function findTowerSpots(solids, groundAt) {
  const probe = new THREE.Vector3();
  const free = (x, z) => { // no trunk there at chest height
    probe.set(x, groundAt(x, z), z);
    solids.pushWalls(probe);
    return Math.hypot(probe.x - x, probe.z - z) < 1e-3;
  };
  // How much of its foot a trunk is in: checked every 0.4 m (closer than a thin trunk and the body's width), out to r.
  const blocked = (x, z, r) => {
    let n = 0;
    for (let dx = -r; dx <= r + 1e-6; dx += 0.4) for (let dz = -r; dz <= r + 1e-6; dz += 0.4) {
      if (dx * dx + dz * dz <= r * r && !free(x + dx, z + dz)) n++;
    }
    return n;
  };
  const spots = [];
  for (const t of TOWERS) {
    const r = FOOT[t.kind];
    // Clear of the trunks: the marked spot, or the nearest clear one within 6 m (else the least blocked).
    let x = t.x, z = t.z, least = Infinity;
    search: for (const d of [0, 1, 2, 3, 4, 5, 6]) for (let a = 0; a < (d ? 12 : 1); a++) {
      const cx = t.x + Math.cos(a * Math.PI / 6) * d, cz = t.z + Math.sin(a * Math.PI / 6) * d, n = blocked(cx, cz, r);
      if (n < least) { least = n; x = cx; z = cz; }
      if (!n) break search;
    }
    // Facing: the way onto the stairs (watch tower: the model's +x side) and the ladder (water tower: its +z side) towards the road.
    const w = toRoad(x, z);
    const yaw = Math.atan2(w.x, w.y) + (t.kind === 'watch' ? -Math.PI / 2 : 0);
    // Levelled to the ground's average height under the pad (as much dug away as filled in).
    let sum = 0, n = 0;
    const R = r + PAD;
    for (let dx = -R; dx <= R; dx += 0.5) for (let dz = -R; dz <= R; dz += 0.5) {
      if (dx * dx + dz * dz <= R * R) { sum += groundAt(x + dx, z + dz); n++; }
    }
    // The pads levelled and cleared: the foot, and the way in (in front of the stairs or the ladder, out to
    // about 10 m), so no hump or bush stands between the path and the way up.
    const c = Math.cos(yaw), sn = Math.sin(yaw), L = (lx, lz, pr) => ({ x: x + lx * c + lz * sn, z: z - lx * sn + lz * c, r: pr });
    const pads = [{ x, z, r: r + PAD }, ...(WAY_IN[t.kind] ?? []).map(([lx, lz, pr]) => L(lx, lz, pr))];
    spots.push({ kind: t.kind, x, z, yaw, r, h: sum / n, pads, moved: Math.hypot(x - t.x, z - t.z), blocked: least });
  }
  return spots;
}

// The way in to each kind, in the model's own space: circles [x, z, radius] levelled and cleared along with
// the foot (the watchtowers' stairs start at their +x end, x 4.5, z 0; the water towers' ladder is on +z).
const WAY_IN = {
  watch: [[6.4, 0, 2.2], [9, 0, 2.2], [11.4, 0, 2]],
  water: [[0.2, 4.6, 2], [0.2, 7, 2]],
};

// How much the ground at (x, z) is pulled to a spot's level: 1 on its pads, easing to 0 over BLEND.
function pull(s, x, z) {
  let k = 0;
  for (const p of s.pads) {
    const d = Math.hypot(x - p.x, z - p.z) - p.r;
    if (d <= 0) return 1;
    if (d >= BLEND) continue;
    const u = 1 - d / BLEND;
    k = Math.max(k, u * u * (3 - 2 * u));
  }
  return k;
}
const onPad = (s, x, z, more = 0) => s.pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + more);

// Levels the ground (the forest's ground mesh) under and round each spot, and gives its new shape to solids.
export function levelGround(ground, solids, spots) {
  ground.updateMatrixWorld(true);
  const g = ground.geometry, P = g.attributes.position, M = ground.matrixWorld, inv = M.clone().invert();
  const v = new THREE.Vector3();
  let n = 0;
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(M);
    let y = v.y, moved = false;
    for (const s of spots) {
      const k = pull(s, v.x, v.z);
      if (k > 0) { y += (s.h - y) * k; moved = true; }
    }
    if (!moved) continue;
    v.y = y;
    v.applyMatrix4(inv);
    P.setY(i, v.y); // (the ground is only scaled and moved, never tilted: x and z stay as they were)
    n++;
  }
  if (!n) return 0;
  P.needsUpdate = true;
  // (Its normals are stored compressed, in bytes, which computeVertexNormals can't add up in: floats instead.)
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(P.count * 3), 3));
  g.computeVertexNormals();
  g.computeBoundingBox();
  g.computeBoundingSphere();
  solids.remove(ground);
  solids.add(ground);
  return n;
}

// Takes away the low leaves (bushes, grass and fern tufts, low branches) on each pad: leaves is the forest's
// leaf mesh. (Its triangles there are folded to nothing.)
export function clearPlants(leaves, spots) {
  leaves.updateMatrixWorld(true);
  const g = leaves.geometry, P = g.attributes.position, I = g.index, M = leaves.matrixWorld;
  if (!I) return 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let gone = 0;
  for (let i = 0; i < I.count; i += 3) {
    const ia = I.getX(i);
    a.fromBufferAttribute(P, ia).applyMatrix4(M); b.fromBufferAttribute(P, I.getX(i + 1)).applyMatrix4(M); c.fromBufferAttribute(P, I.getX(i + 2)).applyMatrix4(M);
    const x = (a.x + b.x + c.x) / 3, y = (a.y + b.y + c.y) / 3, z = (a.z + b.z + c.z) / 3;
    if (!spots.some((s) => y < s.h + PLANTS && onPad(s, x, z, 0.6))) continue;
    I.setX(i + 1, ia); I.setX(i + 2, ia);
    gone++;
  }
  if (gone) I.needsUpdate = true;
  return gone;
}

// (x, z) on one of the pads: the forest floor leaves it bare (no stones on the stairs).
export const nearTowers = (spots) => (x, z) => spots.some((s) => onPad(s, x, z, 0.5));

// The water towers' ladder (in the model's own space): the model's own goes up a leg, leaning in a little,
// to the deck under the tank (10.2 m); one is added on up the side of the tank to its roof (14.2 m at the
// rim), with rungs at the same spacing (0.58 m), and you climb over the rim onto the roof.
const WATER_LADDER = {
  front: [[0, 0.165, 2.85], [9.93, 0.165, 1.8]], dir: [0, 0, -1], y0: -0.16, rung: 0.58, top: 14.2,
  via: [[0.165, 14.95, 2.05], [0.165, 14.75, 1.5]], exit: [0.165, 14.5, 1.0],
};
const WATER_MORE = {
  x0: -0.195, x1: 0.525, front: 1.8, back: 1.73, wall: 1.36, y0: 10.0, y1: 15.0,
  rungs: Array.from({ length: 7 }, (_, k) => 1.0 + 0.58 * (17 + k)), brackets: [11.1, 12.6, 13.9],
  material: new THREE.MeshStandardMaterial({ color: 0x4d443d, roughness: 0.75, metalness: 0.4 }),
};

// The watchtowers' stairs, climbed like a ladder (in the model's own space; see world/ladder.js ladderEntry):
// their treads run from x 4.6 at the ground to x -0.2 at the deck (7.5 m), along z 0; the climber stands
// 0.38 m out from `front`, so `front` is the stairs' line moved that far in (feet on the treads all the way).
const WATCH_STAIRS = {
  front: [[0, 4.22, 0], [7.5, -0.58, 0]], dir: [-1, 0, 0], y0: 0, rung: 0.34, top: 7.5,
  via: [[-0.45, 7.8, 0]], exit: [-1.3, 7.55, 0],
};

// models: { radio, watch, water } scenes. Returns the towers placed: [{ kind, x, y, z, yaw, object }].
export function placeTowers(models, scene, solids, spots) {
  const placed = [];
  for (const s of spots) {
    const src = models[s.kind];
    if (!src) continue;
    const o = src.clone();
    o.name = `${s.kind} tower`;
    o.position.set(s.x, s.h - 0.02, s.z);
    o.rotation.y = s.yaw;
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(o);
    o.updateMatrixWorld(true);
    placed.push({ kind: s.kind, x: s.x, y: o.position.y, z: s.z, yaw: s.yaw, object: o });
  }
  for (const p of placed) solids.add(p.object);
  for (const p of placed) if (p.kind === 'watch') solids.ladders.push(ladderEntry(p.object, WATCH_STAIRS));
  // The water towers' ladders (added after, so the part added isn't solid: nothing to snag on the way up).
  for (const p of placed) {
    if (p.kind !== 'water') continue;
    p.object.add(makeLadder(WATER_MORE));
    const l = ladderEntry(p.object, WATER_LADDER);
    l.exit.y = solids.groundAt(l.exit.x, l.exit.z, l.top + 2); // on the roof
    solids.ladders.push(l);
  }
  return placed;
}
