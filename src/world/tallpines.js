// The forest's tall pines: the "Towering Pine" model (tools/pack-tallpine.mjs), planted where each of the
// forest's own tall pines stood (tools/pack-forest.html leaves those out and lists each one's foot and
// height in the ground's userData.tall), at that height.
//  - tallPineTrunks(): solid posts for the trunks, at once (before the towers look for clear ground).
//  - plantTallPines(): the trees themselves, one instanced mesh, once the model has loaded; none where a
//    tower's pad was cleared (and their posts go too).
import * as THREE from 'three';

const TRUNK = 0.03; // trunk radius, as a share of the tree's height (measured on the model)
const SINK = 0.25;  // metres the foot goes into the ground, so the roots stay in it on a slope

function rng(seed) { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// The pines in world space: [{ x, y, z, h }]. forest: the forest model (placed); ground: its ground mesh.
export function tallPineSpots(forest, ground) {
  forest.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  return (ground.userData.tall ?? []).map(([x, y, z, h]) => {
    forest.localToWorld(v.set(x, y, z));
    return { x: v.x, y: v.y, z: v.z, h };
  });
}

// Invisible posts, one per trunk, so you walk round them and shots stop on them. Returns the group.
export function tallPineTrunks(spots, solids) {
  const group = new THREE.Group();
  group.name = 'tall pine trunks';
  for (const p of spots) {
    const r = TRUNK * p.h;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r, 5, 8, 1, true).translate(0, 2.5 - SINK, 0)); // open: no top to stand on
    m.position.set(p.x, p.y, p.z);
    m.visible = false;
    group.add(m);
  }
  group.updateMatrixWorld(true);
  solids.add(group);
  return group;
}

// The trees. model: the pine's scene; cleared(x, z): true where none may stand (a tower's pads).
export function plantTallPines(model, scene, spots, trunks, solids, cleared = () => false) {
  let src = null;
  model.traverse((o) => { if (o.isMesh && !src) src = o; });
  if (!src) return 0;
  model.updateMatrixWorld(true);
  // 1 m tall, foot at the origin (its vertices are stored compressed: unpacked to floats, then the node's
  // transform baked in).
  const geo = src.geometry.clone();
  for (const name of ['position', 'normal', 'uv']) {
    const A = geo.attributes[name];
    if (!A || A.array instanceof Float32Array) continue;
    const f = new Float32Array(A.count * A.itemSize);
    for (let i = 0; i < A.count; i++) for (let e = 0; e < A.itemSize; e++) f[i * A.itemSize + e] = A.getComponent(i, e);
    geo.setAttribute(name, new THREE.BufferAttribute(f, A.itemSize));
  }
  geo.applyMatrix4(src.matrixWorld);
  const posts = [...trunks.children];
  const keep = spots.filter((p, i) => {
    if (!cleared(p.x, p.z)) return true;
    solids.remove(posts[i]); posts[i].removeFromParent(); // its trunk post goes too
    return false;
  });
  const im = new THREE.InstancedMesh(geo, src.material, keep.length);
  const r = rng(11), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  keep.forEach((p, i) => im.setMatrixAt(i, M.compose(P.set(p.x, p.y - SINK, p.z), Q.setFromAxisAngle(UP, r() * Math.PI * 2), S.setScalar(p.h + SINK))));
  im.castShadow = im.receiveShadow = true;
  im.computeBoundingSphere();
  im.computeBoundingBox();
  im.userData.ghost = true; // (the trunk posts are what's solid)
  im.name = 'tall pines';
  scene.add(im);
  return keep.length;
}
