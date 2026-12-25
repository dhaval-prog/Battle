// Turns a Mixamo-rigged character (.glb, metres) into a body the game can play with the soldier's
// animations: public/models/<name>.glb (2048 textures) and <name>-lite.glb (1024).
//   node tools/pack-character.mjs raw/chars/the.rock.glb rock
// then compress the textures: node tools/ktx2.mjs public/models/rock.glb public/models/rock-lite.glb
//
// The soldier's clips are local bone rotations, made for the soldier's bone axes and T-pose. A model
// rigged elsewhere has its own axes (its fingers' differ by ~165°) and a slightly different rest pose,
// so the clips can't be played on it as they are. Instead its mesh is re-posed and re-bound:
//  1. every bone is swung so it points the way the soldier's does in its T-pose, and the mesh is
//     skinned into that pose (the model now stands exactly in the soldier's rest pose);
//  2. it is scaled so its hips are as high as the soldier's (the clips set the hips' height), and
//     put in centimetres under a 0.01 root, like the soldier;
//  3. its bones get the soldier's names and rest rotations (its own joint positions, so its
//     proportions stay), and new inverse bind matrices.
// The soldier's clips then play on it directly. Its own clips are dropped (the game uses the
// soldier's). The head is split into a mesh of its own ("Face"), hidden in the over-the-sight view.
// Needs: npm i --no-save @gltf-transform/core @gltf-transform/extensions, and Python 3 with Pillow.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import * as THREE from 'three';
import { spawnSync } from 'node:child_process';

const [src, name] = process.argv.slice(2);
if (!src || !name) throw new Error('usage: node tools/pack-character.mjs <model.glb> <name>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const key = (n) => n.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, '');

// Bind-pose world matrices of a skin's joints (from its inverse bind matrices), by bone key.
function bindPose(skin) {
  const ibm = skin.getInverseBindMatrices().getArray();
  const out = {};
  skin.listJoints().forEach((j, i) => { out[key(j.getName())] = new THREE.Matrix4().fromArray(ibm, i * 16).invert(); });
  return out;
}

// ---- the soldier: rest rotations and bone directions -------------------------------------------
const sDoc = await io.read('public/models/soldier.glb');
const sSkin = sDoc.getRoot().listSkins().sort((a, b) => b.listJoints().length - a.listJoints().length)[0];
const S = bindPose(sSkin);
const sPos = (k) => new THREE.Vector3().setFromMatrixPosition(S[k]);
const sRot = (k) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(S[k]));

