// Taking cover: finding a wall or a low wall to get behind, keeping the body against it while it moves along,
// and where its edges are. PlayerController (controller.js) keeps the state and plays it; this file only looks
// at the map's solids (world/solids.js, rays that stop at walls: mode 'wall') and does the sums, so it can be tested
// (tests/cover.test.mjs).
//
//  - findCover(solids, pos, dx, dz, reach): the cover the way (dx, dz) points, within reach m: where to stand
//    behind it (spot), its face's normal (n, flat, pointing out of it towards the player), how tall it is (top,
//    above the feet) and whether it hides a standing body (high) or only a crouched one (low).
//  - snapTo(solids, at, n): the wall behind the body again, from where it stands now (moving along it, round a
//    gentle bend): the new spot and normal, or null where it ends.
//  - coverSides(solids, at, n): how far the wall goes on to each side before it ends (an edge to peek round), capped.
//  - shields(spot, n, threat): whether a wall faced that way stands between the spot and a shooter at threat.
//  - seekCover(solids, pos, threat, reach): the nearest cover round the body that stands between it and the
//    shooter (looked for all round, SEEK.ways ways), not reached by running at the shooter; or null.
//
// Heights are above the floor under the feet. A face counts as a wall when it stands up (its normal's up part
// under maxNy); floors, glass and see-through grilles don't count (mode 'wall').
import * as THREE from 'three';

export const COVER = {
  reach: 6, // m: how far in front a wall can be to take cover at it (from a standstill; the suggestion shows this far)
  reachMove: 10, // ...when running at it (or looking at it from cover: dash)
  dash: 14, // m: from cover, another cover the camera points at this far away: run to it
  crosshair: 12, // m: the cover the crosshair is on, this near: suggested first, and where the Cover button goes
  crossNear: 3, // m: ...the cover nearest the + within this of it
  corner: 0.7, // m: in cover this near an edge, the Cover button swaps round the corner to the face beyond it (if there's one)
  cornerLook: 0.35, // ...when the camera looks at least this much that way along the wall
  sideLook: 0.25, // aiming in cover: the camera looking at least this much along the wall picks that side's edge to step out at
  lowSide: 0.6, // ...behind a low wall, this much along it (and an edge near that way): out round the edge, not up over it
  leaveAway: 0.5, // the stick pushed at least this much away from the wall (and less than `leaveAlong` along it) ...
  leaveAlong: 0.7,
  leaveFor: 0.1, // ... for this long (s): out of cover
  options: 4, // in cover: the most other covers marked (the one the camera points at is the one a press dashes to)
  probeLow: [0.5, 0.8], // the heights that must meet the wall (a crouched body's hips and chest)
  min: 0.85, // m: lower than this isn't cover (just a step or a kerb)
  high: 1.55, // m: this tall hides a standing body's chest and head enough to stand behind (high cover)
  topMax: 2.2, // looked for up to here
  gap: 0.29, // m: the body's middle from the wall (the body is 0.26 m round: world/solids.js RADIUS)
  ahead: 0.3, // m: the wall must go on this far past the body's middle to move on along it (an edge stops it)
  sideMax: 1.4, // coverSides: looked for this far each way
  maxNy: 0.35, // a face tilted more than this (its normal's up part) isn't a wall
  drop: 0.35, // m: the floor dropping more than this beside the wall: an edge too
  fan: [0, 0.35, -0.35, 0.7, -0.7], // rad: the ways tried round the asked one (finding it a little to the side)
  stepOut: 0.55, // m: aiming at high cover near its edge, the body steps this far past the edge
  edgeOut: 1.2, // m: ...an edge this near (either way) is stepped out past
  fireOut: true, // shooting from cover pops out as aiming does (not blind), the shots held till it's clear of it
  clearPop: 0.75, // ...out this share of the way: clear
  pace: 0.85, // moving along cover: this share of the walk's (or crouch's) pace
  turn: 0.35, // rad: back to a high wall, the body turned this much towards the way it last moved along it
  blindTop: 1.95, // m: shooting blind over the top of high cover only if it is lower than this
  close: 1.5, // m: cover this near is taken whichever way it means going
  near: 0.4, // m: running into cover and held off its spot by its face's bumps this near: there
  niche: 0.6, // m: a face this far past a low wall's top, just over it and facing the same way: a shelf in a wall (high cover), not a low wall
};

// Looking for cover from a shooter (seekCover): `ways` directions round the body; a wall shields from the shooter
// when the way to them is at least `shield` into the wall (its normal's dot with the way to them, negated); a wall
// that doesn't costs `open` m in the choice between candidates (findCover with a threat); the run there mustn't head
// at the shooter more than `toward` (cos of the angle between the way there and the way to them), unless it's
// within COVER.close m or `towardShare` of the way to them.
export const SEEK = { ways: 12, shield: 0.3, open: 3, toward: 0.5, towardShare: 0.25 };

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _at = new THREE.Vector3();

