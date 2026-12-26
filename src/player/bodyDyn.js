// The body answering its own momentum (the controller's velocity model, MOVE_DYN / DASH / STUMBLE in controller.js):
// a layer over whatever clip the legs play, so the body reacts to what it's actually doing rather than only playing a
// move. Two passes a frame from Character.update:
//  - dynHips (before the foot IK, which then keeps the feet planted under it): the hips dropped as the knees take
//    a dash's push-off or a stumble's catch.
//  - dynUpper (after the posture passes, before the aim, which keeps the gun on the crosshair): the upper body's lean,
//    a damped spring, so it overshoots a little and settles as a body does.
//
// The dash (Character.dash): a moment's gather (`gather` s: the hips drop, the chest leans into the way it goes),
// then the push, the lean held and easing off as it runs out.
// The stumble (Character.stumble): the upper body goes on the way it was thrown while the feet catch up (an impulse
// into the lean spring), the knees give, and with nothing in the hands the arms go out for balance.
import * as THREE from 'three';

export const BODY_DYN = {
  spring: { k: 170, c: 16, max: 0.55 },
  drop: { k: 140, c: 16, max: 0.2 },
  dash: { gather: 0.06, lean: 0.42, back: 0.16, drop: 0.11, hold: 0.24, out: 0.25 },
  // Moving (the controller's velocity, Character.dyn): the body over its way, as a person's is.
  //  - strafe: going sideways, the upper body leans into the way it goes (rad per m/s, at most `most`) and the
  //    pelvis leads it a little (`hips` m per m/s, at most `hipsMost`), the weight over the leading foot;
  //  - back: backing up, the chest a little forward over the feet (balanced, not leaning back), rad;
  //  - brake: slowing hard, the knees give (m per m/s², at most `most`): the planted foot taking the stop.
  strafe: { lean: 0.026, most: 0.13, hips: 0.008, hipsMost: 0.035,
    // and the hips opening that way (rad per m/s sideways, at most `yawMost`), the chest turned back so the
    // shoulders stay square to where it looks
    yaw: 0.03, yawMost: 0.11 },
  back: 0.06,
  brake: { drop: 0.0028, most: 0.05, from: 1.5 },
  // The push before a jump (the controller's JUMP_WIND): the knees bend (m/s down into the spring) and the chest dips
  // forward (rad/s), then drive up as it leaves the ground.
  wind: { drop: 1.7, lean: 0.9 },
  // Landing on the move: the upper body carried on the way it was going (rad/s per m/s, up to `most` m/s), and the
  // knees taking the fall's speed (m/s into the spring per m/s down, up to `down`).
  carry: { pitch: 0.3, roll: 0.22, most: 8, knee: 0.05, down: 12 },
  // Empty hands on the rifle's clips (walking, strafing, backing up: made hunched over a gun): the chest brought up
  // this much (rad), eased in and out at `ease` /s: a person with nothing to aim walks upright.
  // Going down stairs (the controller's c.stairOn 'down'): the knees bent more (m), the body back over the heels
  // (rad), the head down to the steps (rad), the empty arms a little out (rad), eased at `ease` /s.
  stairs: { knee: 0.035, back: 0.07, look: 0.16, arms: 0.1, ease: 5 },
  unarmed: { upright: 0.26, ease: 5, clips: /^(walk_(?!crouch)|run_(left|right|backward)|strafe_aim)/ },
  // the lean (rad/s into the spring), the knees' give (m/s down), the arms out (rad), by tier
  kick: { step: [2.4, 0.5, 0.35], stumble: [4.6, 0.9, 0.8], knock: [6.2, 1.2, 1.1], fall: [0, 0, 0.6] },
  armsFor: { step: 0.45, stumble: 0.75, knock: 1, fall: 0.6 }, // s
  head: 0.6, // the share of the lean the head takes back (eyes level)
};

const _q = new THREE.Quaternion(), _qp = new THREE.Quaternion(), _v = new THREE.Vector3(), _ax = new THREE.Vector3(), _ax2 = new THREE.Vector3();
const SPINE = [['Spine', 0.3], ['Spine1', 0.35], ['Spine2', 0.35]];

function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_qp);
  bone.quaternion.premultiply(_q.copy(_qp).invert().multiply(q).multiply(_qp));
  bone.updateMatrixWorld(true);
}
const _qr = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
function turn(bone, axis, angle) { if (bone && Math.abs(angle) > 1e-5) rotateWorld(bone, _qr.setFromAxisAngle(axis, angle)); }

