// Where a grenade breaks the furniture: worked out the same way by the game (fx/blastMarks.js: what you see)
// and by the multiplayer server (server/src/room.js: where you can go), from nothing but where it went off and
// the map's collision (world/solids.js), so everyone gets the same hole.
//   findHole(solids, at) -> { p, n, t, c, r } or null
// The nearest face of furniture (solids.furn, solid: not the TV's glass) within BLAST.reach of the blast, looked
// for along BLAST.rays directions: p where it was met, n its normal (towards the blast), t how far. The hole is
// a sphere (centre c, radius r) set BLAST.back * r in behind that face: everything of the furniture inside it
// is blown away and a hollow is left (Solids.carve), opening on the face about 1.7 r across, and deep enough
// to walk into (BLAST.hole: r right next to the blast, and at reach).
import * as THREE from 'three';

export const BLAST = {
  reach: 2.6, // m: furniture this near the blast is broken into
  hole: [1.9, 1.5], // m: the hollow's radius right next to it, and at `reach` (1.5: still room to stand up in)
  back: 0.5, // its middle this many radii in behind the face
  grain: 0.35, // m: the faces round the hole are cut into pieces this small (its edge)
  tv: 3.2, // m: the TV's screen this near shatters
  rays: 64,
};

// The directions looked along from the blast (a Fibonacci sphere).
const DIRS = [];
for (let i = 0; i < BLAST.rays; i++) {
  const y = 1 - (2 * (i + 0.5)) / BLAST.rays, r = Math.sqrt(1 - y * y), a = i * 2.399963;
  DIRS.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
}
export { DIRS as BLAST_DIRS };

const _at = new THREE.Vector3();
export function findHole(solids, at) {
  _at.set(at.x ?? at[0], at.y ?? at[1], at.z ?? at[2]);
  let best = null;
  for (const dir of DIRS) {
    const t = solids.ray(_at, dir, BLAST.reach, 'solid');
    if (t === Infinity || !solids.furn[solids.lastId] || solids.see[solids.lastId] !== 0) continue;
    if (!best || t < best.t) best = { t, dir, n: solids.lastNormal.clone() };
  }
  if (!best) return null;
  const p = _at.clone().addScaledVector(best.dir, best.t), n = best.n;
  if (n.dot(best.dir) > 0) n.negate();
  const r = BLAST.hole[0] + (BLAST.hole[1] - BLAST.hole[0]) * (best.t / BLAST.reach);
  return { p, n, t: best.t, r, c: p.clone().addScaledVector(n, -BLAST.back * r) };
}
