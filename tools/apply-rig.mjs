// Writes the deeper rig worked out in Blender (tools/rig-character.py -> raw/char/cyborg-rig.json, or the Rookie's
// tools/rig-rookie.py -> raw/bald/bald-rig.json) into a game
// model, keeping everything it has (textures, bones, their rest poses: every clip plays as before):
//   node tools/apply-rig.mjs raw/char/cyborg-base.glb raw/char/cyborg-rig.json public/models/cyborg.glb
//   node tools/apply-rig.mjs raw/char/cyborg-lite-base.glb raw/char/cyborg-rig.json public/models/cyborg-lite.glb
// Adds: the new bones (under their parents, turned as they are), joined to the skin; the new skin weights (each
// point found by where it is); the corrective shapes as morph targets (named: mesh extras.targetNames); and what
// the game needs to drive them in the armature's extras.rig (player/rigExtras.js).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { readFileSync } from 'node:fs';
import { Matrix4, Vector3 } from 'three';
const M4 = (a) => new Matrix4().fromArray(a);

const [src, rigFile, out] = process.argv.slice(2);
const rig = JSON.parse(readFileSync(rigFile, 'utf8'));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(src), root = doc.getRoot();
const byName = new Map(root.listNodes().map((n) => [n.getName(), n]));
const skin = root.listSkins()[0];
const armature = root.listNodes().find((n) => n.getName() === 'Armature');

// The bones.
for (const b of rig.bones) {
  if (byName.has(b.name)) throw new Error(`already rigged: ${b.name} (start from the base model)`);
  const parent = byName.get(b.parent), node = doc.createNode(b.name);
  const p = new Vector3(...b.pos).applyMatrix4(M4(armature.getWorldMatrix())).applyMatrix4(M4(parent.getWorldMatrix()).invert());
  node.setTranslation(p.toArray());
  parent.addChild(node); byName.set(b.name, node);
  skin.addJoint(node);
}
const joints = skin.listJoints(), jointIndex = new Map(joints.map((j, i) => [j.getName(), i]));
const ibm = skin.getInverseBindMatrices(), ibmArr = new Float32Array(joints.length * 16);
ibmArr.set(ibm.getArray().subarray(0, ibm.getCount() * 16));
// (glTF's inverse bind: from the skinned mesh's own space, which here is under the armature's 0.01 scale)
const meshWorld = M4(root.listNodes().find((n) => n.getSkin() === skin).getWorldMatrix());
for (let i = ibm.getCount(); i < joints.length; i++) ibmArr.set(M4(joints[i].getWorldMatrix()).invert().multiply(meshWorld).elements, i * 16);
ibm.setArray(ibmArr);

// Each point of the model: its place in the rig's list (the nearest, within 0.05 cm).
const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
const pos = prims[0].getAttribute('POSITION'), N = pos.getCount();
const cell = (x) => Math.round(x * 10);
const grid = new Map();
const addTo = (list, i, q) => { const k = q.map(cell).join(','); (grid.get(k) || grid.set(k, []).get(k)).push([list, i, q]); };
rig.weights.forEach((w, i) => addTo('w', i, w[0]));
for (const [name, list] of Object.entries(rig.shapes)) list.forEach((s, i) => addTo(name, i, s[0]));
const find = (q, list) => {
  let best = null, bd = 0.05;
  const c = q.map(cell);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
    for (const [l, i, p] of grid.get([c[0] + dx, c[1] + dy, c[2] + dz].join(',')) ?? []) {
      if (l !== list) continue;
      const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      if (d < bd) { bd = d; best = i; }
    }
  }
  return best;
};
const J = prims[0].getAttribute('JOINTS_0'), W = prims[0].getAttribute('WEIGHTS_0');
const q = [0, 0, 0];
let missing = 0;
for (let i = 0; i < N; i++) {
  pos.getElement(i, q);
  const k = find(q, 'w');
  if (k === null) { missing++; continue; }
  const ws = rig.weights[k][1], j4 = [0, 0, 0, 0], w4 = [0, 0, 0, 0];
  ws.forEach(([n, v], s) => { j4[s] = jointIndex.get(n); w4[s] = v; });
  J.setElement(i, j4); W.setElement(i, w4);
}
if (missing) console.warn(missing, 'points not found in the rig: their weights kept');

