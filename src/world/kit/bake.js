// Light baked into a kit building's inside, per vertex (no lightmap textures, no second UVs): its `kbake`
// attribute gets (ambient occlusion, light).
//  - occlusion: rays out over the vertex's hemisphere (BAKE.rays), up to BAKE.reach m, against the building's boxes
//    (walls, floor, ceiling, partitions, props): corners, the floor under tables and behind shelves go dark.
//  - light: the sky through each window and doorway (an area light over the opening, BAKE.samples points on it,
//    falling off with distance and with the angle at both ends, blocked by partitions and tall props), the
//    ceiling lamps (a soft falloff, blocked the same way), and a little ambient times the occlusion.
// The kit's materials use them: the colour times the occlusion, the paint's own glow times the light (kit/materials.js).
import * as THREE from 'three';

export const BAKE = {
  rays: 10, reach: 1.1, aoK: 0.85, // occlusion: rays, how far (m), how dark at most
  samples: 3, win: 2.6, // window light: points on each opening, strength
  lamp: 0.55, lampR: 2.2, // lamp light: strength, falloff distance (m)
  ambient: 0.36, max: 1.7,
};

// Ray from o along unit d against box b [x0, y0, z0, x1, y1, z1]: the distance in, or Infinity.
function hitBox(o, d, b, far) {
  let t0 = 0, t1 = far;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z, lo = b[a], hi = b[a + 3];
    if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) return Infinity; continue; }
    let ta = (lo - oa) / da, tb = (hi - oa) / da; if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return Infinity;
  }
  return t0;
}
const distBox = (p, b) => Math.hypot(Math.max(b[0] - p.x, 0, p.x - b[3]), Math.max(b[1] - p.y, 0, p.y - b[4]), Math.max(b[2] - p.z, 0, p.z - b[5]));

// Fixed directions over a hemisphere about +z (cosine-weighted, a spiral), turned to each normal.
const HEMI = (() => { const out = [], n = BAKE.rays; for (let i = 0; i < n; i++) { const r = Math.sqrt((i + 0.5) / n), a = i * 2.39996; out.push(new THREE.Vector3(r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r))); } return out; })();

// geos: the geometries to bake; occ: every box (for occlusion); block: the boxes that stop light (partitions,
// tall props); openings: [{ c: Vector3 (its middle, on the wall's inner face), n: inward unit, u, v: unit axes
// along it, w, h }]; lamps: [Vector3].
export function bakeInside(geos, { occ, block, openings, lamps }) {
  const cache = new Map(), { p, n, one } = lightAt({ occ, block, openings, lamps });
  for (const g of geos) {
    const P = g.attributes.position, N = g.attributes.normal, K = g.attributes.kbake;
    for (let i = 0; i < P.count; i++) {
      p.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i);
      const key = `${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)},${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)}`;
      let v = cache.get(key); if (!v) { v = one(); cache.set(key, v); }
      K.setXY(i, v[0], v[1]);
    }
    K.needsUpdate = true;
  }
  return cache.size;
}

