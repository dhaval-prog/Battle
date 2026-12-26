// The action layer: the body made to look ready for a fight, over the clips (Character.update calls these).
//  - clipBoost (right after the clips are posed, before the foot IK): the run's and the sprint's bounce made
//    bigger (BOOST.bob: the hips' rise and fall about their average, so the feet stay planted and the knees
//    take it), and the shoulders' counter-swing and free arms' swing with them (BOOST.swing).
//  - readyBody (before the foot IK, the aim and the spine's own layers): standing still with a gun, a combat
//    stance: hips down (the knees bent, the foot IK keeping the feet down), the chest forward over the toes,
//    the weight shifting slowly from foot to foot (READY); walking with a gun, the tactical walk: lower, leaning
//    in (TACTICAL); and the body leaning into its speed (LEAN: a little at a walk, most on the sprint).
//    Starting off, a push-off (the hips dip, the chest goes forward), and pulling up from a run, a skid (lower
//    still, leaning back) then a settle (START_STOP: a spring kicked by speed changes).
//  - scan (after the aim and the head's look): standing still and not aiming, a glance round every few seconds
//    (READY.scan): the head and neck turn to one side, hold, and come back.
//  - gunSway (before the left hand's grip, so the hand follows): the gun in the hands lagging behind a fast turn
//    and bouncing with the steps (GUN_SWAY: springs driven by the body's turn and the chest's movement), less
//    while aiming.
// All of it eased in and out by weight, and none of it lying down, rolling, climbing, in the air from the plane,
// in cover or sliding.
import * as THREE from 'three';

// (bob: below 0 the clip's bounce is made smaller: the run travels forward rather than springing up and down)
export const BOOST = { bob: -0.35, swing: 0.3, armSwing: 0.55, avg: 0.35 };
export const READY = { drop: 0.06, lean: 0.12, shift: 0.022, shiftRate: 0.55, scan: { every: [3.5, 6.5], angle: 0.42, turn: 0.35, hold: 0.7 } };
export const TACTICAL = { drop: 0.045, lean: 0.07 };
export const LEAN = { max: 0.3, top: 6.6, pow: 1.2 }; // (about 10° on the run, 17° on the sprint)
export const START_STOP = { startDip: 0.5, startLean: 1.2, stopFrom: 3, stopShare: 0.45, stopDip: 0.9, stopLean: -2.2, k: 120, c: 13, maxDip: 0.09, maxLean: 0.2 };
export const GUN_SWAY = { turn: 0.045, max: 0.12, stiff: 110, damp: 12, step: 0.012, aim: 0.25 };

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _q2i = new THREE.Quaternion();
const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function rotateWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q2);
  const inv = _q2i.copy(_q2).invert(); // (no new object each call)
  bone.quaternion.premultiply(inv.multiply(q).multiply(_q2));
  bone.updateMatrixWorld(true);
}
const SPINE = [['Spine', 0.3], ['Spine1', 0.4], ['Spine2', 0.3]];

export function newActionState() {
  return { avg: {}, hipsAvg: null, at: null, by: new THREE.Vector3(), w: 0, idle: 0, walk: 0, t: 0, scanT: 4, scanK: 0, scanDir: 1, scanPhase: 0,
    dip: 0, dipV: 0, lean: 0, leanV: 0, spPrev: 0, still: 0, fast: 0, sway: { y: 0, vy: 0, x: 0, vx: 0, last: null } };
}

// Can the layer show at all (0..1 target): on the ground, on its feet, nothing else holding the body.
function free(c) {
  return !c.lite && !c.prone && !c.rollPose && !c.climbPose && !(c.skyPose >= 0.5) && !c._rag && !c.coverWall
    && (c._slideW ?? 0) < 0.05 && (c._lowRun ?? 0) < 0.05 && !/^death|^roll|^dive|^land|jump|fall|^hang|^zip|^climb/.test(c.currentName ?? '');
}

