// The slime gun's own holding clips, made on the Cyborg's own rig (a Mixamo "mixamorig:" skeleton, metres, the
// gun in his right hand), turned into clips for the game's Cyborg (public/models/cyborg.glb, re-posed and
// re-bound onto the soldier's skeleton by tools/pack-character.mjs):
//   node tools/pack-slime-anims.mjs <CyborgBoy_SlimeGun_Complete.glb>   (CyborgBoy_Animation_Pack.zip)
// writes public/models/slime-anims.glb (no mesh), its clips:
//   slime_idle (Gun_Idle), slime_walk (Gun_Walk), slime_run (Gun_Run): the gun held ready, standing and on the move;
//   slime_aim (Aim_Idle), slime_fire (Aim_Fire), slime_rapid (Aim_Rapid_Fire), slime_charged (Aim_Charged_Shot),
//   slime_reload (Aim_Reload: the tank pulled off, taken to the hip and locked back in).
// Each clip has the bones (as the game names them: mixamorig1<Bone>) and the gun's moving parts (as the game's
// slime gun names them, tools/pack-slimegun.mjs: "pistol-tank", "Trigger", "Dial_L", ...), and an empty node
// "slime_hold": where the gun ("pistol", its held frame) sits in the right hand, in the hand bone's own space.
//
// The retarget: pack-character swung each bone b of the model's rest pose (bind world rotation rRot) by a world
// turn delta (its posed rotation pRot = delta · rRot) and re-bound it with the soldier's rest rotation sRot. A
// part of the mesh that followed bone b at world rotation Q_s in a clip is drawn the same in the game when the
// bone's world rotation there is Q_g = Q_s · pRot⁻¹ · sRot (and its hips k times as high: centimetres). The same
// numbers take the gun from the model's hand into the game's: scale k, turned sRot⁻¹ · pRot.
// (pack-character's step 1 is repeated here exactly: the same delta for each bone.)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { SLIME_GUN } from './slimegun-frame.mjs';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-slime-anims.mjs <CyborgBoy_SlimeGun_Complete.glb>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const key = (n) => n.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, '');
const FPS = 30;
const CLIPS = { Gun_Idle: 'slime_idle', Gun_Walk: 'slime_walk', Gun_Run: 'slime_run', Aim_Idle: 'slime_aim', Aim_Fire: 'slime_fire', Aim_Rapid_Fire: 'slime_rapid', Aim_Charged_Shot: 'slime_charged', Aim_Reload: 'slime_reload' };
// The gun's parts: the source's name -> the game's (tools/pack-slimegun.mjs), and which of their tracks.
const PARTS = { Tank: 'pistol-tank', Tank_Slime: 'glow-Tank_Slime', Trigger: 'Trigger', Handle: 'Handle', Dial_L: 'Dial_L', Dial_R: 'Dial_R', Vents: 'Vents', Barrel: 'Barrel', Slime_Ball: 'glow-Slime_Ball', Drip: 'glow-Drip' };

function bindPose(skin) {
  const ibm = skin.getInverseBindMatrices().getArray(), out = {};
  skin.listJoints().forEach((j, i) => { out[key(j.getName())] = new THREE.Matrix4().fromArray(ibm, i * 16).invert(); });
  return out;
}
const S = bindPose((await io.read('public/models/soldier.glb')).getRoot().listSkins().sort((a, b) => b.listJoints().length - a.listJoints().length)[0]);
const sPos = (k) => new THREE.Vector3().setFromMatrixPosition(S[k]);
const sRot = (k) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(S[k]));

