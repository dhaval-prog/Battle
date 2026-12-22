// Hands that hold the gun they're given: each finger curls joint by joint until it touches the gun's own
// surface (its meshes, as they lie in the hand), so the fingers wrap a thin rifle handguard, a fat tommy-gun
// grip or a pistol's handle each as they are, and stop on them instead of sinking in or floating off.
//  - A grip is worked out once per body, gun and hand (the gun sits in the hand the same way each time): the
//    finger joints set to the skeleton's rest, then curled. The answer is each joint's turn (its local
//    quaternion), cached and laid over the animation each frame (player/character.js _gripHands).
//  - The gun's surface near the hand is sampled once as points (a grid finer than a finger's thickness), so a
//    gun of tens of thousands of triangles costs no more than a box.
//  - Curling: a finger's joints bend together (each by its share of its most) to the least bend that leaves
//    none of its bones in the gun (no surface point nearer its middle line than 3/4 of its half-thickness)
//    with its tip on the surface; failing that the nearest it comes without going in, or the least in.
//  - Rigs with two joints a finger (crimson: 1 and 3) bend the same way, the missing joint's share on the last.
//  - Seating: where the hand sits on the gun is tried a little off (across the palm's face, then along the
//    knuckles): the place kept is the one where no bone goes into the gun, then where most fingers are on it,
//    then the nearest. The character moves the gun in the right hand (or the left hand on the gun) by as much.
//  - The right index finger is solved twice: wrapped onto the trigger, and lying straight along the frame
//    (off the trigger); the character blends between them (and squeezes on a shot).
import * as THREE from 'three';

const FINGERS = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb'];
// The most each joint bends (rad): three joints a finger, or two (1 and 3).
const MAX = { finger: [1.45, 1.65, 1.2], thumb: [0.45, 0.75, 0.9] };
const MAX2 = { finger: [1.45, 2.3], thumb: [0.5, 1.4] };
const OFF_TRIGGER = 0.12; // the index lying along the frame: this share of its full bend
const SEAT = [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32, 0.4, -0.4, 0.5, -0.5]; // the gun tried this far off in the hand, across the palm's face (of the palm's length)
const SEAT_SIDE = [0.12, -0.12, 0.24, -0.24]; // then sideways (along the knuckles)

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

// The finger chains of a hand (side 'Left' | 'Right'): [{ f, js: [bones 1..3 that exist], tip: bone 4 or null }].
export function fingerChains(hand, side) {
  const pre = hand.name.replace(new RegExp(side + 'Hand$'), '');
  const out = [];
  for (const f of FINGERS) {
    const js = [1, 2, 3].map((i) => hand.getObjectByName(`${pre}${side}Hand${f}${i}`)).filter(Boolean);
    if (js.length) out.push({ f, js, tip: hand.getObjectByName(`${pre}${side}Hand${f}4`) ?? null });
  }
  return out;
}

// Each bone's rest turn (local quaternion), from the skeleton's bind matrices: the pose the fingers are
// curled from, whatever the animation is doing.
export function restTurns(skeleton, bones) {
  const out = new Map();
  for (const b of bones) {
    const i = skeleton.bones.indexOf(b), pi = skeleton.bones.indexOf(b.parent);
    if (i < 0 || pi < 0) { out.set(b, b.quaternion.clone()); continue; }
    _m.copy(skeleton.boneInverses[pi]).multiply(_m.clone().copy(skeleton.boneInverses[i]).invert());
    const q = new THREE.Quaternion();
    _m.decompose(_a, q, _b);
    out.set(b, q);
  }
  return out;
}