// ---- the model ------------------------------------------------------------------------------------
const doc = await io.read(src);
const root = doc.getRoot();
for (const a of root.listAnimations()) a.dispose(); // the game plays the soldier's clips
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const R = bindPose(skin);
const keys = joints.map((j) => key(j.getName()));
const index = Object.fromEntries(keys.map((k, i) => [k, i]));
const parentOf = joints.map((j) => { const p = j.getParentNode(); return p && joints.includes(p) ? joints.indexOf(p) : -1; });
const kids = joints.map((_, i) => parentOf.map((p, c) => (p === i ? c : -1)).filter((c) => c >= 0));
// 0. Skin weights bled across by an automatic rig: a model made with its arms down has its hands by its hips,
// so points on the thighs and the shirt's hem can follow the fingers a little. Posed with the arms up (the
// T-pose below, or holding a gun) they are dragged out as long shards. A point that mostly follows something
// other than the arm loses what it had of the forearms and hands (its other weights scaled back up to 1).
{
  const pulls = keys.map((k) => /^(Left|Right)(ForeArm|Hand)/.test(k));
  const armish = keys.map((k) => /^(Left|Right)(Shoulder|Arm|ForeArm|Hand)/.test(k));
  let fixed = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
    if (!J || !W) continue;
    const j = [], w = [];
    for (let i = 0; i < J.getCount(); i++) {
      J.getElement(i, j); W.getElement(i, w);
      let d = 0;
      for (let k = 1; k < 4; k++) if (w[k] > w[d]) d = k;
      if (armish[j[d]]) continue;
      let cut = 0;
      for (let k = 0; k < 4; k++) if (pulls[j[k]] && w[k] > 0) { cut += w[k]; w[k] = 0; }
      if (!cut) continue;
      const left = 1 - cut;
      for (let k = 0; k < 4; k++) w[k] /= left;
      W.setElement(i, w);
      fixed++;
    }
  }
  if (fixed) console.log(`skin weights: ${fixed} points no longer follow a hand or forearm`);
}
// 0b. Mitten hands (MITTEN=1: a model whose fingers aren't modelled apart, one block of a hand): what the four fingers
// had goes to the hand, so curling them round a gun doesn't crumple the block (the thumb, apart, still moves).
if (process.env.MITTEN) {
  const finger = keys.map((k) => /^(Left|Right)Hand(Index|Middle|Ring|Pinky)\d/.test(k));
  let moved = 0;
  for (const mesh of root.listMeshes()) for (const prim of mesh.listPrimitives()) {
    const J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
    if (!J || !W) continue;
    const j = [], w = [];
    for (let i = 0; i < J.getCount(); i++) {
      J.getElement(i, j); W.getElement(i, w);
      let any = false;
      for (let k = 0; k < 4; k++) if (finger[j[k]] && w[k] > 0) {
        const hand = index[keys[j[k]].startsWith('Left') ? 'LeftHand' : 'RightHand'];
        const h = j.indexOf(hand);
        if (h >= 0 && h !== k) { w[h] += w[k]; w[k] = 0; } else j[k] = hand;
        any = true;
      }
      if (any) { J.setElement(i, j); W.setElement(i, w); moved++; }
    }
  }
  console.log(`mitten hands: ${moved} points follow the hand, not its fingers`);
}

// Which child a bone is aimed by (Hips: the spine, a hand: its middle finger).
const AIM = { Hips: 'Spine', Spine2: 'Neck', LeftHand: 'LeftHandMiddle1', RightHand: 'RightHandMiddle1' };
const aimChild = (i) => (AIM[keys[i]] != null ? index[AIM[keys[i]]] : kids[i][0]);

// 1. Pose: swing each bone (top down) so it points like the soldier's.
const rPos = joints.map((_, i) => new THREE.Vector3().setFromMatrixPosition(R[keys[i]]));
const rRot = joints.map((_, i) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(R[keys[i]])));
const pPos = joints.map(() => new THREE.Vector3()), pRot = joints.map(() => new THREE.Quaternion());
const delta = joints.map(() => new THREE.Quaternion()); // world-space change of each bone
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

// 2. Scale: hips as high as the soldier's, in centimetres.
const k = sPos('Hips').y / pPos[index.Hips].y;
console.log('scale', k.toFixed(2), '(height', ((k * 1.9) / 100).toFixed(2), 'm if the model is 1.9 units)');

// Skin the mesh into the pose: M = posed world * inverse bind; then scale.
const M = joints.map((_, i) => new THREE.Matrix4().compose(pPos[i], pRot[i], new THREE.Vector3(1, 1, 1)).multiply(R[keys[i]].clone().invert()).premultiply(new THREE.Matrix4().makeScale(k, k, k)));
const meshNode = root.listNodes().find((n) => n.getMesh() && n.getSkin() === skin);
const prim = meshNode.getMesh().listPrimitives()[0];
const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0');
const pa = P.getArray(), na = N?.getArray(), ja = J.getArray(), wa = W.getArray();
const v = new THREE.Vector3(), acc = new THREE.Vector3(), nacc = new THREE.Vector3(), nm = new THREE.Matrix3();
const main = new Uint16Array(P.getCount());
for (let i = 0; i < P.getCount(); i++) {
  acc.set(0, 0, 0); nacc.set(0, 0, 0);
  let best = -1;
  for (let j = 0; j < 4; j++) {
    const w = wa[i * 4 + j];
    if (!w) continue;
    const m = M[ja[i * 4 + j]];
    acc.addScaledVector(v.fromArray(pa, i * 3).applyMatrix4(m), w);
    if (na) nacc.addScaledVector(v.fromArray(na, i * 3).applyMatrix3(nm.getNormalMatrix(m)), w);
    if (w > best) { best = w; main[i] = ja[i * 4 + j]; }
  }
  acc.toArray(pa, i * 3);
  if (na) nacc.normalize().toArray(na, i * 3);
}
P.setArray(pa); N?.setArray(na);