export function newBodyDyn() {
  return { dash: null, st: null, pitch: 0, roll: 0, vp: 0, vr: 0, drop: 0, vd: 0, arms: 0, armsT: 0, shift: 0 };
}

// A dash starting the way (lx right, lz forward) of the body's own frame.
export function dashKick(D, lx, lz) { D.dash = { t: 0, lx, lz }; }

// A loss of balance: `tier` 'step' | 'stumble' | 'knock' | 'fall'; the upper body thrown the way (lx, lz).
export function stumbleKick(D, tier, lx, lz) {
  const K = BODY_DYN.kick[tier] ?? BODY_DYN.kick.step;
  const l = Math.hypot(lx, lz) || 1;
  D.vp += K[0] * lz / l; D.vr += K[0] * lx / l;
  D.vd += K[1];
  D.arms = Math.max(D.arms, K[2]); D.armsT = BODY_DYN.armsFor[tier] ?? 0.5;
  D.st = { tier, t: 0 };
}

// The push before a jump.
export function windKick(D) { D.vd += BODY_DYN.wind.drop; D.vp += BODY_DYN.wind.lean; }
// Down on the move: (lx, lz) the way it was going in the body's frame, hs m/s across the ground, vy m/s down.
export function landCarryKick(D, lx, lz, hs, vy) {
  const C = BODY_DYN.carry, h = Math.min(hs, C.most);
  D.vp += lz * h * C.pitch; D.vr += lx * h * C.roll; D.vd += Math.min(Math.max(0, vy), C.down) * C.knee;
}

// Moves the springs on and drops the hips (before the foot IK). c: the Character.
export function dynHips(c, D, dt) {
  if (dt <= 0) return;
  const S = BODY_DYN.spring, R = BODY_DYN.drop, A = BODY_DYN.dash;
  let tp = 0, tr = 0, td = 0;
  const d = D.dash;
  if (d) {
    d.t += dt;
    // gathering, then the push held, then easing off
    const g = Math.min(1, d.t / A.gather), off = d.t < A.hold ? 1 : Math.max(0, 1 - (d.t - A.hold) / A.out);
    const k = g * off;
    tp = (d.lz >= 0 ? d.lz * A.lean : d.lz * A.back) * k; // (backwards: a little lean back, not a full one)
    tr = d.lx * A.lean * 0.8 * k;
    td = A.drop * (d.t < A.gather ? g : off * 0.7);
    if (d.t > A.hold + A.out) D.dash = null;
  }
  if (D.st && (D.st.t += dt) > 1.5) D.st = null;
  // the way it's going, in the body's own frame (right, forward), and the braking
  const Y = c.dyn, ry = c.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
  let shift = 0, yaw = 0;
  if (Y && Y.grounded && !c.prone) {
    const lv = Y.vx * -fz + Y.vz * fx, fv = Y.vx * fx + Y.vz * fz, sp = Math.hypot(Y.vx, Y.vz);
    const ST = BODY_DYN.strafe, side = Math.abs(lv) > 0.3 ? 1 : 0;
    tr += THREE.MathUtils.clamp(lv * ST.lean, -ST.most, ST.most) * side;
    shift = THREE.MathUtils.clamp(lv * ST.hips, -ST.hipsMost, ST.hipsMost) * side;
    yaw = THREE.MathUtils.clamp(lv * ST.yaw, -ST.yawMost, ST.yawMost) * side * (fv < -0.5 ? 0.5 : 1);
    if (fv < -0.5) tp += BODY_DYN.back * Math.min(1, -fv / 2);
    const BR = BODY_DYN.brake;
    if (sp > BR.from) { const dec = -(Y.ax * Y.vx + Y.az * Y.vz) / sp; if (dec > 0) td += Math.min(BR.most, dec * BR.drop); }
  }
  D.shift = (D.shift ?? 0) + (shift - (D.shift ?? 0)) * (1 - Math.exp(-6 * dt));
  D.yaw = (D.yaw ?? 0) + (yaw - (D.yaw ?? 0)) * (1 - Math.exp(-6 * dt));
  // (empty hands on a gun clip: upright)
  const U = BODY_DYN.unarmed, up = (c.holstered || c.rifleGone) && !c.prone && U.clips.test(c.currentName ?? '') ? 1 : 0;
  D.up = (D.up ?? 0) + (up - (D.up ?? 0)) * (1 - Math.exp(-U.ease * dt));
  tp -= U.upright * D.up;
  // (going down stairs: weight back, knees bent)
  const SD = BODY_DYN.stairs, down = c.stairOn === 'down' && Y && Y.grounded && !c.prone ? 1 : 0;
  D.sd = (D.sd ?? 0) + (down - (D.sd ?? 0)) * (1 - Math.exp(-SD.ease * dt));
  tp -= SD.back * D.sd; td += SD.knee * D.sd;
  // the lean and the knees: damped springs towards what the dash asks (0 otherwise)
  D.vp += ((tp - D.pitch) * S.k - D.vp * S.c) * dt; D.pitch = THREE.MathUtils.clamp(D.pitch + D.vp * dt, -S.max, S.max);
  D.vr += ((tr - D.roll) * S.k - D.vr * S.c) * dt; D.roll = THREE.MathUtils.clamp(D.roll + D.vr * dt, -S.max, S.max);
  D.vd += ((td - D.drop) * R.k - D.vd * R.c) * dt; D.drop = THREE.MathUtils.clamp(D.drop + D.vd * dt, -0.05, R.max);
  if (D.armsT > 0) D.armsT -= dt; else D.arms = Math.max(0, D.arms - dt * 2.5);
  if ((D.drop < 1e-4 && Math.abs(D.shift) < 1e-4 && Math.abs(D.yaw) < 1e-4) || c.prone || c.rollPose || c.climbPose) return;
  const hips = c.bones.Hips;
  if (!hips) return;
  // (the hips open to the side it's going: turning right is - about up; the chest back the other way, over two bones)
  if (Math.abs(D.yaw) > 1e-4) {
    turn(hips, _up, -D.yaw);
    turn(c.bones.Spine1 ?? c.bones.Spine, _up, D.yaw * 0.5); turn(c.bones.Spine2 ?? c.bones.Spine1, _up, D.yaw * 0.5);
  }
  c.model.updateMatrixWorld(true);
  const h = hips.getWorldPosition(_v), sc = c.root.scale?.y ?? 1;
  h.y -= Math.max(0, D.drop) * sc;
  h.x += -fz * D.shift * sc; h.z += fx * D.shift * sc; // (to the body's right: + the way it goes)
  hips.parent.worldToLocal(h);
  hips.position.copy(h);
  c.model.updateMatrixWorld(true);
}

