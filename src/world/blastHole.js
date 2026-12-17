// Where a grenade breaks the furniture, and how: worked out the same way by the game (fx/blastMarks.js: what you
// see) and by the multiplayer server (server/src/room.js: where you can go), from nothing but where it went off
// and the map's collision (world/solids.js, with what each face is made of: solids.furn 1 a sofa's fabric and
// foam, 2 wood, 3 the TV's plastic), so everyone gets the same hole.
//   findHole(solids, at) -> { p, n, t, c, r, kind, mat, seed, bump } or null;
//   then solids.carve(c, r, BLAST.grain, bump, mat)
//
// How big, from how a blast works. Blast damage goes by the scaled distance Z = distance / charge^(1/3) (kg of
// TNT; a grenade's about 0.2): the pressure falls off steeply with it. The hole's radius is the material's
// own size for the charge (BLAST.k: foam gives way most, chipboard about half as much, the TV's plastic least)
// times 1 / (1 + (Z / z0)^2). The charge counts for more:
//  - on the floor (not on the furniture): the floor throws the blast back up (BLAST.floor);
//  - shut in (most ways round it something close: a corner, a shelf of the TV unit): it reflects (BLAST.shut);
// and the material near a hole already blown is weaker (BLAST.weak).
// What it makes, by that radius: from BLAST.hole up a hole you can walk into (never smaller than BLAST.walk);
// less, a dent (a scoop out of the face); below BLAST.least, nothing. A hole's middle is set in behind the face
// it met, far right next to the blast (narrow and deep), less further off (wide and shallower) (BLAST.deep).
// Through a piece thinner than the hole (a board), the hole goes right through, its middle half way in.
//
// Its shape (bump(u, v, w): the hollow's radius that way out from its middle, times r; u v w a way out, w up):
//  - stretched along the face the way the blast was going when it met it at a slant (up to BLAST.stretch), and
//    shallower;
//  - deeper straight on from the blast than to the sides;
//  - through a board, wider on its far side (the back breaks away more: BLAST.cone);
//  - breaking on into any gap or hollow inside the furniture close past it (between its parts; a cabinet's
//    inside), where there's nothing to stop it (BLAST.gap);
//  - lumpy (up to BLAST.bump more, the same lumps for everyone: seed, from where it went off);
//  - its bottom flat on the floor where it gets down to it, easy to walk into.
import * as THREE from 'three';