// 3. Re-bind: the soldier's names and rest rotations at the posed (scaled) joint positions.
const world = joints.map((_, i) => {
  let s = keys[i];
  while (!S[s] && parentOf[index[s]] >= 0) s = keys[parentOf[index[s]]]; // HeadTop_End: the head's
  return new THREE.Matrix4().compose(pPos[i].clone().multiplyScalar(k), sRot(s), new THREE.Vector3(1, 1, 1));
});
const ibm = new Float32Array(joints.length * 16);
joints.forEach((j, i) => {
  world[i].clone().invert().toArray(ibm, i * 16);
  const local = parentOf[i] < 0 ? world[i].clone() : world[parentOf[i]].clone().invert().multiply(world[i]);
  const t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  local.decompose(t, q, s);
  j.setTranslation(t.toArray()).setRotation(q.toArray()).setScale([1, 1, 1]).setName('mixamorig1' + keys[i]);
});
skin.getInverseBindMatrices().setArray(ibm);

// Hierarchy like the soldier's: a root at 0.01 holding the hips and the meshes.
const scene = root.listScenes()[0];
const arm = doc.createNode('Armature').setScale([0.01, 0.01, 0.01]);
for (const c of scene.listChildren()) {
  scene.removeChild(c);
  for (const n of [c, ...c.listChildren()]) {
    if (n === joints[index.Hips] || n.getMesh()) { n.getParentNode()?.removeChild(n); arm.addChild(n); }
  }
  if (c !== joints[index.Hips] && !c.getMesh()) c.dispose();
}
scene.addChild(arm);
skin.setSkeleton(joints[index.Hips]);
meshNode.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]).setName('Body');
meshNode.getMesh().setName('Body');

// The head as a mesh of its own: triangles whose corners all follow the head.
const head = new Set([index.Head, index.HeadTop_End].filter((x) => x != null));
const idx = prim.getIndices().getArray();
const bodyTri = [], headTri = [];
for (let t = 0; t < idx.length; t += 3) (head.has(main[idx[t]]) && head.has(main[idx[t + 1]]) && head.has(main[idx[t + 2]]) ? headTri : bodyTri).push(idx[t], idx[t + 1], idx[t + 2]);
const IdxType = idx.constructor;
prim.getIndices().setArray(new IdxType(bodyTri));
const face = prim.clone().setIndices(doc.createAccessor().setType('SCALAR').setArray(new IdxType(headTri)).setBuffer(prim.getIndices().getBuffer()));
const faceNode = doc.createNode('Face').setMesh(doc.createMesh('Face').addPrimitive(face)).setSkin(skin);
arm.addChild(faceNode);
console.log('triangles: body', bodyTri.length / 3, 'face', headTri.length / 3);

// Textures: resized (and JPEG where there is no alpha), by Pillow.
const PY = `import sys, io
from PIL import Image
size, fmt = int(sys.argv[1]), sys.argv[2]
im = Image.open(io.BytesIO(sys.stdin.buffer.read()))
im.thumbnail((size, size), Image.LANCZOS)
out = io.BytesIO()
(im.convert('RGB').save(out, 'JPEG', quality=92) if fmt == 'jpeg' else im.save(out, 'PNG'))
sys.stdout.buffer.write(out.getvalue())`;
const originals = root.listTextures().map((t) => t.getImage());
for (const [file, size] of [[`${name}.glb`, 2048], [`${name}-lite.glb`, 1024]]) {
  root.listTextures().forEach((t, i) => {
    const r = spawnSync('python3', ['-I', '-c', PY, String(size), 'jpeg'], { input: Buffer.from(originals[i]), maxBuffer: 1 << 30 });
    if (r.status !== 0) throw new Error(r.stderr.toString());
    t.setImage(new Uint8Array(r.stdout)).setMimeType('image/jpeg');
  });
  await io.write(`public/models/${file}`, doc);
  console.log('wrote public/models/' + file);
}
