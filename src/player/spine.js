// The waist and the spine moving as a real body's do, with a gun or without (player/character.js calls this each
// frame, full detail only, after the aim, so it keeps off the gun while aiming).
//  - Turning (SPINE.turn): a person turns top down: the eyes and head first, then the shoulders, then the hips
//    (the legs still planted). The spine twists into a quick turn, the chest most, each of its three bones on
//    its own spring (the higher, the quicker), so the twist runs up it and settles back with a little
//    overshoot when the turn stops. Not while aiming: there the aim turns the spine itself.
//  - Slopes (SPINE.slope): walking or running uphill the body leans into it, downhill back against it, by
//    part of the slope under it along the way it goes (from the ground ahead and behind); standing still on
//    a slope, only a little.
//  - Landing (SPINE.land): the landing's give runs up the spine: the low back first, the upper back a moment
//    later (with the bend already in the middle of the spine, _settle).
import * as THREE from 'three';

export const SPINE = {
  turn: { gain: 0.05, max: 0.22, share: [0.25, 0.35, 0.4], k: [70, 100, 140], zeta: 0.55 },
  slope: { lean: 0.45, still: 0.25, max: 0.2, ahead: 0.6, rate: 4 },
  land: { low: 0.2, high: 0.3, lag: 10 },
};
const NAMES = ['Spine', 'Spine1', 'Spine2'];
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();

function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.premultiply(_q2.copy(_q3).invert().multiply(q).multiply(_q3));
  bone.updateMatrixWorld(true);
}
// a bone's own length, turned to point up: the axis it twists about
function axisOf(bone, out) {
  out.set(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(_q1));
  return out.y < 0 ? out.negate() : out;
}

export function newSpineState() { return { yaw: null, tw: [0, 0, 0], tv: [0, 0, 0], lean: 0, land2: 0 }; }

// o: { dt, root (the body's root), B (bones), free (0..1: standing, walking, running: not lying, rolling,
// climbing, falling), aim (0..1: how much the aim holds the chest), vel (Vector3: the body's speed, eased),
// ground (x, z, top) -> height | null, onGround (0..1), land (the landing spring, _settle's) }
export function spine(S, o) {
  const { dt, root, B } = o;
  if (dt <= 0 || !B.Spine) return;
  // the turn: from how fast the body's facing changes
  const yaw = root.rotation.y;
  let rate = 0;
  if (S.yaw !== null) rate = Math.atan2(Math.sin(yaw - S.yaw), Math.cos(yaw - S.yaw)) / dt;
  S.yaw = yaw;
  if (Math.abs(rate) > 20) rate = 0; // (put facing another way: not a turn)
  const T = SPINE.turn;
  const want = THREE.MathUtils.clamp(rate * T.gain, -T.max, T.max) * o.free * (1 - o.aim);
  for (let i = 0; i < 3; i++) {
    const k = T.k[i], c = 2 * T.zeta * Math.sqrt(k);
    // implicit (steady at any frame rate)
    S.tv[i] = (S.tv[i] + (want * T.share[i] - S.tw[i]) * k * dt) / (1 + c * dt + k * dt * dt);
    S.tw[i] += S.tv[i] * dt;
  }
  // the slope along the way it goes
  const sp = Math.hypot(o.vel.x, o.vel.z);
  let target = 0;
  if (o.ground && o.onGround > 0.01) {
    const p = root.position, ry = yaw;
    // which way: where it's going when moving, else where it faces
    const dx = sp > 0.4 ? o.vel.x / sp : Math.sin(ry), dz = sp > 0.4 ? o.vel.z / sp : Math.cos(ry);
    const a = SPINE.slope.ahead, top = p.y + 0.8;
    const hA = o.ground(p.x + dx * a, p.z + dz * a, top), hB = o.ground(p.x - dx * a, p.z - dz * a, top);
    if (Number.isFinite(hA) && Number.isFinite(hB) && Math.abs(hA - hB) < a * 1.6) { // (a step or a ledge: not a slope)
      const up = Math.atan((hA - hB) / (2 * a)); // + uphill the way it goes
      // facing: + leans forward. Moving backwards uphill (the way it goes) leans back, into it.
      const facing = sp > 0.4 ? Math.sign(dx * Math.sin(ry) + dz * Math.cos(ry)) || 1 : 1;
      const share = sp > 0.4 ? SPINE.slope.lean * Math.min(1, sp / 2) + SPINE.slope.still * (1 - Math.min(1, sp / 2)) : SPINE.slope.still;
      target = THREE.MathUtils.clamp(up * share * facing, -SPINE.slope.max, SPINE.slope.max) * o.onGround;
    }
  }
  S.lean += (target * o.free - S.lean) * (1 - Math.exp(-SPINE.slope.rate * dt));
  S.land2 += (o.land - S.land2) * (1 - Math.exp(-SPINE.land.lag * dt));
  const ry = yaw, right = _v2.set(Math.cos(ry), 0, -Math.sin(ry));
  for (let i = 0; i < 3; i++) {
    const b = B[NAMES[i]];
    if (!b) continue;
    if (Math.abs(S.tw[i]) > 1e-4) rotateWorld(b, _q1.setFromAxisAngle(axisOf(b, _v1), S.tw[i]));
    let pitch = S.lean * [0.3, 0.35, 0.35][i];
    if (i === 0) pitch -= o.land * SPINE.land.low * o.free;
    if (i === 2) pitch -= S.land2 * SPINE.land.high * o.free;
    if (Math.abs(pitch) > 1e-4) rotateWorld(b, _q1.setFromAxisAngle(right, pitch));
  }
}