export const BLAST = {
  charge: 0.2, // kg of TNT a grenade's charge is like
  k: [0, 3.76, 1.9, 1.2], // m per kg^(1/3): each material's hole for a charge right against it (furn 1, 2, 3)
  z0: 4.86, // the scaled distance at which the hole is half that
  look: 5.2, // m: furniture further than this isn't reached
  hole: 1.0, // m: a hole (not a dent) from this radius up
  walk: 1.5, // m: a hole never smaller than this (room to walk in and stand up)
  most: 2.6, // m: nor bigger than this (a grenade's not a bomb: the furniture's huge)
  least: 0.4, // m: less than this, nothing
  deep: [0.7, 0, 2.6], // a hole's middle this many radii in behind the face right next to the blast, none this far (m)
  dent: 0.45, // a dent's middle this many radii out in front of the face
  floor: [0.4, 1.8], // a grenade this near the floor (m): the charge counts this many times over
  shut: [1.6, 0.5, 1.45], // within this far (m), more than this share of the ways round it blocked: this many times
  weak: [2, 1.3], // within this many radii of a hole already blown, the material gives way this much more
  thin: [1.2, 1.3], // a hole through a board: radius at least this (m: still big enough to get through), and this many times its thickness
  stretch: 1.6, // at a slant, stretched along the face up to this
  cone: 0.5, // through a board, this much wider on its far side
  gap: [1.35, 0.3], // a gap inside the furniture this near past the hole's wall (times its radius) is broken into, this far past it (m)
  bump: 0.14, // the wall up to this much (times r) further out, in lumps
  grid: [12, 24], // the shape worked out every this many ways up and round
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

// The lumps: a sum of a few waves over the way out (u, v, w: w up), from 1 to 1 + BLAST.bump; none on the floor
// (w below -0.35), easing in above it.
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

const _at = new THREE.Vector3(), _o = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
// How far along d from o to where the furniture ends (a face of it met from inside: its outward normal along
// d), passing faces of its other parts it goes into on the way (they overlap); Infinity if it isn't met
// within max, or something else (a wall, the floor) is first.
export function outOf(solids, o, d, max) {
  _o.copy(o);
  let went = 0;
  for (let i = 0; i < 6 && went < max; i++) {
    const t = solids.ray(_o, d, max - went, 'solid');
    if (t === Infinity) return Infinity;
    went += t;
    if (!solids.furn[solids.lastId]) return Infinity;
    if (solids.lastNormal.dot(d) > 0) return went;
    _o.addScaledVector(d, t + 0.02); went += 0.02;
  }
  return Infinity;
}

export function findHole(solids, at) {
  _at.set(at.x ?? at[0], at.y ?? at[1], at.z ?? at[2]);
  let best = null, shut = 0;
  for (const dir of DIRS) {
    const t = solids.ray(_at, dir, BLAST.look, 'solid');
    if (t < BLAST.shut[0]) shut++;
    if (t === Infinity || !solids.furn[solids.lastId] || solids.see[solids.lastId] !== 0) continue;
    if (!best || t < best.t) best = { t, dir, n: solids.lastNormal.clone(), mat: solids.furn[solids.lastId] };
  }
  if (!best) return null;
  const p = _at.clone().addScaledVector(best.dir, best.t), n = best.n, dir = best.dir.clone(), mat = best.mat;
  if (n.dot(dir) > 0) n.negate();
  // The floor under it (not the furniture's): how near, for the blast thrown back up, and for the hole's bottom.
  const down = solids.ray(_at, DOWN, 30, 'solid'), floorY = down < Infinity && !solids.furn[solids.lastId] ? _at.y - down : -Infinity;
  // How big (see above).
  let W = BLAST.charge;
  if (_at.y - floorY < BLAST.floor[0]) W *= BLAST.floor[1];
  if (shut / DIRS.length > BLAST.shut[1]) W *= BLAST.shut[2];
  const w3 = Math.cbrt(W), Z = best.t / w3;
  let K = BLAST.k[mat] ?? BLAST.k[1];
  if (solids.carved?.holes?.some((h) => h.c.distanceTo(p) < h.r * BLAST.weak[0])) K *= BLAST.weak[1];
  const rp = Math.min(BLAST.most, (K * w3) / (1 + (Z / BLAST.z0) ** 2));
  if (rp < BLAST.least) return null;
  const seed = ((Math.round(_at.x * 100) * 0.0129898 + Math.round(_at.y * 100) * 0.0478233 + Math.round(_at.z * 100) * 0.0731) % 6.283) || 1;
  const slant = Math.max(0.05, -dir.dot(n)); // (cos of the angle it met the face at)
  let kind, r, c;
  if (rp < BLAST.hole) { kind = 'dent'; r = rp; c = p.clone().addScaledVector(n, BLAST.dent * r); }
  else {
    r = Math.max(rp, BLAST.walk);
    const T = outOf(solids, _v.copy(p).addScaledVector(n, -0.02), _d.copy(n).negate(), 8) + 0.02;
    if (T < r) { kind = 'through'; r = Math.min(r, Math.max(BLAST.thin[0], T * BLAST.thin[1])); c = p.clone().addScaledVector(n, -T / 2); }
    else {
      kind = 'hole';
      const k = Math.min(1, best.t / BLAST.deep[2]), back = (BLAST.deep[0] + (BLAST.deep[1] - BLAST.deep[0]) * k) * Math.max(0.6, slant);
      c = p.clone().addScaledVector(n, -back * r);
    }
  }
  const h = { p, n, t: best.t, c, r, rp, kind, mat, seed, dir, floorY };
  h.bump = holeShape(solids, h, slant, floorY);
  return h;
}

// The shape (see above), worked out every BLAST.grid ways up and round from its middle and read between them.
function holeShape(solids, h, slant, floorY) {
  const [NI, NJ] = BLAST.grid, lumps = holeBump(h.seed), { c, r, n, dir } = h;
  const along = dir.clone().addScaledVector(n, -dir.dot(n)); // (the way the blast was going, along the face)
  const s = along.length() > 0.05 ? Math.min(BLAST.stretch, 1 / slant) : 1;
  along.normalize();
  const other = n.clone().cross(along).normalize(), deep = h.kind === 'dent' ? slant : Math.max(0.75, slant);
  const table = new Float32Array((NI + 1) * NJ), d = new THREE.Vector3();
  let max = 1;
  for (let i = 0; i <= NI; i++) for (let j = 0; j < NJ; j++) {
    const th = (i / NI) * Math.PI, ph = (j / NJ) * Math.PI * 2;
    d.set(Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph));
    // Stretched along the face the way it was going, shallower (an ellipsoid).
    let R = 1;
    if (s > 1 || deep < 1) { const a = d.dot(along) / s, b = d.dot(n) / deep, e = d.dot(other); R = 1 / Math.sqrt(a * a + b * b + e * e); }
    R *= 0.88 + 0.24 * Math.max(0, d.dot(dir)); // (deeper straight on)
    if (h.kind === 'through') R *= 1 + BLAST.cone * Math.max(0, -d.dot(n)); // (wider on its far side)
    R *= lumps(d.x, d.z, d.y);
    if (h.kind !== 'dent') { // (on into a gap just past it)
      const out = outOf(solids, _v.copy(c).addScaledVector(d, r * R * 0.5), d, r * R * (BLAST.gap[0] - 0.5));
      if (out < Infinity) R = Math.max(R, (r * R * 0.5 + out + BLAST.gap[1]) / r);
    }
    table[i * NJ + j] = R;
    max = Math.max(max, R);
  }
  const f = (u, v, w) => {
    const l = Math.hypot(u, v, w) || 1, y = Math.max(-1, Math.min(1, w / l));
    const ti = (Math.acos(y) / Math.PI) * NI, pj = ((((Math.atan2(v, u) / (Math.PI * 2)) % 1) + 1) % 1) * NJ;
    const i0 = Math.min(NI - 1, Math.floor(ti)), fi = ti - i0, j0 = Math.floor(pj) % NJ, j1 = (j0 + 1) % NJ, fj = pj - Math.floor(pj);
    const at = (i, j) => table[i * NJ + j];
    let R = (at(i0, j0) * (1 - fj) + at(i0, j1) * fj) * (1 - fi) + (at(i0 + 1, j0) * (1 - fj) + at(i0 + 1, j1) * fj) * fi;
    if (y < -0.05 && floorY > -Infinity) R = Math.min(R, Math.max(0.05, (c.y - floorY) / -y / r)); // (flat on the floor)
    return R;
  };
  f.max = max;
  return f;
}