// The run's and sprint's bounce and swing made bigger: each bone's pose pushed further from its own average
// over the last moment (so the clip's own rhythm, only more of it).
export function clipBoost(c, A, dt) {
  const B = c.bones, hips = B.Hips;
  if (!hips || dt <= 0) return;
  const run = c._clipW(/^run_|^sprint_/), k = run * A.w;
  const ease = 1 - Math.exp(-dt / BOOST.avg);
  // the hips' height (in its parent's space: the clip's units)
  if (!A.hipsAvg) A.hipsAvg = hips.position.y;
  A.hipsAvg += (hips.position.y - A.hipsAvg) * ease;
  if (k > 0.01) hips.position.y = A.hipsAvg + (hips.position.y - A.hipsAvg) * (1 + BOOST.bob * k);
  const armsFree = c.holstered || c.rifleGone;
  for (const n of ['Spine1', 'Spine2', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm']) {
    const b = B[n];
    if (!b) continue;
    const avg = (A.avg[n] ??= b.quaternion.clone());
    avg.slerp(b.quaternion, ease);
    const arm = n.includes('Arm');
    if (arm && !armsFree) continue; // (holding a gun: the hands stay on it)
    const kk = k * (arm ? BOOST.armSwing : BOOST.swing);
    if (kk > 0.005) b.quaternion.copy(_q.copy(avg).slerp(b.quaternion, 1 + kk));
  }
}

// The stance, the tactical walk, the lean into speed, the push-off and the skid.
export function readyBody(c, A, dt) {
  const B = c.bones, hips = B.Hips;
  if (!hips || dt <= 0) return;
  if (A.at && hips.position.equals(A.at)) hips.position.sub(A.by); // (last frame's, if no clip set the hips since)
  A.at = null;
  A.w = damp(A.w, free(c) && c.constructor.action !== false ? 1 : 0, 8, dt);
  A.t += dt;
  const gun = !c.holstered && !c.rifleGone;
  const sp = Math.hypot(c._mo.v.x, c._mo.v.z);
  A.idle = damp(A.idle, gun && sp < 0.4 && /^idle(_aiming)?$/.test(c.currentName ?? '') ? 1 : 0, 4, dt);
  A.walk = damp(A.walk, gun && c._clipW(/^walk_(?!crouch)|^strafe_aim/) > 0.5 ? 1 : 0, 5, dt);
  // starts and stops: a spring kicked when the speed takes off from still, or drops away from a run
  if (sp > 1 && A.still > 0.25) { A.dipV -= START_STOP.startDip; A.leanV += START_STOP.startLean; A.still = 0; }
  A.block = Math.max(0, (A.block ?? 0) - dt);
  if (A.block <= 0 && A.fast > START_STOP.stopFrom && sp < A.fast * START_STOP.stopShare) { A.block = 0.6; A.dipV -= START_STOP.stopDip * Math.min(1.4, A.fast / 5); A.leanV += START_STOP.stopLean * Math.min(1.4, A.fast / 5); A.fast = 0; }
  A.still = sp < 0.3 ? A.still + dt : 0;
  A.fast = Math.max(A.fast * Math.exp(-1.5 * dt), sp);
  A.dipV += (-A.dip * START_STOP.k - A.dipV * START_STOP.c) * dt; A.dip = THREE.MathUtils.clamp(A.dip + A.dipV * dt, -START_STOP.maxDip, START_STOP.maxDip);
  A.leanV += (-A.lean * START_STOP.k - A.leanV * START_STOP.c) * dt; A.lean = THREE.MathUtils.clamp(A.lean + A.leanV * dt, -START_STOP.maxLean, START_STOP.maxLean);
  if (A.w < 0.01) return;
  const W = A.w;
  // how low the hips go, how far the chest leans forward (radians), and the weight's shift to the side
  const drop = (READY.drop * A.idle + TACTICAL.drop * A.walk * (1 - A.idle) - A.dip) * W;
  const speedLean = LEAN.max * Math.min(1, sp / LEAN.top) ** LEAN.pow;
  const lean = (READY.lean * A.idle + TACTICAL.lean * A.walk + speedLean + A.lean) * W;
  const shift = Math.sin(A.t * READY.shiftRate * Math.PI * 2) * READY.shift * A.idle * W;
  const ry = c.root.rotation.y, right = _w.set(Math.cos(ry), 0, -Math.sin(ry));
  if (Math.abs(drop) > 1e-4 || Math.abs(shift) > 1e-4) {
    c.model.updateMatrixWorld(true);
    const before = _v.copy(hips.position), h = hips.getWorldPosition(new THREE.Vector3());
    h.y -= drop; h.addScaledVector(right, shift);
    hips.parent.worldToLocal(h);
    hips.position.copy(h);
    A.by.subVectors(h, before);
    A.at = (A.at0 ??= new THREE.Vector3()).copy(h);
  }
  if (Math.abs(lean) > 1e-4) {
    c.model.updateMatrixWorld(true);
    for (const [n, share] of SPINE) if (B[n]) rotateWorld(B[n], _q.setFromAxisAngle(right, lean * share));
    // (the head held level against it, mostly: eyes on the way ahead)
    if (B.Head) rotateWorld(B.Head, _q.setFromAxisAngle(right, -lean * 0.6));
  }
  c.model.updateMatrixWorld(true);
}

// Pulled up from a run (the controller's skid to a stop): the body drops and leans back at once.
export function stopKick(A, speed) {
  const k = Math.min(1.4, speed / 5);
  A.dipV -= START_STOP.stopDip * k; A.leanV += START_STOP.stopLean * k; A.fast = 0; A.block = 0.6;
}

// Standing still and not aiming: a glance round now and then.
export function scan(c, A, dt, aiming) {
  const S = READY.scan, B = c.bones;
  const on = A.idle > 0.5 && !aiming && A.w > 0.5;
  if (!on) { A.scanT = Math.max(A.scanT, 1.5); A.scanK = damp(A.scanK, 0, 6, dt); }
  else {
    A.scanT -= dt;
    if (A.scanT <= 0 && A.scanPhase === 0) { A.scanPhase = 1; A.scanDir = Math.random() < 0.5 ? -1 : 1; A.scanHold = S.hold; }
    if (A.scanPhase === 1) { A.scanK = Math.min(1, A.scanK + dt / S.turn); if (A.scanK >= 1 && (A.scanHold -= dt) <= 0) A.scanPhase = 2; }
    else if (A.scanPhase === 2) { A.scanK = Math.max(0, A.scanK - dt / S.turn); if (A.scanK <= 0) { A.scanPhase = 0; A.scanT = S.every[0] + Math.random() * (S.every[1] - S.every[0]); } }
  }
  const k = A.scanK * A.scanK * (3 - 2 * A.scanK);
  if (k < 0.01 || !B.Head) return;
  const a = S.angle * A.scanDir * k * A.w;
  for (const [n, share] of [['Neck', 0.4], ['Head', 0.6]]) if (B[n]) rotateWorld(B[n], _q.setFromAxisAngle(_v.set(0, 1, 0), a * share));
  c.model.updateMatrixWorld(true);
}

// The gun in the hands lagging behind a turn and bouncing with the steps: the right hand turned a little (the
// left hand's grip, after this, follows the gun).
export function gunSway(c, A, dt, aimW) {
  const S = A.sway, hand = c.bones.RightHand;
  if (!hand || dt <= 0 || c.rifleHand !== 'right' || c.holstered || c.rifleGone) { S.last = null; S.x = S.y = S.vx = S.vy = 0; return; }
  const ry = c.root.rotation.y;
  const turn = S.last === null ? 0 : wrap(ry - S.last) / dt;
  S.last = ry;
  const chest = c._sw ? c._sw.a : null; // (the chest's acceleration, from _updateSway)
  const up = chest ? THREE.MathUtils.clamp(chest.y, -40, 40) : 0;
  S.vy += (-turn * GUN_SWAY.turn * GUN_SWAY.stiff - S.y * GUN_SWAY.stiff - S.vy * GUN_SWAY.damp) * dt;
  S.vx += (up * GUN_SWAY.step * GUN_SWAY.stiff - S.x * GUN_SWAY.stiff - S.vx * GUN_SWAY.damp) * dt;
  S.y = THREE.MathUtils.clamp(S.y + S.vy * dt, -GUN_SWAY.max, GUN_SWAY.max);
  S.x = THREE.MathUtils.clamp(S.x + S.vx * dt, -GUN_SWAY.max, GUN_SWAY.max);
  const k = A.w * (1 - (1 - GUN_SWAY.aim) * aimW);
  if (k < 0.01 || Math.abs(S.x) + Math.abs(S.y) < 1e-4) return;
  rotateWorld(hand, _q.setFromAxisAngle(_v.set(0, 1, 0), S.y * k));
  const rr = _w.set(Math.cos(ry), 0, -Math.sin(ry));
  rotateWorld(hand, _q.setFromAxisAngle(rr, S.x * k));
  c.model.updateMatrixWorld(true);
}