// Posture (POSTURE): the clips' stance put closer to a real person's, with a gun or without (not while aiming:
// the aim holds the chest).
//  - Sprint: the clip leans the chest 30-34° forward the whole way; a sprinter at speed leans 10-15° (more only
//    speeding up: _momentum adds that). Some of it is taken back.
//  - Leaning sideways: the rifle clips tilt the body 8-18° to one side all along (walking, running, reloading
//    crouched); a person stays within about 5°. The steady part of the tilt (slow-averaged) is mostly taken out;
//    the step-by-step sway is kept.
//  - The chest swinging with the hips: in the rifle runs and walks the shoulders turn with the pelvis each step
//    (the chest and the gun wag ~21° side to side); a person's chest stays square to where they go and the hips
//    turn under it. The quick part of the chest's turn is mostly taken out (not the hands-empty run: its chest
//    already turns against its hips, as a person's).
//  - Reloading and throwing: the torso turns 37-45° in the clip; a person turns 10-20°. Half the turn from where
//    the chest was as it started is taken back.
export const POSTURE = { sprint: 0.38, tilt: { keep: 0.25, slow: 1.2, max: 0.3 }, wag: { keep: 0.4, slow: 2.5, max: 0.3 }, act: 0.5 };
const ACT = /reload|toss_grenade|throw_grenade/;

export function newPostureState() { return { tilt: null, wag: null, act: null, actName: null }; }

// o: { dt, root, B, free, aim, sprint (0..1: the sprint clips' share now), clip (the clip's name), moving, strafe (0..1) }
export function posture(P, o) {
  const { dt, root, B } = o;
  if (dt <= 0 || !B.Spine || !B.Neck || !B.Hips || !B.LeftArm || !B.RightArm) return;
  const w = o.free * (1 - o.aim);
  const ry = root.rotation.y, right = _v2.set(Math.cos(ry), 0, -Math.sin(ry)), fwd = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry));
  const share = (f) => { for (let i = 0; i < 3; i++) { const b = B[NAMES[i]]; if (b) f(b, [0.3, 0.35, 0.35][i]); } };
  // sprint lean, taken back
  if (o.sprint > 0.01 && w > 0.01) share((b, s) => rotateWorld(b, _q1.setFromAxisAngle(right, -POSTURE.sprint * o.sprint * w * s)));
  // sideways tilt: the hips-to-neck line's lean to the side, slow part mostly taken out
  const hp = B.Hips.getWorldPosition(new THREE.Vector3()), nk = B.Neck.getWorldPosition(new THREE.Vector3());
  const d = nk.sub(hp), tilt = Math.atan2(d.dot(right), d.y);
  const k = (r) => 1 - Math.exp(-r * dt);
  P.tilt = P.tilt === null ? tilt : P.tilt + (tilt - P.tilt) * k(POSTURE.tilt.slow);
  // (going sideways (o.strafe 0..1): the lean into the way it goes is kept, not taken out as a clip's slouch)
  const keep = POSTURE.tilt.keep + (1 - POSTURE.tilt.keep) * Math.min(1, o.strafe ?? 0) * 0.7;
  const tc = THREE.MathUtils.clamp(-P.tilt * (1 - keep), -POSTURE.tilt.max, POSTURE.tilt.max) * w;
  if (Math.abs(tc) > 1e-4) share((b, s) => rotateWorld(b, _q1.setFromAxisAngle(fwd, -tc * s))); // (against the tilt)
  // the chest's turn (the shoulders' line against the way the body faces): its quick part taken out, moving
  const l = B.LeftArm.getWorldPosition(new THREE.Vector3()), r = B.RightArm.getWorldPosition(new THREE.Vector3());
  const sl = r.sub(l); const yawC = Math.atan2(-sl.z, sl.x) - ry;
  const yc = Math.atan2(Math.sin(yawC), Math.cos(yawC)); // (only its changes count)
  P.wag = P.wag === null ? yc : P.wag + Math.atan2(Math.sin(yc - P.wag), Math.cos(yc - P.wag)) * k(POSTURE.wag.slow);
  const quick = Math.atan2(Math.sin(yc - P.wag), Math.cos(yc - P.wag));
  let turn = o.moving && o.clip !== 'run_empty' ? -quick * (1 - POSTURE.wag.keep) : 0;
  // reloading and throwing: half the turn from where the chest was as it started
  if (ACT.test(o.clip ?? '')) {
    if (P.actName !== o.clip) { P.actName = o.clip; P.act = yc; }
    turn += -Math.atan2(Math.sin(yc - P.act), Math.cos(yc - P.act)) * POSTURE.act;
  } else P.actName = null;
  turn = THREE.MathUtils.clamp(turn, -POSTURE.wag.max, POSTURE.wag.max) * w;
  if (Math.abs(turn) > 1e-4) for (const [n, s] of [['Spine1', 0.45], ['Spine2', 0.55]]) if (B[n]) rotateWorld(B[n], _q1.setFromAxisAngle(axisOf(B[n], _v1), turn * s));
}
