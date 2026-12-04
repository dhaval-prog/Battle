// The watch towers' stairs, rebuilt: the model's own stairs (1.1 m wide, winding round inside its legs in
// five flights of 21 cm steps) are taken out, and new wooden stairs built outside it, along its side (-z):
//  - steps 3 m wide, 50 cm deep and 35.5 cm high (28 of them up to the cabin floor at 9.95 m);
//  - flight 1 starts at the tower's road-side corner (you walk in from the road) and climbs 13 steps
//    along its side, away from the road, to a 3 m landing at 4.97 m;
//  - flight 2 turns back beside it, next to the tower, and climbs 13 more to a platform level with the
//    cabin floor, which you cross into the cabin through a 3 m opening in its railing (where the old
//    stairs came up through the floor: that hole is boarded over);
//  - stringers under each flight, posts down to the ground, handrails and mid rails all round.
// They run beside the tower, not out towards the road: one of the towers stands only 8 m from it.
// All of it uses the tower's own wood (the planks of its floor), and it is solid like the rest of the tower.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const FLOOR = 9.948; // the cabin floor (model space)
const N = 28, RISE = FLOOR / N, GO = 0.5;
const XS = 0; // where flight 1 starts and flight 2 ends (x; the road is +x)
const XL = XS - 13 * GO; // where the landing starts (x; it runs on to XL - 3)
const OUT = [-9.5, -6.5], IN = [-6.4, -3.4]; // the two flights' sides (z): flight 1 outside, flight 2 by the tower
const XP = 3.0; // the platform: x from XS to here, z from IN[0] to the cabin's side (-3.07)
const RAIL = 1.0, MID = 0.5; // rail heights above the steps

// Where the new stairs are, for levelling and clearing the ground beside the tower (model space:
// [x, z, radius]; the last one is where you come in, at the foot of flight 1).
export const STAIR_PADS = [[-8, -6.4, 3.4], [-4.6, -6.4, 3.4], [-1.2, -6.4, 3.4], [1.8, -6.2, 3.2], [2.4, -8.0, 1.8]];

// The model's parts: connected pieces of its one mesh, each with its triangles and bounds (model space).
function parts(mesh, toModel) {
  const g = mesh.geometry, P = g.attributes.position, I = g.index;
  const ids = new Map(), vid = new Int32Array(P.count), W = [], v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(toModel);
    W.push(v.clone());
    const k = `${Math.round(v.x * 200)},${Math.round(v.y * 200)},${Math.round(v.z * 200)}`;
    if (!ids.has(k)) ids.set(k, ids.size);
    vid[i] = ids.get(k);
  }
  const up = new Int32Array(ids.size).map((_, i) => i);
  const root = (x) => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let i = 0; i < I.count; i += 3) { const a = root(vid[I.getX(i)]); up[root(vid[I.getX(i + 1)])] = a; up[root(vid[I.getX(i + 2)])] = a; }
  const out = new Map();
  for (let i = 0; i < I.count; i += 3) {
    const r = root(vid[I.getX(i)]);
    const c = out.get(r) ?? out.set(r, { idx: [], box: new THREE.Box3() }).get(r);
    for (let k = 0; k < 3; k++) { c.idx.push(I.getX(i + k)); c.box.expandByPoint(W[I.getX(i + k)]); }
  }
  return [...out.values()].map((c) => ({ ...c, tris: c.idx.length / 3, size: c.box.getSize(new THREE.Vector3()) }));
}

// Is this part of the old stairs (a tread, a landing, a stringer, a rail or a rail post, below the cabin)?
function oldStair(p, cabinRails) {
  const { box: b, size: s, tris } = p, lo = Math.min(s.x, s.z), hi = Math.max(s.x, s.z);
  if (b.min.y >= 9.8) {
    // The cabin: its rail round the old stair hole goes.
    return cabinRails(p);
  }
  // The two long handrails winding up round the old flights (one piece each, all the way up).
  if (tris > 100 && s.y > 9 && b.min.y < 1) return true;
  if (tris > 12 || (tris === 10 && s.y > 0.3) || s.y > 10) return false; // the frame, the plinths, the corner posts and columns
  if (tris === 8 && lo >= 0.13 && s.y > 2.3 && s.y < 2.4) return false; // the core's cross braces
  if (s.y < 0.13 && hi > 3.6 && lo > 0.13) return false; // the core's beams
  return true;
}

