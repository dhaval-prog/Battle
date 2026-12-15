// How the shoulder rocket launcher is held (each frame, after the body's pose and the left hand's grip:
// player/character.js update). The other guns sit in the right hand with the left on the front grip; the launcher
// is held its own way, by moving the model and then reaching both hands to it: the tube rests on the right
// shoulder, along the aim, the head beside it; the right hand on the pistol grip, the left on the front grip.
// Reloading, the tube tips down off the shoulder and the left hand pushes a new rocket into the front. Its
// warhead shows only while it is loaded (c.heldLoaded). The gun's marks follow: the muzzle (the launcher's mouth)
// and the eye (behind its sight), kept in the gun's own frame (userData.eye).
import * as THREE from 'three';

export const HELD_KINDS = { rocket: true };

const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const bump = (p, a, m, b) => (p <= a || p >= b ? 0 : p < m ? ease((p - a) / (m - a)) : 1 - ease((p - m) / (b - m)));
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const _p = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _e = new THREE.Vector3();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _s = new THREE.Vector3();
const wp = (o, out) => o.getWorldPosition(out);

function aimBone(bone, child, dir) {
  bone.updateMatrixWorld(true);
  const cur = wp(child, _a).sub(wp(bone, _b)).normalize();
  _q.setFromUnitVectors(cur, _c.copy(dir).normalize());
  bone.parent.getWorldQuaternion(_q2);
  const bw = bone.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(_q2.invert().multiply(_q.multiply(bw)));
  bone.updateMatrixWorld(true);
}
// Two-bone reach: the hand to `hand` (world), the elbow bent toward `hint`.
function reach(B, side, hand, hint) {
  const arm = B[side + 'Arm'], fore = B[side + 'ForeArm'], h = B[side + 'Hand'];
  if (!arm || !fore || !h) return;
  const sh = wp(arm, new THREE.Vector3()), el0 = wp(fore, new THREE.Vector3());
  const ua = el0.distanceTo(sh), fa = wp(h, _e).distanceTo(el0);
  const d = hand.clone().sub(sh), dl = Math.max(0.05, Math.min(d.length(), ua + fa - 0.002)), dn = d.normalize();
  const a = (ua * ua + dl * dl - fa * fa) / (2 * dl), hg = Math.sqrt(Math.max(0, ua * ua - a * a));
  const hn = hint.clone().sub(dn.clone().multiplyScalar(hint.dot(dn))).normalize();
  const el = sh.clone().addScaledVector(dn, a).addScaledVector(hn, hg);
  aimBone(arm, fore, el.sub(sh));
  aimBone(fore, h, _e.copy(hand).sub(wp(fore, _a)));
}
// The model `body` (a child of the gun) placed at a world matrix.
function placeAt(gun, body, world) {
  gun.updateMatrixWorld(true);
  _m2.copy(gun.matrixWorld).invert().multiply(world);
  _m2.decompose(body.position, body.quaternion, _s);
}
function eyeAt(gun, world) { gun.userData.eye = gun.worldToLocal(world.clone()); }

// The launcher on the shoulder: S, the point of the gun (its frame) that rests on the shoulder.
// turn: the share of the gap between where the chest faces and the aim that the chest turns (Spine1, Spine2),
// so with the aim off to one side (looking round before the legs follow) the shoulders square to it and the
// tube stays on the right shoulder in front of the body, not swung across the face pulling the right arm with
// it. grip: how the right hand holds the pistol grip (gun frame: x right, y up, z forward): fingers forward and
// down round it, the palm against its left side, the thumb up.
const ROCKET = { S: new THREE.Vector3(0.0, 0.055, -0.12), up: 0.075, turn: [0.45, 0.45], maxTurn: 1.2, gripFingers: new THREE.Vector3(-0.15, -0.75, 0.65), gripPalm: new THREE.Vector3(-1, 0, 0) };
const SPINES = ['Spine1', 'Spine2'];
function turnWorld(bone, q) {
  bone.parent.getWorldQuaternion(_q2);
  const inv = _q2.clone().invert();
  bone.quaternion.premultiply(inv.multiply(q).multiply(_q2));
  bone.updateMatrixWorld(true);
}
// A right hand's bone-local frame (fingers, thumb, palm), inverted: hand world turn = wanted frame * this.
function handFrame(c) {
  if (c._rkHand !== undefined) return c._rkHand;
  const m = c.bones.RightHandMiddle1, t = c.bones.RightHandThumb1;
  if (!m || !t) return (c._rkHand = null);
  const f = m.position.clone().normalize(), th = t.position.clone().addScaledVector(f, -t.position.dot(f) / f.lengthSq()).normalize();
  const n = new THREE.Vector3().crossVectors(f, th).negate(); // (the palm's way, a right hand)
  return (c._rkHand = new THREE.Matrix4().makeBasis(f, th, n).transpose());
}