// The gun's surface near the hand as points (world): every triangle within `radius` of `center` sampled on a
// grid of `cell` (a big flat face as well as a fine curve), one point a cell. Flat: x, y, z, ...
function surfacePoints(root, center, radius, cell) {
  const seen = new Set(), out = [];
  const r2 = radius * radius;
  const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(), p = new THREE.Vector3();
  const add = (x, y, z) => {
    if ((x - center.x) ** 2 + (y - center.y) ** 2 + (z - center.z) ** 2 > r2) return;
    const key = Math.floor(x / cell) + ',' + Math.floor(y / cell) + ',' + Math.floor(z / cell);
    if (seen.has(key)) return;
    seen.add(key);
    out.push(x, y, z);
  };
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry?.attributes?.position) return;
    for (let q = o; q && q !== root.parent; q = q.parent) if (!q.visible) return; // (the flash, hidden parts)
    const pos = o.geometry.attributes.position, idx = o.geometry.index, mw = o.matrixWorld;
    const n = idx ? idx.count : pos.count;
    const range = o.geometry.drawRange, start = Math.max(0, range.start), end = Math.min(n, range.start + range.count);
    for (let t = start; t + 2 < end; t += 3) {
      va.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(mw);
      vb.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(mw);
      vc.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(mw);
      const x = Math.max(Math.min(va.x, vb.x, vc.x) - center.x, 0, center.x - Math.max(va.x, vb.x, vc.x));
      const y = Math.max(Math.min(va.y, vb.y, vc.y) - center.y, 0, center.y - Math.max(va.y, vb.y, vc.y));
      const z = Math.max(Math.min(va.z, vb.z, vc.z) - center.z, 0, center.z - Math.max(va.z, vb.z, vc.z));
      if (x * x + y * y + z * z > r2) continue;
      const m = Math.min(40, Math.ceil(Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va)) / cell));
      for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
        p.copy(va).addScaledVector(_a.subVectors(vb, va), i / m).addScaledVector(_b.subVectors(vc, va), j / m);
        add(p.x, p.y, p.z);
      }
    }
  });
  return new Float32Array(out);
}

// The points of P within r of c: a finger's own few.
function subset(P, c, r) {
  const out = [], r2 = r * r;
  for (let i = 0; i < P.length; i += 3) if ((P[i] - c.x) ** 2 + (P[i + 1] - c.y) ** 2 + (P[i + 2] - c.z) ** 2 <= r2) out.push(P[i], P[i + 1], P[i + 2]);
  return new Float32Array(out);
}

// The nearest any point of P comes to the segment A-B (from `from` of the way along), squared.
function segGap2(P, A, B, from = 0) {
  const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, L2 = dx * dx + dy * dy + dz * dz || 1e-12;
  let best = Infinity;
  for (let i = 0; i < P.length; i += 3) {
    const px = P[i] - A.x, py = P[i + 1] - A.y, pz = P[i + 2] - A.z;
    const t = Math.min(1, Math.max(from, (px * dx + py * dy + pz * dz) / L2));
    const ex = px - dx * t, ey = py - dy * t, ez = pz - dz * t;
    const d2 = ex * ex + ey * ey + ez * ez;
    if (d2 < best) best = d2;
  }
  return best;
}

// One finger: its joints, the axis each bends about (its own frame), the most each bends, its tip.
function setupFinger(chain, rest, palmN, toward) {
  const { js } = chain;
  for (const j of js) j.quaternion.copy(rest.get(j));
  js[0].updateMatrixWorld(true);
  const pts = js.map((j) => j.getWorldPosition(new THREE.Vector3()));
  let tipLocal = null;
  if (chain.tip) pts.push(chain.tip.getWorldPosition(new THREE.Vector3()));
  else {
    // no tip bone: past the last joint by most of the bone before it
    const last = pts[pts.length - 1], prev = pts.length > 1 ? pts[pts.length - 2] : js[0].parent.getWorldPosition(new THREE.Vector3());
    const tipW = last.clone().add(last.clone().sub(prev).multiplyScalar(0.8));
    tipLocal = js[js.length - 1].worldToLocal(tipW.clone());
    pts.push(tipW);
  }
  const thumb = chain.f === 'Thumb';
  // which way it curls: towards the palm (the thumb across it, towards the fingers' roots)
  const n = thumb ? palmN.clone().add(_c.copy(toward).sub(pts[0]).normalize()).normalize() : palmN;
  const axes = js.map((j, i) => {
    const d = _a.subVectors(pts[i + 1], pts[i]).normalize();
    const w = _b.crossVectors(d, n);
    if (w.lengthSq() < 1e-10) w.set(1, 0, 0);
    w.normalize();
    return w.applyQuaternion(j.getWorldQuaternion(_q).invert()).clone(); // (into the joint's frame)
  });
  const max = (js.length === 3 ? MAX : MAX2)[thumb ? 'thumb' : 'finger'].slice(0, js.length);
  if (js.length === 1) max[0] = MAX[thumb ? 'thumb' : 'finger'][0];
  let reach = 0;
  for (let i = 0; i + 1 < pts.length; i++) reach += pts[i].distanceTo(pts[i + 1]);
  return { ...chain, axes, max, tipLocal, r: 0.2 * pts[0].distanceTo(pts[1]), knuckle: pts[0].clone(), reach };
}

