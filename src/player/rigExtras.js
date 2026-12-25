// The deeper rig some models carry (made in Blender: tools/rig-character.py, written in by tools/apply-rig.mjs;
// the Cyborg has it). Read from the armature's extras (`rig`, in three: userData.rig); a model without it is
// left to the older procedural ways (character.js _spreadTwist, _makeHairSprings).
//
//   makeRig(model, bones) -> rig or null       once, in the bind pose (character.js constructor)
//   rig.update(dt, { breath, pant, dead })      each frame, after the pose is final and before the spring bones
//
// What it drives:
//  - twist bones (two along each upper arm, forearm and thigh, skinned along it): each forearm's take the hand's
//    turn about the forearm (TWIST.wrist: a half near the middle, most near the wrist), so the wrist no longer
//    pinches; each upper arm's and thigh's take back the shoulder's / hip's turn about the bone (TWIST.root), so the
//    shoulder and the groin don't wring;
//  - corrective shapes (morph targets): an elbow or knee bent, an arm raised, a hip bent, each shape blended in by
//    how far its joint is (CORRECTIVE: 0 at rest, all of it at the angle it was made at), keeping the joint's volume;
//  - the hair's four tufts: spring bones (player/springBones.js Spring);
//  - the jaw: a little open with hard breathing, more in death;
//  - sockets (no skin; rig.socket(name)): a grip in each hand, the back, a holster on the right hip, the top of the
//    head, and a heel and a ball point under each foot (the feet are planted on the floor under those: foot IK).
import * as THREE from 'three';
import { Spring, SPRING } from './springBones.js';

export const TWIST = { wrist: [0.5, 0.85], root: [-0.7, -0.35] }; // shares of the twist each twist bone takes
export const CORRECTIVE = { ease: 18 }; // 1/s: how fast a shape follows its joint (a snap of the clip isn't a pop)
export const HAIR_TUFT = { ...SPRING.hair, k: 200, max: 0.35 }; // spiky, gelled hair: stiffer than loose hair
export const JAW = { rest: 0.015, pant: 0.09, dead: 0.28 }; // rad open

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3();
const P = 'mixamorig1';

// The angle (rad) of the turn q about axis a (unit, in q's frame): its twist part.
function twistAbout(q, a) {
  const p = q.x * a.x + q.y * a.y + q.z * a.z;
  if (Math.hypot(p, q.w) < 1e-6) return 0;
  let t = 2 * Math.atan2(p, q.w);
  if (t > Math.PI) t -= Math.PI * 2; else if (t < -Math.PI) t += Math.PI * 2;
  return t;
}