export function rebuildWatchStairs(model) {
  if (model.userData.newStairs) return;
  model.userData.newStairs = true;
  let mesh = null;
  model.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return;
  model.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(model.matrixWorld).invert().multiply(mesh.matrixWorld);
  const g = mesh.geometry, UV = g.attributes.uv;
  const list = parts(mesh, toModel);

  // The tower's planks: the texture area of the biggest piece of the cabin floor (facing up at its height).
  const uv = new THREE.Box2(), P = g.attributes.position, I = g.index, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let best = 0, at = -1;
  if (UV) for (let i = 0; i < I.count; i += 3) {
    a.fromBufferAttribute(P, I.getX(i)).applyMatrix4(toModel); b.fromBufferAttribute(P, I.getX(i + 1)).applyMatrix4(toModel); c.fromBufferAttribute(P, I.getX(i + 2)).applyMatrix4(toModel);
    if (Math.abs(a.y - FLOOR) > 0.01 || Math.abs(b.y - FLOOR) > 0.01 || Math.abs(c.y - FLOOR) > 0.01) continue;
    const area = b.sub(a).cross(c.sub(a)).y;
    if (area > best) { best = area; at = i; }
  }
  if (at >= 0) for (let k = 0; k < 3; k++) uv.expandByPoint(new THREE.Vector2(UV.getX(I.getX(at + k)), UV.getY(I.getX(at + k))));
  model.userData.stairsUV = uv;
  const cabinRails = (p) => {
    const { box: b, size: s } = p;
    if (s.y > 0.3) return false; // (posts and the cabin itself stay)
    if (b.min.x > 1.95 && b.max.z < -1.9 && s.x < 1.2) return true; // round the old stair hole
    return false;
  };
  const keep = [];
  let removed = 0;
  for (const p of list) { if (oldStair(p, cabinRails)) removed++; else keep.push(...p.idx); }
  g.setIndex(keep);

  // ---- the new wood ----
  const boxes = [], SPAN = 6.1;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const box = (cx, cy, cz, sx, sy, sz, tilt = 0) => {
    const b = new THREE.BoxGeometry(sx, sy, sz), U = b.attributes.uv;
    // Each face's texture as big as the wood is (a 6 m floor's worth at most), from a random place on it.
    const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let f = 0; f < 6; f++) {
      const ku = Math.min(dims[f][0], SPAN) / SPAN, kv = Math.min(dims[f][1], SPAN) / SPAN, ou = rnd() * (1 - ku), ov = rnd() * (1 - kv);
      for (let i = f * 4; i < f * 4 + 4; i++) U.setXY(i, ou + U.getX(i) * ku, ov + U.getY(i) * kv);
    }
    b.applyMatrix4(M.compose(new THREE.Vector3(cx, cy, cz), Q.setFromEuler(E.set(0, 0, tilt)), new THREE.Vector3(1, 1, 1)));
    boxes.push(b);
  };
  // A board between two points along x at height y (top), z from z0 to z1.
  const T = 0.07;
  const boards = (x0, x1, y, z0, z1, n) => {
    const w = (z1 - z0) / n;
    for (let i = 0; i < n; i++) box((x0 + x1) / 2, y - T / 2, z0 + w * (i + 0.5), Math.abs(x1 - x0) - 0.02, T, w - 0.02);
  };
  // A beam from (xa, ya) to (xb, yb) at z, h tall and t thick.
  const beam = (xa, ya, xb, yb, z, h, t) => {
    const L = Math.hypot(xb - xa, yb - ya);
    box((xa + xb) / 2, (ya + yb) / 2, z, L, h, t, Math.atan2(yb - ya, xb - xa));
  };
  const post = (x, z, y0, y1, w = 0.16) => box(x, (y0 + y1) / 2, z, w, y1 - y0, w);
  // Rails along a flight: posts every ~2 m and two rails following the steps' slope.
  const flightRail = (xa, ya, xb, yb, z) => {
    const n = Math.max(1, Math.round(Math.abs(xb - xa) / 2));
    for (let i = 0; i <= n; i++) { const t = i / n, x = xa + (xb - xa) * t, y = ya + (yb - ya) * t; post(x, z, y - 0.05, y + RAIL + 0.05, 0.09); }
    beam(xa, ya + RAIL, xb, yb + RAIL, z, 0.08, 0.08);
    beam(xa, ya + MID, xb, yb + MID, z, 0.06, 0.05);
  };
  const flatRail = (xa, za, xb, zb, y) => {
    const L = Math.hypot(xb - xa, zb - za), n = Math.max(1, Math.round(L / 1.6));
    for (let i = 0; i <= n; i++) { const t = i / n; post(xa + (xb - xa) * t, za + (zb - za) * t, y - 0.05, y + RAIL + 0.05, 0.09); }
    const cx = (xa + xb) / 2, cz = (za + zb) / 2, alongX = Math.abs(xb - xa) > Math.abs(zb - za);
    box(cx, y + RAIL, cz, alongX ? L : 0.08, 0.08, alongX ? 0.08 : L);
    box(cx, y + MID, cz, alongX ? L : 0.05, 0.06, alongX ? 0.05 : L);
  };

  // Flight 1: steps 1..13 going -x from XS on the outside; the landing is the 14th.
  for (let k = 1; k <= 13; k++) boards(XS - k * GO, XS - (k - 1) * GO, k * RISE, OUT[0], OUT[1], 3);
  // The landing: x from XL - 3 to XL, right across both flights.
  const YL = 14 * RISE, XF = XL - 3;
  for (let i = 0; i < 6; i++) box(XF + 0.25 + i * 0.5, YL - T / 2, (OUT[0] + IN[1]) / 2, 0.48, T, IN[1] - OUT[0]);
  // Flight 2: steps 15..27 going back +x by the tower; the platform is the 28th, level with the floor.
  for (let k = 15; k <= 27; k++) { const j = k - 14; boards(XL + (j - 1) * GO, XL + j * GO, k * RISE, IN[0], IN[1], 3); }
  const ZC = -3.07; // the cabin's side
  for (let i = 0; i < 6; i++) box(XS + 0.25 + i * 0.5, FLOOR - T / 2, (IN[0] + ZC) / 2, 0.48, T, ZC - IN[0]);
  // Joists under the landing and the platform.
  for (const z of [OUT[0] + 0.1, (OUT[1] + IN[0]) / 2, IN[1] - 0.1]) box(XF + 1.5, YL - T - 0.1, z, 3, 0.2, 0.1);
  for (const z of [IN[0] + 0.1, IN[1] - 0.1]) box((XS + XP) / 2, FLOOR - T - 0.1, z, XP - XS, 0.2, 0.1);
  // Stringers: under both sides of each flight, from the ground (or the landing) to the top step.
  for (const z of [OUT[0] + 0.05, OUT[1] - 0.05]) beam(XS + 0.1, 0.05, XL, YL - 0.25, z, 0.3, 0.08);
  for (const z of [IN[0] + 0.05, IN[1] - 0.05]) beam(XL, YL - 0.25, XS + 0.1, FLOOR - 0.25, z, 0.3, 0.08);
  // Posts down to the ground: round the landing, under the middle of each flight, and under the platform.
  const Y0 = -0.3; // (set into the ground)
  for (const x of [XF + 0.1, XL - 0.1]) for (const z of [OUT[0] + 0.1, OUT[1] - 0.1, IN[0] + 0.1, IN[1] - 0.1]) post(x, z, Y0, YL - T);
  const xm = (XS + XL) / 2, under = (y) => y - 0.55;
  for (const z of [OUT[0] + 0.1, OUT[1] - 0.1]) post(xm, z, Y0, under(6.5 * RISE));
  for (const z of [IN[0] + 0.1, IN[1] - 0.1]) post(xm, z, Y0, under(20.5 * RISE));
  for (const [x, z] of [[XS + 0.1, IN[0] + 0.1], [XP - 0.1, IN[0] + 0.1], [XP - 0.1, IN[1] - 0.1]]) post(x, z, Y0, FLOOR - T);
  // Cross braces between the landing's posts (so it doesn't look like it's standing on sticks).
  for (const z of [OUT[0] + 0.1, IN[1] - 0.1]) { beam(XF + 0.1, 0.4, XL - 0.1, YL - 0.4, z, 0.12, 0.06); beam(XF + 0.1, YL - 0.4, XL - 0.1, 0.4, z + (z < -6 ? 0.07 : -0.07), 0.12, 0.06); }

  // Rails: both sides of each flight, round the landing, the platform's open sides.
  flightRail(XS, RISE, XL, 13 * RISE, OUT[0]);
  flightRail(XS, RISE, XL, 13 * RISE, OUT[1]);
  flightRail(XL, 15 * RISE, XS, 27 * RISE, IN[0]);
  flightRail(XL, 15 * RISE, XS, 27 * RISE, IN[1]);
  flatRail(XF, OUT[0], XF, IN[1], YL); // the far side of the landing
  flatRail(XF, OUT[0], XL, OUT[0], YL);
  flatRail(XF, IN[1], XL, IN[1], YL);
  flatRail(XS, IN[0], XP, IN[0], FLOOR); // the platform's sides
  flatRail(XP, IN[0], XP, ZC - 0.03, FLOOR);

  // The cabin: the old stair hole (along its -z side) boarded over, and its rail on that side carried on
  // up to the opening (x 0 .. 3).
  const cy = [10.18, 10.48];
  for (let i = 0; i < 4; i++) box((-1.95 + 3.06) / 2, FLOOR - 0.03, ZC + 0.14 + i * 0.28, 3.06 + 1.95, 0.06, 0.27);
  for (const y of cy) box((-1.95 + XS) / 2, y, ZC, XS + 1.95, 0.24, 0.03);
  for (const x of [-1.0, XS - 0.03]) post(x, ZC + 0.01, 9.88, 10.81, 0.05);

  // Into the tower's board.
  const geo = mergeGeometries(boxes.map((b) => b.toNonIndexed()));
  if (!uv.isEmpty()) {
    const U = geo.attributes.uv, du = uv.max.x - uv.min.x, dv = uv.max.y - uv.min.y;
    for (let i = 0; i < U.count; i++) U.setXY(i, uv.min.x + U.getX(i) * du, uv.min.y + U.getY(i) * dv);
  }
  const stairs = new THREE.Mesh(geo, mesh.material);
  stairs.name = 'new stairs';
  model.add(stairs);
  return { removed, kept: keep.length / 3 };
}
