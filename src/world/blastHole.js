// Where a grenade breaks the furniture: worked out the same way by the game (fx/blastMarks.js: what you see)
// and by the multiplayer server (server/src/room.js: where you can go), from nothing but where it went off and
// the map's collision (world/solids.js), so everyone gets the same hole.
//   findHole(solids, at) -> { p, n, t, c, r, kind, seed, bump } or null; then solids.carve(c, r, BLAST.grain, bump)
// The nearest face of furniture (solids.furn, solid: not the TV's glass) within BLAST.reach2 of the blast, looked
// for along BLAST.rays directions: p where it was met, n its normal (towards the blast), t how far.
//  - Within BLAST.reach, a hole ('hole'): a sphere (centre c, radius r) set BLAST.back * r in behind that face.
//    Everything of the furniture inside it is blown away and a hollow is left (Solids.carve), opening on the
//    face about 1.7 r across and deep enough to walk into (BLAST.hole: r right next to the blast, and at
//    reach). Through a piece thinner than that (a board: how thick it is there is looked for), a smaller
//    hole right through it, the middle half way in: you see out the other side.
//  - Further, out to BLAST.reach2, a dent ('dent'): a small sphere (BLAST.dent) with its middle out in front
//    of the face, scooping a shallow hollow out of it.
// The hollow isn't a clean ball: bump(u, v, w) (u v w: a way out from the middle) is how much further than r
// its wall is that way (1 to 1 + BLAST.bump), lumpy, the same for everyone (seed: from where it went off),
// and its floor (the lower part) left smooth to walk on.
import * as THREE from 'three';

export const BLAST = {
  reach: 2.6, // m: furniture this near the blast is broken into
  reach2: 4, // m: further, out to this, it's dented
  hole: [1.9, 1.5], // m: the hollow's radius right next to it, and at `reach` (1.5: still room to stand up in)
  back: 0.5, // its middle this many radii in behind the face
  dent: [0.9, 0.45], // m: a dent's radius; its middle this many radii out in front of the face (0.5 m deep)
  thin: [1.2, 1.3], // a hole through a board: radius at least this (m: still big enough to get through), and this many times its thickness
  bump: 0.14, // the wall up to this much (times r) further out, in lumps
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

// The lumps: a sum of a few waves over the way out (u, v, w: unit), from 0 to 1, then BLAST.bump of it; none
// on the floor (w, the way up, below -0.35), easing in above it.
export function holeBump(seed) {
  const s = seed, k = BLAST.bump;
  const f = (u, v, w) => {
    const up = w < -0.35 ? 0 : w < 0 ? (w + 0.35) / 0.35 : 1;
    if (!up) return 1;
    const l = Math.hypot(u, v, w) || 1;
    u /= l; v /= l; w /= l;
    const n = 0.5 + 0.25 * Math.sin(u * 4.7 + s) * Math.cos(v * 3.9 - s * 1.3) + 0.15 * Math.sin(w * 7.3 + u * 2.1 + s * 2.7) + 0.1 * Math.cos(v * 11.1 - w * 5.3 + s * 0.7);
    return 1 + k * up * Math.min(1, Math.max(0, n));
  };
  f.max = 1 + k;
  return f;
}

const _at = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
// How thick the furniture is at p, going in (-n): to the face it comes out of (its outward normal along the way
// in; faces of other boxes it goes into on the way are passed: they overlap).
function thickness(solids, p, n) {
  _d.copy(n).negate();
  _o.copy(p).addScaledVector(_d, 0.02);
  let went = 0.02;
  for (let i = 0; i < 6; i++) {
    const t = solids.ray(_o, _d, 8, 'solid');
    if (t === Infinity) return Infinity;
    went += t;
    if (solids.furn[solids.lastId] && solids.lastNormal.dot(_d) > 0) return went;
    _o.addScaledVector(_d, t + 0.02); went += 0.02;
  }
  return Infinity;
}

export function findHole(solids, at) {
  _at.set(at.x ?? at[0], at.y ?? at[1], at.z ?? at[2]);
  let best = null;
  for (const dir of DIRS) {
    const t = solids.ray(_at, dir, BLAST.reach2, 'solid');
    if (t === Infinity || !solids.furn[solids.lastId] || solids.see[solids.lastId] !== 0) continue;
    if (!best || t < best.t) best = { t, dir, n: solids.lastNormal.clone() };
  }
  if (!best) return null;
  const p = _at.clone().addScaledVector(best.dir, best.t), n = best.n;
  if (n.dot(best.dir) > 0) n.negate();
  const seed = ((Math.round(_at.x * 100) * 0.0129898 + Math.round(_at.y * 100) * 0.0478233 + Math.round(_at.z * 100) * 0.0731) % 6.283) || 1;
  const bump = holeBump(seed);
  if (best.t > BLAST.reach) {
    const r = BLAST.dent[0];
    return { p, n, t: best.t, r, c: p.clone().addScaledVector(n, BLAST.dent[1] * r), kind: 'dent', seed, bump };
  }
  let r = BLAST.hole[0] + (BLAST.hole[1] - BLAST.hole[0]) * (best.t / BLAST.reach), back = BLAST.back * r;
  const T = thickness(solids, p, n), through = T < r; // (a board: right through it)
  if (through) { r = Math.min(r, Math.max(BLAST.thin[0], T * BLAST.thin[1])); back = T / 2; }
  return { p, n, t: best.t, r, c: p.clone().addScaledVector(n, -back), kind: through ? 'through' : 'hole', seed, bump };
}
