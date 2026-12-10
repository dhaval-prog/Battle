// Dessert: covered passages (sabats) over a few of the alleys (masterplan.js ALLEYS; docs/dessert/CHANGES-3.md).
// As in the old desert towns, a room-deep slab is carried across the alley from one house to the other on timber
// beams: shade below, and a roof bridge between the two houses above (solid: walked on and under, it stops shots
// from the rooftops). Only over alleys between two houses tall enough to leave headroom under it.
// The values are design choices (estimated), not taken from the drawings.
import * as THREE from 'three';
import * as P from './masterplan.js';

export const SABAT = {
  most: 3, // how many alleys get one (the longest that qualify)
  gap: [1.3, 3.0], // m: alleys this wide
  head: 2.6, // m: at least this much headroom under it
  length: 2.2, // m along the alley
  slab: 0.32, // m thick
  bear: 0.2, // m into each wall
  beams: 3, beam: [0.14, 0.16], // timber beams under it (w x h, m)
  below: 0.35, // m: its top this far under the lower house's roof (so the parapet of that roof reads above it)
};

// Is a plan point inside one of these buildings?
function inside(ids, [x, y]) {
  return ids.some((id) => {
    const b = P.BUILDINGS.find((q) => q.id === id), [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180, dx = x - cx, dy = y - cy;
    return Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < b.w / 2 && Math.abs(-dx * Math.sin(a) + dy * Math.cos(a)) < b.d / 2;
  });
}

// The alleys that get a sabat, with where and how high: [{ alley, mid: [x, y], dir: [x, y] (along), across, top }].
export function sabatPlan(heightAt) {
  const byId = Object.fromEntries(P.BUILDINGS.map((b) => [b.id, b]));
  return P.ALLEYS.filter((a) => a.gap >= SABAT.gap[0] && a.gap <= SABAT.gap[1])
    .map((a) => {
      const [p, q] = a.m[0], len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], dir = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
      // across: from the middle out each way to the wall (the two houses need not be square to each other)
      const ax = [dir[1], -dir[0]], wall = (k) => { for (let t = 0; t < 4; t += 0.02) if (inside(a.between, [mid[0] + ax[0] * k * t, mid[1] + ax[1] * k * t])) return t; return a.gap / 2; };
      const d0 = wall(-1), d1 = wall(1), off = (d1 - d0) / 2;
      mid[0] += ax[0] * off; mid[1] += ax[1] * off;
      const across = d0 + d1 + 2 * SABAT.bear;
      const ground = heightAt(mid[0], mid[1]);
      const top = ground + Math.min(...a.between.map((id) => byId[id].h)) - SABAT.below;
      return { alley: a, len, mid, dir, across, ground, top };
    })
    .filter((s) => s.top - SABAT.slab - SABAT.beam[1] - s.ground >= SABAT.head && s.len >= SABAT.length + 0.4)
    .sort((a, b) => b.len - a.len)
    .slice(0, SABAT.most);
}

// Adds them to `parent` (the BUILDINGS group): one group per sabat, SABAT_<alley id>, slab (plaster) and beams (wood).
export function buildSabats(parent, heightAt, { plaster, wood }) {
  const group = new THREE.Group();
  group.name = 'SABATS';
  parent.add(group);
  const plan = sabatPlan(heightAt);
  for (const s of plan) {
    const g = new THREE.Group();
    g.name = `SABAT_${s.alley.id}`;
    g.userData = { sabat: true, alley: s.alley.id, between: s.alley.between };
    // (plan x east, y north -> three.js x, h, -y; the slab's long side across the alley)
    g.position.set(s.mid[0], 0, -s.mid[1]);
    g.rotation.y = Math.atan2(s.dir[0], -s.dir[1]); // (its local z along the alley)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(s.across, SABAT.slab, SABAT.length), plaster);
    slab.position.y = s.top - SABAT.slab / 2;
    slab.name = `SABAT_${s.alley.id}_SLAB_plaster`;
    g.add(slab);
    for (let i = 0; i < SABAT.beams; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(s.across, SABAT.beam[1], SABAT.beam[0]), wood);
      b.position.set(0, s.top - SABAT.slab - SABAT.beam[1] / 2, (i / (SABAT.beams - 1) - 0.5) * (SABAT.length - 0.3));
      b.name = `SABAT_${s.alley.id}_BEAM${i}_wood`;
      g.add(b);
    }
    g.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; dress(m.geometry, m.material === plaster); } });
    group.add(g);
  }
  return { group, plan };
}
// What the buildings' materials read besides position and normal (buildings.js): a colour per point (white:
// the material's own), UVs in metres (the texture the same size as on the walls) and, for plaster, how far each
// point is above the floor and below the wall's top (scanWall: well clear of both, no fallen-plaster band).
// Without them WebGL reads 0, and the slab and beams came out black.
function dress(g, plaster) {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, uv = new Float32Array(n * 2), col = new Float32Array(n * 3).fill(0.96);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i));
    if (ay > 0.6) { uv[i * 2] = x / 2.5; uv[i * 2 + 1] = z / 2.5; } else if (ax > 0.6) { uv[i * 2] = z / 2.5; uv[i * 2 + 1] = y / 2.5; } else { uv[i * 2] = x / 2.5; uv[i * 2 + 1] = y / 2.5; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (plaster) g.setAttribute('scanWall', new THREE.BufferAttribute(new Float32Array(n * 2).fill(2.5), 2));
}