function pose(F, ang) {
  F.js.forEach((j, i) => j.quaternion.copy(F.rest[i]).multiply(_q.setFromAxisAngle(F.axes[i], ang[i])));
  F.js[0].updateMatrixWorld(true);
}
const SHIFT = new THREE.Vector3(); // (the hand tried this far off where it sits on the gun: seating)
function points(F) {
  const pts = F.js.map((j) => j.getWorldPosition(new THREE.Vector3()));
  pts.push(F.tip ? F.tip.getWorldPosition(new THREE.Vector3()) : F.js[F.js.length - 1].localToWorld(F.tipLocal.clone()));
  for (const p of pts) p.add(SHIFT);
  return pts;
}
// How the finger lies against the gun: how many of its bones go into it (the surface nearer the bone's
// middle line than half the finger's thickness), and how far its tip is from the surface (when none does).
function lie(F, P) {
  const pts = points(F);
  let through = 0;
  const core2 = (F.r * 0.75) ** 2;
  for (let s = 0; s < pts.length - 1; s++) if (segGap2(P, pts[s], pts[s + 1], 0.1) < core2) through++;
  if (through) return { through, gap: Infinity };
  const tip = pts[pts.length - 1];
  return { through, gap: Math.sqrt(segGap2(P, tip, tip)) };
}

// Curl one finger onto the gun (its joints bending together, the base most, up to `scale` of their full
// bend): the least bend that leaves none of its bones in the gun with its tip on the surface; failing that,
// the closest it gets without going in; failing that (it can't but go in), the least in. Its joints' angles.
const SAMPLES = 12;
function curl(F, tris, scale = 1, probe = false) {
  const ang = F.max.map(() => 0);
  const at = (t) => { for (let i = 0; i < ang.length; i++) ang[i] = t * F.max[i] * scale; pose(F, ang); return lie(F, tris); };
  const touch = F.r * 1.5; // (the pad on the surface: the bone's line a finger's half-thickness off it)
  let best = null, bestT = 0, prevT = 0;
  const n = probe ? 6 : SAMPLES;
  for (let k = 0; k <= n; k++) {
    const t = k / n, l = at(t);
    if (!l.through && l.gap <= touch) { // on it: back off to just where it touches
      let lo = prevT, hi = t;
      for (let n = 0; n < (probe ? 0 : 5); n++) { const m = (lo + hi) / 2, lm = at(m); if (!lm.through && lm.gap <= touch) hi = m; else lo = m; }
      at(hi);
      return ang.slice();
    }
    const better = !best || l.through < best.through || (l.through === best.through && l.gap < best.gap);
    if (better) { best = l; bestT = t; }
    prevT = t;
  }
  at(bestT);
  return ang.slice();
}

