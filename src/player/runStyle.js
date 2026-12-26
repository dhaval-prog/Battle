// The run's style: laid over the forward run and sprint clips (Character.update, after the clips and their
// overlays, before the lean, the foot IK and the aim), so the run drives forward rather than bouncing on the
// spot:
//  - legs (RUN_STYLE.legs): less knee lift in front (the swinging thigh's forward reach past `liftFrom` cut by
//    `liftCut`), a higher heel kick behind (the swinging leg's knee bent up to `flex` rad, `flexSprint` on the
//    sprint, at most `kick` more than the clip's, as its thigh goes back), and
//    the feet landing nearer the line under the body (each foot's sideways offset cut by `narrow`);
//  - arms, free (RUN_STYLE.arms): elbows in by the ribs (each elbow's sideways offset from its shoulder cut by
//    `tuck`) and bent towards `elbow` rad, so the arm pumps front to back;
//  - arms on a gun, sprinting (RUN_STYLE.gun): the gun carried lower (the gun arm turned down `drop` rad; the
//    left hand follows it to the grip);
//  - the hips and shoulders twisting against each other with the stride (RUN_STYLE.twist: rad at full stride,
//    by how far apart the thighs are).
// All by the forward run's and sprint's weight (more on the sprint: `sprintMore`), eased by the action layer's
// weight (on the ground, on its feet, nothing else holding the body).
import * as THREE from 'three';

export const RUN_STYLE = {
  clips: /^(run|sprint)_(forward(_left|_right)?|empty)$/,
  sprint: /^sprint_|^run_empty$/,
  sprintMore: 1.35,
  legs: { liftFrom: 0.35, liftCut: 0.6, kick: 0.6, flex: 2.15, flexSprint: 2.3, narrow: 0.4, lift: 0.1 },
  arms: { tuck: 0.55, elbow: 1.5, bend: 0.5 },
  gun: { drop: 0.16 },
  twist: { hips: 0.09, chest: 0.14 },
  // Backing up (walking or running backwards, straight or on the diagonal): only the hips and shoulders twisting
  // against each other with the stride (`twist`, this much of it); the legs and arms are the clip's own.
  back: /^(walk|run)_backward(_left|_right)?$/, backTwist: 0.8,
};

const _up = new THREE.Vector3(0, 1, 0), _F = new THREE.Vector3(), _R = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _q2i = new THREE.Quaternion();
const _hip = new THREE.Vector3(), _ax = new THREE.Vector3();
const clamp01 = (x) => Math.min(1, Math.max(0, x));
function rotateWorld(bone, axis, angle) {
  if (!bone || Math.abs(angle) < 1e-5) return;
  bone.parent.getWorldQuaternion(_q2);
  _q.setFromAxisAngle(axis, angle);
  bone.quaternion.premultiply(_q2i.copy(_q2).invert().multiply(_q).multiply(_q2));
  bone.updateMatrixWorld(true);
}
const pos = (bone, v) => bone.getWorldPosition(v);

export function newRunStyleState() { return { w: 0, b: 0 }; }