// The corrective shapes.
const names = Object.keys(rig.shapes), targets = names.map((name) => {
  const d = new Float32Array(N * 3), v = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    pos.getElement(i, v);
    const k = find(v, name);
    if (k !== null) d.set(rig.shapes[name][k][1], i * 3);
  }
  return doc.createPrimitiveTarget(name).setAttribute('POSITION', doc.createAccessor(name).setType('VEC3').setArray(d).setSparse(true).setBuffer(root.listBuffers()[0])); // (sparse: only the points it moves are stored)
});
for (const mesh of root.listMeshes()) {
  for (const p of mesh.listPrimitives()) for (const t of targets) p.addTarget(t);
  mesh.setWeights(names.map(() => 0)).setExtras({ ...mesh.getExtras(), targetNames: names });
}

// Eyelids (the Rookie's: tools/rig-rookie.py), a mesh of their own on the face's node's place, skinned to the head:
// folded flat at rest (nothing to draw), closed by a shape per eye.
if (rig.lids) {
  const L = rig.lids, n = L.pos.length, faceNode = root.listNodes().find((x) => x.getName() === 'Face') ?? root.listNodes().find((x) => x.getSkin() === skin);
  const acc = (name, type, arr) => doc.createAccessor(name).setType(type).setArray(arr).setBuffer(root.listBuffers()[0]);
  const head = jointIndex.get(L.bone);
  const prim = doc.createPrimitive()
    .setAttribute('POSITION', acc('lidPos', 'VEC3', new Float32Array(L.pos.flat())))
    .setAttribute('NORMAL', acc('lidNrm', 'VEC3', new Float32Array(L.nrm.flat())))
    .setAttribute('TEXCOORD_0', acc('lidUv', 'VEC2', new Float32Array(L.uv.flat())))
    .setAttribute('JOINTS_0', acc('lidJ', 'VEC4', new Uint16Array(n * 4).map((_, i) => (i % 4 ? 0 : head))))
    .setAttribute('WEIGHTS_0', acc('lidW', 'VEC4', new Float32Array(n * 4).map((_, i) => (i % 4 ? 0 : 1))))
    .setIndices(acc('lidIdx', 'SCALAR', new Uint16Array(L.idx)))
    .setMaterial(faceNode.getMesh().listPrimitives()[0].getMaterial());
  for (const side of ['L', 'R']) {
    const d = new Float32Array(n * 3);
    L.closed.forEach((v, i) => { if (L.side[i] === side) d.set(v, i * 3); });
    prim.addTarget(doc.createPrimitiveTarget('blink_' + side).setAttribute('POSITION', acc('blink_' + side, 'VEC3', d)));
  }
  const node = doc.createNode('FaceLids').setMesh(doc.createMesh('FaceLids').addPrimitive(prim).setWeights([0, 0]).setExtras({ targetNames: ['blink_L', 'blink_R'] }))
    .setTranslation(faceNode.getTranslation()).setRotation(faceNode.getRotation()).setScale(faceNode.getScale()).setSkin(skin);
  (faceNode.getParentNode?.() ?? faceNode.listParents().find((p) => p.propertyType === "Node") ?? root.listScenes()[0]).addChild(node);
}
const extra = {};
for (const k of ['cloth', 'muscle', 'face']) if (rig[k]) extra[k] = rig[k];
armature.setExtras({ ...armature.getExtras(), rig: { twist: rig.twist, hair: rig.hair, corrective: rig.corrective, ...extra } });
await io.write(out, doc);
console.log(out, joints.length, 'joints;', names.length, 'shapes');