const doc = await io.read(src);
const root = doc.getRoot();
const skin = root.listSkins()[0], joints = skin.listJoints(), R = bindPose(skin);
const keys = joints.map((j) => key(j.getName())), index = Object.fromEntries(keys.map((k, i) => [k, i]));
const parentOf = joints.map((j) => { const p = j.getParentNode(); return p && joints.includes(p) ? joints.indexOf(p) : -1; });
const kids = joints.map((_, i) => parentOf.map((p, c) => (p === i ? c : -1)).filter((c) => c >= 0));
const AIM = { Hips: 'Spine', Spine2: 'Neck', LeftHand: 'LeftHandMiddle1', RightHand: 'RightHandMiddle1' };
const aimChild = (i) => (AIM[keys[i]] != null ? index[AIM[keys[i]]] : kids[i][0]);
const rPos = joints.map((_, i) => new THREE.Vector3().setFromMatrixPosition(R[keys[i]]));
const rRot = joints.map((_, i) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(R[keys[i]])));
const pPos = joints.map(() => new THREE.Vector3()), pRot = joints.map(() => new THREE.Quaternion()), delta = joints.map(() => new THREE.Quaternion());
const order = [];
(function walk(i) { order.push(i); kids[i].forEach(walk); })(parentOf.indexOf(-1));
for (const i of order) {
  const p = parentOf[i];
  if (p < 0) pPos[i].copy(rPos[i]);
  else pPos[i].copy(rPos[i]).sub(rPos[p]).applyQuaternion(delta[p]).add(pPos[p]);
  delta[i].copy(p < 0 ? new THREE.Quaternion() : delta[p]);
  const c = aimChild(i);
  if (c != null && S[keys[i]] && S[keys[c]]) {
    const cur = rPos[c].clone().sub(rPos[i]).applyQuaternion(delta[i]).normalize();
    const want = sPos(keys[c]).sub(sPos(keys[i])).normalize();
    delta[i].premultiply(new THREE.Quaternion().setFromUnitVectors(cur, want));
  }
  pRot[i].copy(delta[i]).multiply(rRot[i]);
}
const k = sPos('Hips').y / pPos[index.Hips].y;
const gameRest = keys.map((kk, i) => { let s = kk; while (!S[s] && parentOf[index[s]] >= 0) s = keys[parentOf[index[s]]]; return sRot(s); });
const fix = joints.map((_, i) => pRot[i].clone().invert().multiply(gameRest[i])); // Q_g = Q_s · fix

// ---- sampling the source's clips (linear: what the file uses) ----
function sampler(ch) {
  const s = ch.getSampler(), t = s.getInput().getArray(), o = s.getOutput(), n = o.getElementSize();
  return (time) => {
    let i = 0;
    while (i < t.length - 1 && t[i + 1] <= time) i++;
    const a = o.getElement(i, []), j = Math.min(i + 1, t.length - 1);
    if (j === i || time <= t[i]) return a;
    const b = o.getElement(j, []), f = (time - t[i]) / (t[j] - t[i]);
    if (n === 4) return new THREE.Quaternion().fromArray(a).slerp(new THREE.Quaternion().fromArray(b), f).toArray();
    return a.map((v, c) => v + (b[c] - v) * f);
  };
}
const parentNode = new Map();
for (const n of root.listNodes()) for (const c of n.listChildren()) parentNode.set(c, n);
const out = new Map(); // clip name -> tracks [{ node, path, times, values }]
for (const anim of root.listAnimations()) {
  const name = CLIPS[anim.getName()];
  if (!name) continue;
  let dur = 0;
  const get = new Map(); // node -> { translation, rotation, scale } samplers
  for (const ch of anim.listChannels()) {
    dur = Math.max(dur, ch.getSampler().getInput().getMax([])[0]);
    const n = ch.getTargetNode();
    (get.get(n) ?? get.set(n, {}).get(n))[ch.getTargetPath()] = sampler(ch);
  }
  const frames = Math.round(dur * FPS) + 1, times = Float32Array.from({ length: frames }, (_, f) => Math.min(dur, f / FPS));
  const local = (n, t) => {
    const g = get.get(n) ?? {};
    return new THREE.Matrix4().compose(new THREE.Vector3().fromArray(g.translation ? g.translation(t) : n.getTranslation()),
      new THREE.Quaternion().fromArray(g.rotation ? g.rotation(t) : n.getRotation()), new THREE.Vector3().fromArray(g.scale ? g.scale(t) : n.getScale()));
  };
  const world = (n, t) => { const m = local(n, t); for (let p = parentNode.get(n); p; p = parentNode.get(p)) m.premultiply(local(p, t)); return m; };
  const tracks = [];
  const Qg = joints.map(() => []), hipsT = [];
  for (const t of times) {
    joints.forEach((j, i) => {
      const w = world(j, t), q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(w));
      Qg[i].push(q.multiply(fix[i]));
      if (i === index.Hips) hipsT.push(new THREE.Vector3().setFromMatrixPosition(w).multiplyScalar(k));
    });
  }
  joints.forEach((j, i) => {
    const v = new Float32Array(frames * 4);
    for (let f = 0; f < frames; f++) {
      const p = parentOf[i], q = p < 0 ? Qg[i][f].clone() : Qg[p][f].clone().invert().multiply(Qg[i][f]);
      if (f && q.dot(new THREE.Quaternion().fromArray(v, (f - 1) * 4)) < 0) q.set(-q.x, -q.y, -q.z, -q.w); // (the short way between frames)
      q.toArray(v, f * 4);
    }
    tracks.push({ node: 'mixamorig1' + keys[i], path: 'rotation', times, values: v });
  });
  tracks.push({ node: 'mixamorig1Hips', path: 'translation', times, values: Float32Array.from(hipsT.flatMap((p) => p.toArray())) });
  // the gun's parts: their own tracks, as they are (their frames are the same in the game's gun)
  for (const [n, g] of get) {
    const to = PARTS[n.getName()];
    if (!to) continue;
    for (const path of ['translation', 'rotation', 'scale']) {
      if (!g[path]) continue;
      const vals = []; for (const t of times) vals.push(...g[path](t));
      tracks.push({ node: to, path, times, values: Float32Array.from(vals) });
    }
  }
  out.set(name, tracks);
  console.log(`${name} (${anim.getName()}): ${dur.toFixed(2)} s, ${tracks.length} tracks`);
}

