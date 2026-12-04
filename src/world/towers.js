// Towers in the forest, where the map marks them (layout.js TOWERS; models packed by tools/pack-towers.mjs):
//  - a red and white radio mast, 30 m, in the middle of the forest;
//  - two wooden watch towers with stairs up to a lookout cabin (platform about 8.7 m up), the stairs to the road;
//  - four old water towers, a rusty tank on legs, 15 m, the ladder to the road.
// Each stands on the lowest point of the ground under it (so no foot is left in the air), clear of the forest's
// trunks (moved up to a few metres if one is in the way), and is solid: you walk round its legs and up the
// watch towers' stairs, shots and grenades stop at it. The small trees growing where it stands are taken away.
import * as THREE from 'three';
import { TOWERS, ROAD } from './layout.js';

// Half the width of each tower's foot (metres), for finding clear ground and taking trees away.
const FOOT = { radio: 1.9, watch: 3.7, water: 2.9 };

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

// models: { radio, watch, water } scenes. groundAt(x, z): the ground's height. felling: the forest's trees (or null).
// Returns the towers placed: [{ kind, x, y, z, yaw, object }].
export function placeTowers(models, scene, solids, groundAt, felling) {
  const probe = new THREE.Vector3();
  const free = (x, z) => { // nothing solid there (a trunk) at chest height
    probe.set(x, groundAt(x, z), z);
    solids.push(probe);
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
  const placed = [];
  for (const t of TOWERS) {
    const src = models[t.kind];
    if (!src) continue;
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
    // On the lowest ground under its foot.
    let y = Infinity;
    for (let a = 0; a < 8; a++) y = Math.min(y, groundAt(x + Math.cos(a * Math.PI / 4) * r, z + Math.sin(a * Math.PI / 4) * r));
    y = Math.min(y, groundAt(x, z)) - 0.05;
    const o = src.clone();
    o.name = `${t.kind} tower`;
    o.position.set(x, y, z);
    o.rotation.y = yaw;
    o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    scene.add(o);
    o.updateMatrixWorld(true);
    felling?.clear(x, z, r + 0.6);
    placed.push({ kind: t.kind, x, y, z, yaw, object: o });
  }
  for (const p of placed) solids.add(p.object); // (after the search, so the towers don't push each other about)
  return placed;
}