// A ray along the ground at height h from (x, z) the way (dx, dz) (flat, unit): { t, nx, nz } (normal flat, unit,
// facing back at the ray) or null (nothing within max, or what it met isn't a wall).
export function wallRay(solids, x, y, z, dx, dz, h, max) {
  _o.set(x, y + h, z); _d.set(dx, 0, dz);
  const t = solids.ray(_o, _d, max, 'wall');
  if (!(t < max)) return null;
  const n = solids.lastNormal;
  if (Math.abs(n.y) > COVER.maxNy) return null;
  let nx = n.x, nz = n.z;
  const l = Math.hypot(nx, nz) || 1;
  nx /= l; nz /= l;
  if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; } // (the face's front, whichever way it was wound)
  return { t, nx, nz };
}

// How tall the wall is at the point on its face (fx, fz) (floor at y), its normal (nx, nz): the highest height a ray
// from just in front of it still meets it, in steps of 0.1 m (up to topMax).
export function coverTop(solids, fx, y, fz, nx, nz) {
  const x = fx + nx * 0.35, z = fz + nz * 0.35;
  let top = 0;
  for (let h = COVER.probeLow[0]; h <= COVER.topMax + 1e-6; h += 0.1) {
    if (wallRay(solids, x, y, z, -nx, -nz, h, 0.6)) top = h; else if (h > COVER.probeLow[1]) break;
  }
  // Something just past its top, a little further in (a shelf or a hole in a wall, not a low wall with open air
  // over it): the wall goes on up behind, so it's as good as a high one (and nothing to stand up and shoot over).
  if (top >= COVER.min && top < COVER.high) {
    const back = wallRay(solids, x, y, z, -nx, -nz, top + 0.25, 0.35 + COVER.niche);
    if (back && back.nx * nx + back.nz * nz > 0.8) return COVER.topMax;
  }
  return top;
}

// The cover the way (dx, dz) points from pos (feet), within reach: { spot (where the feet go, Vector3), n
// ({ x, z }), top, high, dist } or null.
export function findCover(solids, pos, dx, dz, reach = COVER.reach, threat = null) {
  const l = Math.hypot(dx, dz);
  if (l < 1e-6) return null;
  dx /= l; dz /= l;
  let best = null;
  for (const a of COVER.fan) {
    const c = Math.cos(a), s = Math.sin(a), ux = dx * c + dz * s, uz = -dx * s + dz * c;
    const lo = wallRay(solids, pos.x, pos.y, pos.z, ux, uz, COVER.probeLow[0], reach);
    if (!lo) continue;
    const hi = wallRay(solids, pos.x, pos.y, pos.z, ux, uz, COVER.probeLow[1], reach);
    if (!hi || Math.abs(hi.t - lo.t) > 0.25) continue; // (both heights meet the same face: not a slope or a post)
    if (hi.nx * ux + hi.nz * uz > -0.4) continue; // (met glancing: not something to put your back to)
    const fx = pos.x + ux * hi.t, fz = pos.z + uz * hi.t;
    const top = coverTop(solids, fx, pos.y, fz, hi.nx, hi.nz);
    if (top < COVER.min) continue;
    if (isStairs(solids, fx, pos.y, fz, hi.nx, hi.nz, top)) continue; // (stairs, or the wall up the side of them: no cover)
    const spot = new THREE.Vector3(fx + hi.nx * COVER.gap, pos.y, fz + hi.nz * COVER.gap);
    const g = solids.ground(spot.x, spot.z, pos.y + 0.6);
    if (Math.abs(g - pos.y) > COVER.drop) continue; // (the floor there isn't the one under the feet)
    spot.y = g;
    // A little to the side costs a little (the one straight ahead wins a tie).
    // (shot at: a wall between it and the shooter is worth more than a nearer one that isn't)
    const n = { x: hi.nx, z: hi.nz }, safe = threat ? shields(spot, n, threat) : true;
    const score = hi.t + Math.abs(a) * 0.6 + (safe ? 0 : SEEK.open);
    if (!best || score < best.score) best = { spot, n, top, high: top >= COVER.high, dist: hi.t, score, safe };
  }
  return best;
}