// ---- where the gun sits in the right hand (the hand bone's own space in the game) ----
const hand = index.RightHand, gunNode = root.listNodes().find((n) => n.getName() === 'SlimeGun');
const Lrel = new THREE.Matrix4().compose(new THREE.Vector3().fromArray(gunNode.getTranslation()), new THREE.Quaternion().fromArray(gunNode.getRotation()), new THREE.Vector3().fromArray(gunNode.getScale()));
const C = new THREE.Matrix4().makeRotationFromQuaternion(gameRest[hand].clone().invert().multiply(pRot[hand])).premultiply(new THREE.Matrix4().makeScale(k, k, k));
const ks = SLIME_GUN.SIZE / SLIME_GUN.LONG, G = SLIME_GUN.GRIP;
const hold = C.multiply(Lrel).multiply(new THREE.Matrix4().makeTranslation(G[0], G[1], G[2])).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeScale(1 / ks, 1 / ks, 1 / ks));
const hp = new THREE.Vector3(), hq = new THREE.Quaternion(), hs = new THREE.Vector3();
hold.decompose(hp, hq, hs);
console.log('hold: position', hp.toArray().map((v) => v.toFixed(2)).join(' '), 'scale', hs.x.toFixed(2), '(100: the gun at the size the clips hold it)');

// ---- the file: flat nodes named as the game's, the clips on them ----
const od = new (await import('@gltf-transform/core')).Document();
const buf = od.createBuffer();
const scene = od.createScene('slime');
const nodes = new Map();
const nodeFor = (n) => nodes.get(n) ?? nodes.set(n, (() => { const x = od.createNode(n); scene.addChild(x); return x; })()).get(n);
scene.addChild(od.createNode('slime_hold').setTranslation(hp.toArray()).setRotation(hq.toArray()).setScale(hs.toArray()));
for (const [name, tracks] of out) {
  const a = od.createAnimation(name);
  const input = od.createAccessor().setType('SCALAR').setArray(tracks[0].times).setBuffer(buf);
  for (const tr of tracks) {
    const s = od.createAnimationSampler().setInput(input).setInterpolation('LINEAR')
      .setOutput(od.createAccessor().setType(tr.path === 'rotation' ? 'VEC4' : 'VEC3').setArray(tr.values).setBuffer(buf));
    a.addSampler(s).addChannel(od.createAnimationChannel().setTargetNode(nodeFor(tr.node)).setTargetPath(tr.path).setSampler(s));
  }
}
await io.write('public/models/slime-anims.glb', od);
console.log('wrote public/models/slime-anims.glb');