// The upper body's lean (after the posture passes, before the aim).
export function dynUpper(c, D) {
  if (c.prone || c.rollPose || c.climbPose || c.skyPose >= 1) return;
  const B = c.bones;
  const ry = c.root.rotation.y, fx = Math.sin(ry), fz = Math.cos(ry);
  const side = _ax.set(fz, 0, -fx), fwd = _ax2.set(fx, 0, fz); // (turning about `side` + leans forward; about `fwd` + leans right)
  if (Math.abs(D.pitch) + Math.abs(D.roll) > 1e-4) {
    for (const [n, s] of SPINE) { turn(B[n], side, D.pitch * s); turn(B[n], fwd, D.roll * s); }
    turn(B.Head, side, -D.pitch * BODY_DYN.head); turn(B.Head, fwd, -D.roll * BODY_DYN.head);
  }
  if ((D.sd ?? 0) > 0.01) turn(B.Head, side, BODY_DYN.stairs.look * D.sd); // (down the stairs: looking at the steps)
  c.model.updateMatrixWorld(true);
}

// With nothing in the hands, the arms out from the sides for balance (after the arms' own passes, which would put
// them back; a gun in the hands keeps them on it).
export function dynArms(c, D) {
  const arms = Math.max(D.arms, (D.sd ?? 0) * BODY_DYN.stairs.arms);
  if (arms < 0.01 || !(c.holstered || c.rifleGone) || c.prone || c.rollPose || c.climbPose) return;
  const B = c.bones, ry = c.root.rotation.y, fwd = _ax2.set(Math.sin(ry), 0, Math.cos(ry));
  turn(B.LeftArm, fwd, arms); turn(B.RightArm, fwd, -arms);
  turn(B.LeftForeArm, fwd, arms * 0.3); turn(B.RightForeArm, fwd, -arms * 0.3);
  c.model.updateMatrixWorld(true);
}