// c: the Character; S: its state; actW: the action layer's weight (0..1).
export function runStyle(c, S, dt, actW) {
  const B = c.bones;
  if (!B.Hips || !B.LeftUpLeg || !B.RightUpLeg || dt <= 0) return;
  let run = 0, sprint = 0, back = 0;
  for (const [a] of c._blend) {
    const n = a._clipName ?? a.getClip().name;
    if (RUN_STYLE.back.test(n)) { back += a.getEffectiveWeight(); continue; }
    if (!RUN_STYLE.clips.test(n)) continue;
    const w = a.getEffectiveWeight();
    run += w; if (RUN_STYLE.sprint.test(n)) sprint += w;
  }
  const on = actW * (c.constructor.runStyle === false ? 0 : 1);
  S.w += (Math.min(1, run) * on - S.w) * (1 - Math.exp(-10 * dt));
  S.b = (S.b ?? 0) + (Math.min(1, back) * on - (S.b ?? 0)) * (1 - Math.exp(-10 * dt));
  if (S.w < 0.01 && S.b < 0.01) return;
  const k = S.w * (1 + (RUN_STYLE.sprintMore - 1) * clamp01(sprint));
  const ry = c.root.rotation.y + (c.model.rotation.y ?? 0);
  _F.set(Math.sin(ry), 0, Math.cos(ry));
  _R.set(Math.cos(ry), 0, -Math.sin(ry)); // (turning about this by +a swings a hanging limb back, tips the chest forward)
  c.model.updateMatrixWorld(true);
  const hip = pos(B.Hips, _hip);

  // ---- legs
  const L = RUN_STYLE.legs, legs = [];
  for (const s of ['Left', 'Right']) {
    const up = B[s + 'UpLeg'], low = B[s + 'Leg'], foot = B[s + 'Foot'];
    if (!up || !low || !foot) return;
    pos(up, _a); pos(low, _b); pos(foot, _c);
    _d.subVectors(_b, _a);
    const theta = Math.atan2(_d.dot(_F), -_d.y); // (the thigh's swing: + forward)
    legs.push({ s, up, low, foot, theta, fy: _c.y, side: _e.subVectors(_c, hip).dot(_R), sig: Math.sign(_e.subVectors(_a, hip).dot(_R)) || 1, len: _d.length() + _c.distanceTo(_b) });
  }
  const [l, r] = legs;
  const spread = (l.theta - r.theta) / 2; // (+: the left thigh forward)
  for (const g of legs) {
    if (S.w < 0.01) break; // (backing up: the clip's legs)
    const other = g === l ? r : l;
    const swing = clamp01((g.fy - other.fy) / L.lift); // (the foot off the ground, the other one down)
    // less knee lift: the thigh's forward reach past liftFrom cut back
    if (g.theta > L.liftFrom) rotateWorld(g.up, _R, (g.theta - L.liftFrom) * L.liftCut * k * swing);
    // the heel kick: the knee bent more (up to flex) as the swinging thigh goes back
    c.model.updateMatrixWorld(true);
    pos(g.up, _a); pos(g.low, _b); pos(g.foot, _c);
    const flex = _d.subVectors(_b, _a).angleTo(_e.subVectors(_c, _b));
    const want = L.flex + (L.flexSprint - L.flex) * clamp01(sprint);
    const back = clamp01((0.6 - g.theta) / 0.4);
    rotateWorld(g.low, _R, Math.min(L.kick, Math.max(0, want - flex)) * S.w * swing * back);
    // the feet nearer the line under the body (each to its own side of it still)
    // (turning about F by +a takes a hanging limb towards +R)
    const off = g.side - g.sig * 0.06;
    if (Math.sign(off) === g.sig) rotateWorld(g.up, _F, -off * L.narrow * k / Math.max(0.3, g.len));
  }

  // ---- hips and shoulders twisting against each other
  const T = RUN_STYLE.twist, tw = THREE.MathUtils.clamp(spread / 0.6, -1, 1) * (k + S.b * RUN_STYLE.backTwist);
  if (Math.abs(tw) > 1e-3) {
    // (the hips turn with the leg going forward; the chest the other way, with the arm going forward)
    // (turning about up by +a takes the +R side back: so the left side forward is -l.sig)
    const a = -l.sig * tw;
    rotateWorld(B.Hips, _up, a * T.hips);
    rotateWorld(B.Spine1 ?? B.Spine, _up, -a * (T.hips + T.chest) * 0.5);
    rotateWorld(B.Spine2 ?? B.Spine1, _up, -a * (T.hips + T.chest) * 0.5);
  }

  // ---- arms
  const free = c.holstered || c.rifleGone;
  if (S.w < 0.01) { c.model.updateMatrixWorld(true); return; } // (backing up: the twist only)
  if (free) {
    const A = RUN_STYLE.arms;
    for (const s of ['Left', 'Right']) {
      const arm = B[s + 'Arm'], fore = B[s + 'ForeArm'], hand = B[s + 'Hand'];
      if (!arm || !fore || !hand) continue;
      c.model.updateMatrixWorld(true);
      pos(arm, _a); pos(fore, _b);
      // elbows in: the elbow's offset out to its side from the shoulder, cut
      const sig = (s === 'Left' ? l.sig : r.sig), out = _e.subVectors(_b, _a).dot(_R) * sig;
      if (out > 0) rotateWorld(arm, _F, -sig * Math.atan2(out * A.tuck, Math.max(0.1, _a.distanceTo(_b))) * k);
      // the elbow bent towards A.elbow (about the arm's own plane)
      c.model.updateMatrixWorld(true);
      pos(arm, _a); pos(fore, _b); pos(hand, _c);
      const u = _d.subVectors(_b, _a).normalize(), v = _e.subVectors(_c, _b).normalize();
      const bend = Math.acos(THREE.MathUtils.clamp(u.dot(v), -1, 1));
      const axis = _ax.crossVectors(u, v);
      if (axis.lengthSq() > 1e-6) rotateWorld(fore, axis.normalize(), (A.elbow - bend) * A.bend * k);
    }
  } else if (c.rifleHand === 'right' && sprint > 0.05) {
    rotateWorld(B.RightArm, _R, RUN_STYLE.gun.drop * S.w * clamp01(sprint)); // (the gun carried low on the sprint)
  }
  c.model.updateMatrixWorld(true);
}
