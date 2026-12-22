// Head, neck and shoulders that move as a real body's do, with a gun or without (player/character.js calls
// these each frame, full detail only).
//  - Steady head (steadyHead, HEAD_STEADY): a person's head keeps level while the body bobs and rocks under
//    it with each step (it's how the eyes stay on what they look at). The head's nod and tilt from the clip are
//    split into slow (a crouch, a lean: kept) and quick (each step's rock: mostly taken out), measured in the
//    body's own frame, so turning the body or the camera is never held back. Neck and head share it.
//  - Shoulders (shoulders, SHOULDER): the collarbones follow the arms. Raising an arm past about 40°, the
//    shoulder rises with it (about a third as much: the shoulder blade turns as the arm goes up). Reaching
//    forward (both hands on a gun, a runner's swing), it comes forward. Breathing lifts both a little, more
//    when out of breath. A shot pushes the gun shoulder back and the head flinches a touch.
//    The arm is turned back by as much as its collarbone turned, so it points where the clip (and the aim)
//    has it: only its root moves, a centimetre or two. Then the aim and the left hand's IK are worked out
//    on that, as before.
import * as THREE from 'three';

export const HEAD_STEADY = { slow: 3, keep: 0.4, max: 0.14, neck: 0.35 };
export const SHOULDER = { from: 0.7, lift: 0.33, liftMax: 0.3, fwd: 0.16, breath: 1.4, kick: 0.09, flinch: 0.035, rate: 14 };

const UP = new THREE.Vector3(0, 1, 0);
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3(), _v5 = new THREE.Vector3(), _v6 = new THREE.Vector3();

function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q3);
  bone.quaternion.premultiply(_q2.copy(_q3).invert().multiply(q).multiply(_q3));
  bone.updateMatrixWorld(true);
}

// state: { q: Quaternion | null } kept by the character. root: the body's root (its own frame).
export function steadyHead(state, B, root, dt, weight, more = 0) {
  const head = B.Head;
  if (!head || dt <= 0) return;
  // the head's turn in the body's frame
  const rootQ = root.getWorldQuaternion(_q1).invert();
  const cur = head.getWorldQuaternion(new THREE.Quaternion()).premultiply(rootQ);
  if (!state.q || weight <= 0.001) { state.q = cur.clone(); return; }
  state.q.slerp(cur, 1 - Math.exp(-HEAD_STEADY.slow * dt));
  // what the quick part turned it (slow -> now), taken out but for `keep` of it; nod and tilt only (no turn)
  const d = _q2.copy(state.q).multiply(cur.clone().invert()); // now -> slow, in the body's frame
  if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
  const s = Math.sqrt(1 - Math.min(1, d.w * d.w));
  if (s < 1e-6) return;
  const axis = _v1.set(d.x / s, d.y / s, d.z / s);
  let ang = 2 * Math.acos(Math.min(1, d.w));
  axis.y = 0; // (about the body's up: a turn, left as it is)
  const flat = axis.length();
  if (flat < 1e-4) return;
  ang = Math.min(HEAD_STEADY.max + 0.08 * more, ang * flat * (1 - HEAD_STEADY.keep * (1 - 0.6 * more)) * weight); // (more: a sprint's head held steadier still)
  axis.divideScalar(flat).applyQuaternion(root.getWorldQuaternion(_q1)); // into the world
  if (B.Neck) rotateWorld(B.Neck, _q1.setFromAxisAngle(axis, ang * HEAD_STEADY.neck));
  rotateWorld(head, _q1.setFromAxisAngle(axis, ang * (1 - HEAD_STEADY.neck)));
}

// state: { L: 0, R: 0 lift; Lf, Rf forward (eased) }. kick: the gun's recoil now (0..1.4), breath: -1..1,
// heavy: 0..1 (out of breath).
export function shoulders(state, B, side0, dt, weight, kick, breath, heavy) {
  const chestL = B.LeftShoulder, chestR = B.RightShoulder;
  if (!chestL || !chestR || !B.Neck || !B.Spine2 || weight <= 0.001) return;
  // the chest's frame: up (to the neck), right (shoulder to shoulder), forward
  const pL = chestL.getWorldPosition(_v1), pR = chestR.getWorldPosition(_v2);
  const right = _v3.subVectors(pR, pL).normalize();
  const up = _v4.subVectors(B.Neck.getWorldPosition(_v4), B.Spine2.getWorldPosition(_v5));
  up.addScaledVector(right, -up.dot(right)).normalize();
  const fwd = _v5.crossVectors(right, up).normalize();
  if (side0 && fwd.dot(side0) < 0) fwd.negate(); // (side0: the body's forward, to settle which way is front)
  const k = 1 - Math.exp(-SHOULDER.rate * dt);
  for (const [s, clav, arm, fore, sg] of [['L', chestL, B.LeftArm, B.LeftForeArm, -1], ['R', chestR, B.RightArm, B.RightForeArm, 1]]) {
    if (!arm || !fore) continue;
    const a = _v6.subVectors(fore.getWorldPosition(_v6), arm.getWorldPosition(_v1)).normalize();
    // how high the arm is raised (0 hanging down), and how far forward it reaches
    const raised = Math.acos(THREE.MathUtils.clamp(-a.dot(up), -1, 1));
    let lift = THREE.MathUtils.clamp((raised - SHOULDER.from) * SHOULDER.lift, 0, SHOULDER.liftMax);
    lift += breath * (0.012 + 0.03 * heavy) * SHOULDER.breath;
    let forward = Math.max(0, a.dot(fwd)) * SHOULDER.fwd * Math.min(1, raised / 1.2);
    if (s === 'R') forward -= kick * SHOULDER.kick; // (the gun's kick into the shoulder)
    else forward -= kick * SHOULDER.kick * 0.3;
    state[s] += (lift - state[s]) * k;
    state[s + 'f'] += (forward - state[s + 'f']) * k;
    const lat = _v1.copy(right).multiplyScalar(sg); // out along this collarbone
    // up: the collarbone's end towards up; forward: towards forward. Then the arm turned back by as much.
    const qUp = _q1.setFromAxisAngle(_v2.crossVectors(lat, up).normalize(), state[s] * weight);
    const qF = new THREE.Quaternion().setFromAxisAngle(_v2.crossVectors(lat, fwd).normalize(), state[s + 'f'] * weight);
    const q = qF.multiply(qUp);
    rotateWorld(clav, q);
    rotateWorld(arm, q.invert());
  }
  // the flinch: the head back a touch on a shot
  if (B.Head && kick > 0.01) rotateWorld(B.Head, _q1.setFromAxisAngle(right, -kick * SHOULDER.flinch * weight));
}