export function makeRig(model, bones) {
  let info = null;
  model.traverse((o) => { if (!info && o.userData?.rig) info = o.userData.rig; });
  if (!info) return null;
  const get = (n) => model.getObjectByName(n) ?? null;
  model.updateMatrixWorld(true);
  // twist: per segment, its bones, the axis (towards the child, in the segment's frame), what drives it
  const twists = [];
  for (const [seg, t] of Object.entries(info.twist ?? {})) {
    const s = get(seg), child = get(t.child), tw = t.bones.map(get);
    if (!s || !child || tw.some((b) => !b)) continue;
    const wrist = /ForeArm$/.test(seg);
    twists.push({ s, child, tw, axis: child.position.clone().normalize(), wrist, rest: (wrist ? child : s).quaternion.clone(), share: wrist ? TWIST.wrist : TWIST.root });
  }
  // corrective shapes: the meshes that have them, and each shape's joint
  // (looked for again now and then: the outlines and another look's limbs come and go)
  let meshes = [], since = 9;
  const findMeshes = () => { meshes = []; model.traverse((o) => { if (o.isSkinnedMesh && o.morphTargetDictionary && o.morphTargetInfluences) meshes.push(o); }); };
  const side = (n) => (n.endsWith('_L') ? 'Left' : 'Right');
  const corr = (info.corrective ?? []).map((c) => {
    const S = side(c.name), kind = c.name.split('_')[0];
    const chain = { elbow: ['Arm', 'ForeArm', 'Hand'], knee: ['UpLeg', 'Leg', 'Foot'], armUp: ['Arm', 'ForeArm'], hip: ['UpLeg', 'Leg'] }[kind];
    const B = chain?.map((n) => get(P + S + n));
    if (!B || B.some((b) => !b)) return null;
    return { name: c.name, kind, B, max: THREE.MathUtils.degToRad(c.deg), w: 0 };
  }).filter(Boolean);
  // the hair's springs: each tuft's tip out from the crown, as far again as the bone is from the head
  const head = bones.Head, springs = [];
  for (const n of info.hair ?? []) {
    const b = get(n);
    if (!b || !head) continue;
    const pw = b.getWorldPosition(new THREE.Vector3()), hw = head.getWorldPosition(new THREE.Vector3());
    const out = pw.clone().sub(hw), len = out.length(); out.y *= 0.3;
    const tipW = pw.clone().add(out.normalize().multiplyScalar(len));
    springs.push(new Spring(b, b.worldToLocal(tipW.clone()), HAIR_TUFT, -1));
  }
  const jaw = get(P + 'Jaw'), chest = get(P + 'Spine2');
  const sockets = {};
  for (const n of ['LeftHandGrip', 'RightHandGrip', 'BackSocket', 'HipHolster', 'HelmetSocket', 'LeftHeel', 'RightHeel', 'LeftBall', 'RightBall', 'LeftEye', 'RightEye']) { const b = get(P + n); if (b) sockets[n] = b; }
  const jawRest = jaw?.quaternion.clone();

  return {
    springs, sockets, twists, corr,
    socket: (n) => sockets[n] ?? null,
    update(dt, { breath = 0, pant = 0, dead = false } = {}) {
      // twist
      for (const t of twists) {
        const d = _q.copy(t.rest).invert().multiply((t.wrist ? t.child : t.s).quaternion);
        const ang = twistAbout(d, _a.copy(t.axis).applyQuaternion(_q2.copy(t.rest).invert()));
        t.tw.forEach((b, i) => b.quaternion.setFromAxisAngle(t.axis, ang * t.share[i]));
      }
      // jaw
      if (jaw) {
        const open = dead ? JAW.dead : JAW.rest + JAW.pant * pant * (0.5 + 0.5 * Math.sin(breath));
        jaw.quaternion.copy(jawRest).multiply(_q.setFromAxisAngle(_a.set(1, 0, 0), open));
      }
      // corrective shapes, by each joint's angle in the pose as it is now
      if ((since += dt) > 1) { since = 0; findMeshes(); }
      if (corr.length && meshes.length) {
        model.updateMatrixWorld(true);
        const k = 1 - Math.exp(-CORRECTIVE.ease * Math.max(dt, 0));
        for (const c of corr) {
          const [b0, b1, b2] = c.B;
          b0.getWorldPosition(_a); b1.getWorldPosition(_b);
          const u = _c.subVectors(_b, _a).normalize();
          let ang = 0;
          if (c.kind === 'elbow' || c.kind === 'knee') { b2.getWorldPosition(_d); ang = Math.acos(THREE.MathUtils.clamp(u.dot(_d.sub(_b).normalize()), -1, 1)); }
          else if (c.kind === 'armUp') { // above level with the shoulders (the chest's up)
            const up = _u.set(0, 1, 0).applyQuaternion((chest ?? b0.parent).getWorldQuaternion(_q)); // (the chest's own up runs up the spine)
            ang = Math.max(0, Math.asin(THREE.MathUtils.clamp(u.dot(up), -1, 1)));
          } else { // hip: the thigh forward of straight down (the hips' own down and forward)
            const hq = b0.parent.getWorldQuaternion(_q), down = _u.set(0, -1, 0).applyQuaternion(hq), fwd = _d.set(0, 0, 1).applyQuaternion(hq);
            ang = Math.max(0, Math.atan2(u.dot(fwd), u.dot(down)));
          }
          const want = THREE.MathUtils.clamp(ang / c.max, 0, 1);
          c.w += (want - c.w) * k;
          for (const m of meshes) { const i = m.morphTargetDictionary[c.name]; if (i !== undefined) m.morphTargetInfluences[i] = c.w; }
        }
      }
    },
  };
}
