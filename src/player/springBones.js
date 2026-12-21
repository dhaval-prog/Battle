// Spring bones: hair and gear that swing, bounce and settle with the body's moves (a run's bounce, a quick turn,
// a landing, a stop), the way VRM's spring bones do it. The characters' models have no bones for this (their hair
// is part of the head's mesh, their gear is fitted to the spine), so the bones are made here, at load:
//
//  - addSpringBone(meshes, parent, pivot, weigh): a new bone under `parent`, its pivot at `pivot` (the meshes'
//    bind space), and the vertices `weigh` picks handed partly to it (`weigh(p, i, own) -> 0..1`: p the vertex in
//    bind space, own its weight on the parent). The meshes' skeleton is made again with the bone in it (the
//    vertices' other weights scaled down to make room: at most 4 a vertex, as three.js skins). Geometry shared by
//    several characters (the same model) is weighted once; each character gets its own bone, at the same index.
//  - Spring (the bone's simulation, each frame): a point at the bone's tip, pulled back to where the parent
//    carries it (stiffness), slowed (damping), pulled down a little (gravity), and kept at the bone's length; the
//    bone is turned to point at it, at most `max` rad. A character far off (drawn light) puts its springs to rest.
import * as THREE from 'three';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4(), _p0 = new THREE.Vector3();

// Per spring kind: stiffness (m/s² a radian: the shove that turns it that far, so short hair is as stiff as
// long), damping (1/s: of its speed against the body's), air drag (1/s: of its own speed, so hair streams back
// a little on a run), gravity (m/s²), the most it turns (rad). A run's bounce (about 14 m/s² at the head) turns
// the hair about 6° and the vest about 2°.
const MIN_LEN = 0.15; // m
export const SPRING = {
  hair: { k: 140, c: 30, air: 0.5, g: 2, max: 0.5 },
  gear: { k: 280, c: 22, air: 0, g: 3, max: 0.35 },
};

// The meshes' geometry weighted for a new bone at index `at`: what `weigh` gives each vertex (at most `most`),
// taken in the vertex's weakest slot (the others scaled down). Done once a geometry; returns how many it moved.
export function weightIn(mesh, at, weigh, most, tag, anyBone = false) {
  const g = mesh.geometry;
  g.userData.springs ??= {};
  if (g.userData.springs[tag] !== undefined) return g.userData.springs[tag] === at ? -1 : null; // (done: -1; at another index: null)
  const P = g.attributes.position, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
  if (!P || !SI || !SW) return null;
  const sk = mesh.skeleton, parentIdx = sk.bones.indexOf(weigh.parent), first = weigh.first ?? at;
  let moved = 0;
  for (let i = 0; i < P.count; i++) {
    let own = anyBone ? 1 : 0;
    if (!anyBone) for (let c = 0; c < 4; c++) if (SI.getComponent(i, c) === parentIdx) own += SW.getComponent(i, c);
    if (own <= 0) continue;
    _a.fromBufferAttribute(P, i).applyMatrix4(mesh.bindMatrix);
    const w = Math.min(most, weigh(_a, i, own)) * own;
    if (w < 0.01) continue;
    // the weakest slot takes the bone; the rest scaled to (1 - w)
    // (never a slot another spring bone has: index `first` and up)
    let low = -1;
    for (let c = 0; c < 4; c++) if (SI.getComponent(i, c) < first || SW.getComponent(i, c) === 0) if (low < 0 || SW.getComponent(i, c) < SW.getComponent(i, low)) low = c;
    if (low < 0) continue;
    let rest = 0;
    for (let c = 0; c < 4; c++) if (c !== low) rest += SW.getComponent(i, c);
    if (rest <= 1e-6) continue;
    for (let c = 0; c < 4; c++) SW.setComponent(i, c, c === low ? w : SW.getComponent(i, c) * (1 - w) / rest);
    SI.setComponent(i, low, at);
    moved++;
  }
  SI.needsUpdate = SW.needsUpdate = true;
  g.userData.springs[tag] = at;
  return moved;
}

// A new spring bone (see above). meshes: the skinned meshes bound to one skeleton (all of them, even those not
// weighted: they're bound again to the new skeleton); parent: the bone it hangs from; pivot: bind space;
// weigh(p, i, own) -> 0..1 (and weigh.parent = parent); most: the most weight a vertex gives it; tip: where its
// tip is at rest (bind space). first: the first spring bone's index on this skeleton (their slots are kept);
// anyBone: weight vertices whatever bone they follow (else only the parent's, by how much). Returns the Spring,
// or null (nothing to weight, or the geometry weighted for a bone at another index: it stays as it was).
export function addSpringBone(meshes, parent, pivot, weigh, { kind = 'hair', most = 0.45, tip, tag = kind, first = null, anyBone = false } = {}) {
  // (the meshes by skeleton: a model's body and face may each have their own, on the same bones)
  const groups = new Map();
  for (const m of meshes) if (m.isSkinnedMesh && m.skeleton) (groups.get(m.skeleton) ?? groups.set(m.skeleton, []).get(m.skeleton)).push(m);
  weigh.parent = parent;
  let bone = null, spring = null, local = null;
  for (const [sk, list] of groups) {
    const at = sk.bones.length, pi = sk.bones.indexOf(parent);
    if (pi < 0) continue;
    weigh.first = first ?? at;
    let any = false, bad = false;
    const seen = new Set();
    for (const m of list) {
      if (seen.has(m.geometry)) continue;
      seen.add(m.geometry);
      const r = weightIn(m, at, weigh, most, tag, anyBone);
      if (r === null) { bad = true; break; }
      if (r !== 0) any = true;
    }
    if (bad || !any) continue;
    // The bone (one for all the skeletons): under the parent, at the pivot (the parent's own space, from its bind
    // pose); it skins nothing until it turns.
    if (!bone) {
      bone = new THREE.Bone();
      bone.name = 'spring_' + tag;
      local = new THREE.Vector3().copy(pivot).applyMatrix4(sk.boneInverses[pi]);
      bone.position.copy(local);
      parent.add(bone);
      bone.updateMatrixWorld(true);
      // (the tip at rest, in the bone's own space: from bind space into the parent's, less the pivot)
      const tipLocal = _b.copy(tip).applyMatrix4(sk.boneInverses[pi]).sub(local);
      spring = new Spring(bone, tipLocal, SPRING[kind] ?? SPRING.hair, at);
    }
    const inv = new THREE.Matrix4().makeTranslation(-local.x, -local.y, -local.z).multiply(sk.boneInverses[pi]);
    const next = new THREE.Skeleton(sk.bones.concat([bone]), sk.boneInverses.concat([inv]));
    for (const m of list) m.bind(next, m.bindMatrix);
  }
  return spring;
}

