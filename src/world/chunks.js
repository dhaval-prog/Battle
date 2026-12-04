// Instanced meshes spread over the whole map (the pine trees round the edge, the litter on the forest floor,
// the sandbags) are drawn whole if any of them is in view: in the camera's view and again in the sun's
// shadow pass. Split into one mesh per square of ground, each with its own bounds, the squares out of
// view are skipped. Small things (pebbles, cones) are also left out beyond a distance where they would
// be under a pixel anyway.
import * as THREE from 'three';

const far = []; // [{ mesh, far }]
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _c = new THREE.Color();

// Replaces `im` (in its parent) by one instanced mesh per `cell` metres square; returns them.
export function chunkInstances(im, { cell = 40, hideBeyond = Infinity } = {}) {
  const parent = im.parent, cells = new Map();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, _m);
    _p.setFromMatrixPosition(_m);
    const k = `${Math.floor(_p.x / cell)},${Math.floor(_p.z / cell)}`;
    (cells.get(k) ?? cells.set(k, []).get(k)).push(i);
  }
  if (cells.size < 2) {
    im.frustumCulled = true;
    im.computeBoundingSphere();
    if (hideBeyond < Infinity) far.push({ mesh: im, far: hideBeyond });
    return [im];
  }
  const out = [];
  for (const list of cells.values()) {
    const c = new THREE.InstancedMesh(im.geometry, im.material, list.length);
    list.forEach((i, j) => {
      im.getMatrixAt(i, _m); c.setMatrixAt(j, _m);
      if (im.instanceColor) { im.getColorAt(i, _c); c.setColorAt(j, _c); }
    });
    c.name = im.name;
    c.castShadow = im.castShadow; c.receiveShadow = im.receiveShadow;
    c.renderOrder = im.renderOrder;
    c.userData = { ...im.userData };
    c.position.copy(im.position); c.quaternion.copy(im.quaternion); c.scale.copy(im.scale);
    c.computeBoundingSphere();
    parent?.add(c);
    if (hideBeyond < Infinity) far.push({ mesh: c, far: hideBeyond });
    out.push(c);
  }
  parent?.remove(im);
  im.dispose();
  return out;
}

// Each frame: hide the small-thing squares that are all further away than their distance.
const _s = new THREE.Sphere();
export function updateChunks(camera) {
  for (const e of far) {
    _s.copy(e.mesh.boundingSphere).applyMatrix4(e.mesh.matrixWorld);
    e.mesh.visible = camera.position.distanceTo(_s.center) - _s.radius < e.far;
  }
}