export function heldPose(c, dt) {
  const gun = c.rifle, kind = gun?.userData.gun;
  // (the other gun, on the back: in its plain pose)
  const back = c.backGun;
  if (back && HELD_KINDS[back.userData.gun]) { const b = back.getObjectByName('body'); b.position.set(0, 0, 0); b.quaternion.identity(); }
  if (gun) gun.userData.aimDir = null;
  if (!HELD_KINDS[kind] || c.rifleHand !== 'right' || c.rifleGone || !gun.visible) return;
  const B = c.bones, body = gun.getObjectByName('body');
  // The aim: the way the gun points as the body holds it (the aim, the recoil, the clips). (Its frame then
  // follows the hands as they are moved here, so the aim is kept in userData.aimDir: Character.sightDir.)
  gun.updateWorldMatrix(true, true);
  _f.set(0, 0, 1).transformDirection(gun.matrixWorld);
  gun.userData.aimDir = (gun.userData._aim ??= new THREE.Vector3()).copy(_f);
  _r.crossVectors(_f, _up).normalize();
  _u.crossVectors(_r, _f).normalize();
  const reload = c.heldReload ?? null;
  if (kind === 'rocket') {
    const p = reload ?? 0, tip = bump(p, 0.05, 0.3, 0.9);
    // The chest turned toward the aim (about the world's up).
    if (B.Spine2) {
      const chest = _a.set(0, 0, 1).transformDirection(B.Spine2.matrixWorld);
      let d = Math.atan2(_f.x, _f.z) - Math.atan2(chest.x, chest.z);
      d = Math.atan2(Math.sin(d), Math.cos(d));
      d = Math.max(-ROCKET.maxTurn, Math.min(ROCKET.maxTurn, d)) * (1 - 0.7 * tip);
      if (Math.abs(d) > 0.01) SPINES.forEach((n, i) => { if (B[n]) turnWorld(B[n], _q.setFromAxisAngle(_up, d * ROCKET.turn[i])); });
    }
    // Reloading: the tube comes off the shoulder, its mouth down and toward the left hand.
    const f = _a.copy(_f).applyAxisAngle(_r, -0.75 * tip).normalize();
    const r = _b.crossVectors(f, _up).normalize(), u = _c.crossVectors(r, f).normalize();
    const sh = wp(B.RightArm ?? B.RightShoulder, _p).addScaledVector(_up, ROCKET.up).addScaledVector(r, -0.03 - 0.1 * tip).addScaledVector(f, 0.12 * tip);
    _m.makeBasis(r, u, f);
    const o = sh.clone().sub(ROCKET.S.clone().applyMatrix4(_m));
    _m.setPosition(o);
    const world = _m.clone();
    const gripR = body.getObjectByName('gripR') ? new THREE.Vector3(0, 0.03, 0) : new THREE.Vector3(0, 0.03, 0);
    const mouth = new THREE.Vector3(0, 0.13, 0.75);
    const handR = gripR.applyMatrix4(world), handF = new THREE.Vector3(0, 0.05, 0.29).applyMatrix4(world);
    const load = bump(p, 0.25, 0.45, 0.75), handL = handF.clone().lerp(mouth.applyMatrix4(world).addScaledVector(f, 0.15), load);
    reach(B, 'Right', handR, _e.copy(_up).negate().addScaledVector(r, 0.8));
    reach(B, 'Left', handL, _e.copy(_up).negate().addScaledVector(r, -0.6));
    // The right hand's turn: gripping the pistol grip (the reach set only where it is).
    const hf = handFrame(c), h = B.RightHand;
    if (hf && h) {
      const F = ROCKET.gripFingers.clone().transformDirection(world), Pm = ROCKET.gripPalm.clone().transformDirection(world);
      F.normalize(); Pm.addScaledVector(F, -Pm.dot(F)).normalize();
      const T = new THREE.Vector3().crossVectors(F, Pm); // (thumb: palm = -(fingers x thumb))
      const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(F, T, Pm).multiply(hf));
      h.parent.getWorldQuaternion(_q2);
      h.quaternion.copy(_q2.invert().multiply(want));
      h.updateMatrixWorld(true);
    }
    placeAt(gun, body, world);
    const loaded = c.heldLoaded !== false && !(reload !== null && p < 0.55);
    for (const n of ['warhead', 'warhead2']) { const w = body.getObjectByName(n); if (w) w.visible = loaded; }
    eyeAt(gun, new THREE.Vector3(-0.12, 0.26, -0.06).applyMatrix4(world)); // (above the tube's side: the tube low in the view)
    return;
  }
}