// Stairs aren't cover (STAIRS): a face with a floor just behind it lower than a step up (a riser, or the side wall
// of a flight, the treads behind it), or one whose top slopes along it, rising one way and falling the other (the
// wall up the side of a flight of stairs).
export const STAIRS = { behind: 0.18, lo: 0.08, hi: 0.72, flush: 0.4, along: 0.6, slope: 0.3 };
export function isStairs(solids, fx, y, fz, nx, nz, top) {
  const S = STAIRS;
  // (a floor just behind the face, from above the probe heights down: a tread, between a kerb and a step)
  // (and the face's own top about level with it: the tread is its top, not a room's floor behind a tall wall)
  const g = solids.ground(fx - nx * S.behind, fz - nz * S.behind, y + COVER.probeLow[1]) - y;
  if (g > S.lo && g < S.hi && top - g < S.flush) return true;
  // (the top along it: higher one way and lower the other by more than `slope` m, a flight's side)
  const t = tangentOf({ x: nx, z: nz });
  const a = coverTop(solids, fx + t.x * S.along, y, fz + t.z * S.along, nx, nz), b = coverTop(solids, fx - t.x * S.along, y, fz - t.z * S.along, nx, nz);
  if (a > 0 && b > 0 && (a - top) * (top - b) > 0 && Math.abs(a - b) > S.slope * 2) return true;
  return false;
}

// The wall behind a body at `at` (feet) with the cover's normal n: { spot, n, top } (the feet against it again, the
// normal as the wall turns there), or null where there's no wall (an edge) or the floor drops away.
// (quick: only whether it's there and tall enough to be cover, not how tall: top is then just COVER.min.)
export function snapTo(solids, at, n, quick = false) {
  const ox = at.x + n.x * 0.1, oz = at.z + n.z * 0.1;
  const hit = wallRay(solids, ox, at.y, oz, -n.x, -n.z, COVER.probeLow[1], COVER.gap + 0.45);
  if (!hit) return null;
  if (hit.nx * n.x + hit.nz * n.z < 0.6) return null; // (turned a corner: that's an edge)
  const lo = wallRay(solids, ox, at.y, oz, -n.x, -n.z, COVER.probeLow[0], COVER.gap + 0.45);
  if (!lo) return null;
  const fx = ox - n.x * hit.t, fz = oz - n.z * hit.t;
  const g = solids.ground(fx + hit.nx * COVER.gap, fz + hit.nz * COVER.gap, at.y + 0.6);
  if (Math.abs(g - at.y) > COVER.drop) return null;
  if (quick) return wallRay(solids, fx + hit.nx * 0.35, g, fz + hit.nz * 0.35, -hit.nx, -hit.nz, COVER.min - 0.02, 0.6) ? { spot: null, n: { x: hit.nx, z: hit.nz }, top: COVER.min } : null;
  const top = coverTop(solids, fx, g, fz, hit.nx, hit.nz);
  if (top < COVER.min) return null;
  return { spot: new THREE.Vector3(fx + hit.nx * COVER.gap, g, fz + hit.nz * COVER.gap), n: { x: hit.nx, z: hit.nz }, top };
}

// Along the wall: the way to the cover's right as the body faces the wall (n points out of the wall, at the body).
export const tangentOf = (n) => ({ x: n.z, z: -n.x }); // (facing f = -n, right is (-f.z, f.x), as the camera's right in controller.js)

// How far the wall goes on each side of `at` before it ends, in steps of 0.1 m up to sideMax: { left, right }
// (as seen facing the wall). A side that goes on past sideMax reads sideMax.
export function coverSides(solids, at, n) {
  const t = tangentOf(n), out = { left: COVER.sideMax, right: COVER.sideMax };
  for (const [key, s] of [['right', 1], ['left', -1]]) {
    for (let d = 0.1; d <= COVER.sideMax + 1e-6; d += 0.1) {
      _at.set(at.x + t.x * s * d, at.y, at.z + t.z * s * d);
      if (!snapTo(solids, _at, n, true)) { out[key] = d - 0.1; break; }
    }
  }
  return out;
}

// Whether a wall with normal n (out of it, at the body) at spot stands between the spot and a shooter at threat
// (only the flat way to them counts).
export function shields(spot, n, threat) {
  const dx = threat.x - spot.x, dz = threat.z - spot.z, l = Math.hypot(dx, dz);
  if (l < 1e-6) return false;
  return -(n.x * dx + n.z * dz) / l >= SEEK.shield;
}

// The nearest cover from pos (feet) within reach that shields it from a shooter at threat: { ...findCover's, dist }
// or null. Looked for every way round (SEEK.ways); not one that means running at the shooter (unless it's close).
export function seekCover(solids, pos, threat, reach = 8) {
  let best = null;
  const tx = threat.x - pos.x, tz = threat.z - pos.z, tl = Math.hypot(tx, tz) || 1;
  for (let i = 0; i < SEEK.ways; i++) {
    const a = (i / SEEK.ways) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
    const c = findCover(solids, pos, dx, dz, reach, threat);
    if (!c || !c.safe) continue;
    const ox = c.spot.x - pos.x, oz = c.spot.z - pos.z, d = Math.hypot(ox, oz);
    if (d > Math.max(COVER.close, tl * SEEK.towardShare) && (ox * tx + oz * tz) / (d * tl) > SEEK.toward) continue; // (out at the shooter, far)
    if (!best || d < best.dist) best = { ...c, dist: d };
  }
  return best;
}
