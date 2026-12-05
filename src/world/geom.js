// A mesh's geometry in its world space, as plain floats: models packed with KHR_mesh_quantization store their
// vertices compressed (small integers, with the node's transform undoing that), which can't be moved as they
// are. Used to plant one model many times (instanced) without its node.
import * as THREE from 'three';

export function bakedGeometry(mesh) {
  mesh.updateWorldMatrix(true, false);
  const geo = mesh.geometry.clone();
  for (const name of Object.keys(geo.attributes)) {
    const A = geo.attributes[name];
    if (A.array instanceof Float32Array && !A.isInterleavedBufferAttribute) continue;
    const f = new Float32Array(A.count * A.itemSize);
    for (let i = 0; i < A.count; i++) for (let e = 0; e < A.itemSize; e++) f[i * A.itemSize + e] = A.getComponent(i, e);
    geo.setAttribute(name, new THREE.BufferAttribute(f, A.itemSize));
  }
  return geo.applyMatrix4(mesh.matrixWorld);
}