// Work out a hand's grip on a gun (root: the gun's object, placed in the hand). Returns
// { joints: [bone], q: [local quaternion], axes: [local axis], index: { joints, off: [quaternion] } }, or null.
export function solveGrip(hand, chains, rest, gun) {
  if (!chains.length || !gun) return null;
  const all = chains.flatMap((c) => c.js);
  const saved = all.map((j) => j.quaternion.clone());
  for (const j of all) j.quaternion.copy(rest.get(j));
  hand.updateMatrixWorld(true);
  const P = hand.getWorldPosition(new THREE.Vector3());
  const mid = chains.find((c) => c.f === 'Middle') ?? chains[0], idx = chains.find((c) => c.f === 'Index'), pin = chains.find((c) => c.f === 'Pinky') ?? chains.find((c) => c.f === 'Ring');
  const M1 = mid.js[0].getWorldPosition(new THREE.Vector3());
  const along = M1.clone().sub(P);
  const span = along.length();
  let out = null;
  if (idx && pin && span > 1e-5) {
    const across = idx.js[0].getWorldPosition(new THREE.Vector3()).sub(pin.js[0].getWorldPosition(new THREE.Vector3()));
    const palmN = new THREE.Vector3().crossVectors(across, along).normalize();
    const tris = surfacePoints(gun, P.clone().addScaledVector(along, 1.5), span * 2.1, span * 0.03);
    if (tris.length) {
      // the palm faces the gun
      const c = new THREE.Vector3();
      for (let i = 0; i < tris.length; i += 3) c.x += tris[i], c.y += tris[i + 1], c.z += tris[i + 2];
      c.divideScalar(tris.length / 3);
      if (palmN.dot(c.sub(P)) < 0) palmN.negate();
      const most = (Math.max(...SEAT.map(Math.abs)) + Math.max(...SEAT_SIDE.map(Math.abs))) * span;
      const fingers = chains.map((ch) => { const F = setupFinger(ch, rest, palmN, M1); F.rest = F.js.map((j) => rest.get(j).clone()); F.T = subset(tris, F.knuckle, F.reach + most + F.r * 2); return F; });
      // Seated: the hand tried a little off where it sits on the gun, each try scored: any bone in the gun
      // worst, then fingers not on it, then how far it's moved.
      const across = new THREE.Vector3().crossVectors(palmN, along).normalize();
      const tryAt = (off) => {
        SHIFT.copy(off).negate();
        let through = 0, off2 = 0;
        for (const F of fingers) {
          curl(F, F.T, 1, true);
          const l = lie(F, F.T);
          through += l.through;
          if (F.f !== 'Thumb' && !(l.gap <= F.r * 1.5)) off2++;
        }
        return { through, score: through * 100 + off2 * 10 + off.length() / span };
      };
      let seat = new THREE.Vector3(), best = tryAt(seat);
      for (const k of SEAT.slice(1)) { const o = palmN.clone().multiplyScalar(k * span), r = tryAt(o); if (r.score < best.score) { best = r; seat = o; } }
      const mainSeat = seat.clone();
      for (const k of SEAT_SIDE) { const o = mainSeat.clone().addScaledVector(across, k * span), r = tryAt(o); if (r.score < best.score) { best = r; seat = o; } }
      SHIFT.copy(seat).negate();
      const joints = [], q = [], axes = [];
      let index = null;
      for (const F of fingers) {
        const ang = curl(F, F.T);
        pose(F, ang);
        F.js.forEach((j, i) => { joints.push(j); q.push(j.quaternion.clone()); axes.push(F.axes[i].clone()); });
        if (F.f === 'Index') {
          const offAng = curl(F, F.T, OFF_TRIGGER);
          pose(F, offAng);
          index = { joints: F.js.slice(), off: F.js.map((j) => j.quaternion.clone()), on: F.js.map((j, i) => q[q.length - F.js.length + i].clone()), axes: F.axes.map((a) => a.clone()) };
        }
      }
      SHIFT.set(0, 0, 0);
      // the gun's move in the hand (the hand's own frame, its units): the gun goes +seat along the palm's face
      const hq = hand.getWorldQuaternion(new THREE.Quaternion()).invert(), hs = hand.getWorldScale(new THREE.Vector3()).x;
      const seatLocal = seat.clone().applyQuaternion(hq).divideScalar(hs);
      out = { joints, q, axes, index, seat: seatLocal, through: best.through, tris: tris.length / 3, fingerTris: fingers.map((F) => F.T.length / 3) };
    }
  }
  all.forEach((j, i) => j.quaternion.copy(saved[i]));
  hand.updateMatrixWorld(true);
  return out;
}

// A key for a grip: the body (its finger bones' rest lengths), the gun, and how the gun sits in the hand.
export function gripKey(side, gunName, hand, gun, chains) {
  const rel = _m.copy(hand.matrixWorld).invert().multiply(gun.matrixWorld).elements;
  const s = Math.cbrt(Math.abs(new THREE.Matrix3().setFromMatrix4(_m).determinant())) || 1;
  const r = (x, k) => Math.round(x * k);
  const relKey = [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => r(rel[i] / s, 20)).join(',') + '|' + [12, 13, 14].map((i) => r(rel[i] / s, 200)).join(','); // (turn to ~3°, place to 5 mm of the gun's own units)
  const body = chains.map((c) => c.js.map((j) => r(j.position.length(), 10)).join('.')).join('/');
  return `${side}|${gunName}|${body}|${relKey}`;
}