// One spring bone's simulation (see above).
export class Spring {
  constructor(bone, tip, s, index) {
    this.bone = bone; this.tip = tip.clone(); this.s = s; this.index = index;
    this.rest = bone.quaternion.clone();
    // its tip's offset from where the body would carry it (q, world m) and that offset's speed (u); the body's
    // speed at the tip (bv) and where the tip was last frame
    this.q = new THREE.Vector3(); this.u = new THREE.Vector3(); this.bv = new THREE.Vector3(); this.last = new THREE.Vector3();
    this.on = 0; // 0: picked up afresh next frame; 1: the body's speed not known yet; 2: running
  }
  // A shove (world m/s) to its tip: a hit, a blast, a hard landing.
  kick(v) { if (this.on) this.u.add(v); }
  update(dt) {
    const b = this.bone, s = this.s;
    if (!(dt > 0)) return;
    dt = Math.min(dt, 1 / 30);
    b.quaternion.copy(this.rest);
    b.updateMatrixWorld(true);
    // where the tip would be at rest (carried by the body), and the pivot
    const pivot = _a.setFromMatrixPosition(b.matrixWorld);
    const restTip = _b.copy(this.tip).applyMatrix4(b.matrixWorld);
    let len = restTip.distanceTo(pivot);
    if (len < MIN_LEN) { restTip.sub(pivot).multiplyScalar(MIN_LEN / Math.max(len, 1e-6)).add(pivot); len = MIN_LEN; } // (a short one swung on a longer lever: the same turn, but steady at a low frame rate)
    if (!this.on || this.last.distanceToSquared(restTip) > 1) { // (first frame, or the body put somewhere: no swing)
      this.q.set(0, 0, 0); this.u.set(0, 0, 0); this.bv.set(0, 0, 0); this.last.copy(restTip); this.on = 1; return;
    }
    // The body's speed and its speeding up there: the tip, left behind, feels the opposite (worked out in the
    // body's own moving frame, so the spring's answer doesn't hang on the frame rate).
    const nbv = _c.subVectors(restTip, this.last).divideScalar(dt);
    const acc = _p0.subVectors(nbv, this.bv).divideScalar(dt);
    if (this.on === 1) { acc.set(0, 0, 0); this.on = 2; }
    if (acc.lengthSq() > 400 * 400) acc.setLength(400); // (a snap of the animation isn't a blow)
    this.bv.copy(nbv); this.last.copy(restTip);
    // pushes on it: the body's speeding up (felt backwards), gravity, air against its speed through the air
    const f = acc.negate();
    f.y -= s.g;
    f.addScaledVector(_c.addVectors(this.bv, this.u), -s.air);
    // the spring towards its rest and the damping, both stepped implicitly (stable however stiff)
    const k = s.k / len; // (as far a turn for the same shove, whatever the length)
    this.u.addScaledVector(f.addScaledVector(this.q, -k), dt).divideScalar(1 + s.c * dt + k * dt * dt);
    this.q.addScaledVector(this.u, dt);
    // kept at the length and within `max` of the rest
    const r = _c.copy(restTip).sub(pivot).normalize(); // (the rest direction, world)
    const d = _p0.copy(restTip).add(this.q).sub(pivot);
    if (d.lengthSq() < 1e-10) { this.q.set(0, 0, 0); return; }
    d.normalize();
    let ang = Math.acos(THREE.MathUtils.clamp(r.dot(d), -1, 1));
    if (ang > s.max) { _q2.identity().slerp(_q.setFromUnitVectors(r, d), s.max / ang); d.copy(r).applyQuaternion(_q2); ang = s.max; }
    this.q.copy(pivot).addScaledVector(d, len).sub(restTip);
    this.u.addScaledVector(d, -this.u.dot(d)); // (no speed along the bone)
    if (ang < 1e-4) return;
    // the bone turned so its tip points there: the turn in world space, into the parent's
    _q.setFromUnitVectors(r, d);
    b.parent.getWorldQuaternion(_q2);
    const worldRest = _q2.clone().multiply(this.rest);
    b.quaternion.copy(_q2.invert().multiply(_q).multiply(worldRest));
    b.updateMatrixWorld(true);
  }
  // At rest (a character far off: drawn light), and picked up afresh next time.
  still() { this.bone.quaternion.copy(this.rest); this.on = 0; }
}