// The light at a point p facing n (set p and n, then call one(): [occlusion, light, the lamps' part of it]).
export function lightAt({ occ, block, openings, lamps }) {
  const p = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), b2 = new THREE.Vector3(), d = new THREE.Vector3(), o = new THREE.Vector3(), s = new THREE.Vector3();
  const blocked = (from, dir, far) => { for (const bx of block) if (hitBox(from, dir, bx, far) < far) return true; return false; };
  const one = () => {
    // occlusion
    const near = occ.filter((bx) => distBox(p, bx) < BAKE.reach);
    t.set(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(); b2.crossVectors(n, t);
    o.copy(p).addScaledVector(n, 0.02);
    let shut = 0;
    for (const h of HEMI) {
      d.copy(t).multiplyScalar(h.x).addScaledVector(b2, h.y).addScaledVector(n, h.z);
      let best = Infinity; for (const bx of near) { const k = hitBox(o, d, bx, BAKE.reach); if (k < best) best = k; }
      if (best < BAKE.reach) shut += 1 - best / BAKE.reach;
    }
    const ao = 1 - BAKE.aoK * (shut / HEMI.length);
    // the sky through the openings
    let win = 0;
    for (const op of openings) {
      const A = op.w * op.h;
      for (let k = 0; k < BAKE.samples; k++) {
        const fv = BAKE.samples === 1 ? 0 : (k / (BAKE.samples - 1) - 0.5) * 0.6;
        s.copy(op.c).addScaledVector(op.v, fv * op.h);
        d.subVectors(s, o); const dist = d.length(); if (dist < 1e-3) continue; d.multiplyScalar(1 / dist);
        const ndl = n.dot(d), co = -op.n.dot(d); // (the vertex facing the opening; the opening facing the vertex)
        if (ndl <= 0 || co <= 0) continue;
        if (blocked(o, d, dist - 0.05)) continue;
        win += (A / BAKE.samples) * ndl * co / (Math.PI * dist * dist + A * 0.5);
      }
    }
    // the lamps
    let lamp = 0;
    for (const L of lamps) {
      d.subVectors(L, o); const dist = d.length(); d.multiplyScalar(1 / dist);
      const ndl = n.dot(d); if (ndl <= 0) continue;
      if (blocked(o, d, dist - 0.1)) continue;
      lamp += (0.35 + 0.65 * ndl) / (1 + (dist / BAKE.lampR) ** 2);
    }
    const lampPart = lamp * BAKE.lamp * (0.6 + 0.4 * ao);
    const light = Math.min(BAKE.max, BAKE.ambient * ao + win * BAKE.win + lampPart);
    return [ao, light, lampPart];
  };
  return { p, n, one };
}

// Light probes: a grid over each storey's floor (PROBE.step m apart, PROBE.y m up), each an ambient cube: the light
// coming from each of the six directions (+x, -x, +y, -y, +z, -z), from the same bake as the rooms (the sky through
// the windows and doors, the lamps, the occlusion), as a colour relative to standing outside (1 1 1): the soldiers
// and loot boxes inside take their ambient light from it (kit/probes.js), dimmer in the middle of a deep room, warmer
// under the lamps, darker on the side facing a wall.
//   -> { step, inX, inZ (the inside's half sizes), x0, z0, sx, sz, nx, nz, floors: [F], tops: [ceiling],
//        data: Float32Array(storeys * nz * nx * 18) }
export const PROBE = { step: 1.5, y: 1.1, ref: 1.25, min: 0.22, day: [0.94, 0.98, 1.04], lamp: [1.08, 0.94, 0.78] };
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export function bakeProbes({ L, levels, top, SLAB, occ, block, openings, lamps }) {
  const inX = L.hx - L.wall, inZ = L.hz - L.wall, step = PROBE.step;
  const nx = Math.max(2, Math.round((2 * inX - 0.6) / step) + 1), nz = Math.max(2, Math.round((2 * inZ - 0.6) / step) + 1);
  const x0 = -inX + 0.3, z0 = -inZ + 0.3, sx = (2 * inX - 0.6) / (nx - 1), sz = (2 * inZ - 0.6) / (nz - 1);
  const { p, n, one } = lightAt({ occ, block, openings, lamps: lamps.map((l) => new THREE.Vector3(...l)) });
  const data = new Float32Array(levels.length * nz * nx * 18), floors = [], tops = [];
  let k = 0;
  for (let si = 0; si < levels.length; si++) {
    const F = levels[si] + (si === 0 ? L.floor : 0), last = si + 1 === levels.length;
    floors.push(F); tops.push(last ? top - L.slab : levels[si + 1] - SLAB);
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      for (const dir of DIRS) {
        p.set(x0 + ix * sx, F + PROBE.y, z0 + iz * sz); n.set(...dir);
        const [, light, lampPart] = one(), b = Math.min(1, Math.max(PROBE.min, light / PROBE.ref)), w = light > 1e-4 ? Math.min(1, lampPart / light) : 0;
        for (let c = 0; c < 3; c++) data[k++] = b * (PROBE.day[c] + (PROBE.lamp[c] - PROBE.day[c]) * w);
      }
    }
  }
  return { step, inX, inZ, x0, z0, sx, sz, nx, nz, floors, tops, data };
}
