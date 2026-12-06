// Instanced objects with distance detail and per-object culling (the forest's trees).
//
// A plain InstancedMesh is drawn whole: if any one tree of a kind is in view, every tree of that kind is
// drawn, at full detail, however far away, and again for the sun's shadow. Here each object is checked
// on its own, every frame:
//  - out of the camera's view, or beyond `far` (the haze hides it): not drawn;
//  - nearer than `near`: the full model, casting a shadow;
//  - further: the lighter model (level 1, if there is one), without a shadow (the sun's shadow only
//    covers the ground round the player);
//  - beyond `impostor` (a level marked impostor: true, world/impostor.js): a picture of it on a quad.
// Objects near the player (within `shadowReach`) are kept even out of view, so their shadows still fall
// into it. The objects in each level are packed to the front of that level's InstancedMesh and its
// count set, so only those are drawn.
import * as THREE from 'three';

const _s = new THREE.Sphere(), _f = new THREE.Frustum(), _pv = new THREE.Matrix4();
function dropArray() { this.array = null; }

export class InstancedLOD {
  // levels: [{ parts: [{ geo, mat, depth? }] }, ...] (level 0 the full model; its first part's bounds
  //   are used for the object's size).
  // matrices: one Matrix4 per object. attrs: { name: Float32Array (one value per object) }, per-object
  //   values the materials read (each level's geometry gets its own packed copy). ao: drawn into the
  //   ambient-occlusion pass (the pines aren't: their alpha-cut needles would come back as a haze).
  //   The models' own vertex data (all but the per-object values) is let go from page memory once it is on
  //   the graphics card: nothing reads it again (these objects are never ray-cast: not solid, not in
  //   `solids`), and a lost graphics context reloads the game.
  constructor({ levels, matrices, attrs = {}, name = 'lod', ao = false }) {
    this.n = matrices.length;
    this.matrices = matrices;
    this.attrs = attrs;
    this.group = new THREE.Group();
    this.group.name = name;
    // Each object's bounding sphere in the world (from the full model's).
    const g0 = levels[0].parts[0].geo;
    if (!g0.boundingSphere) g0.computeBoundingSphere();
    this.centers = new Float32Array(this.n * 3);
    this.radii = new Float32Array(this.n);
    matrices.forEach((M, i) => {
      _s.copy(g0.boundingSphere).applyMatrix4(M);
      this.centers.set([_s.center.x, _s.center.y, _s.center.z], i * 3);
      this.radii[i] = _s.radius;
    });
    this.imp = levels.findIndex((lv) => lv.impostor); // (-1: none)
    this.mid = levels.findIndex((lv, i) => i > 0 && !lv.impostor); // the lighter model (-1: none)
    this.levels = levels.map((lv, li) => {
      const packed = {};
      for (const k of Object.keys(attrs)) packed[k] = new THREE.InstancedBufferAttribute(new Float32Array(this.n), 1);
      const meshes = lv.parts.map((pt) => {
        const geo = pt.geo.clone(); // (its own instance attributes)
        if (!geo.boundingSphere) geo.computeBoundingSphere();
        for (const a of Object.values(geo.attributes)) a.onUpload?.(dropArray); // (interleaved data is kept)
        geo.index?.onUpload(dropArray);
        for (const [k, a] of Object.entries(packed)) geo.setAttribute(k, a);
        const im = new THREE.InstancedMesh(geo, pt.mat, this.n);
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        if (pt.depth) im.customDepthMaterial = pt.depth;
        im.castShadow = li === 0;
        im.receiveShadow = true;
        im.frustumCulled = false; // culled here, object by object
        im.count = 0;
        im.userData.ghost = true;
        im.userData.noAO = !ao;
        this.group.add(im);
        return im;
      });
      return { meshes, packed, idx: new Int32Array(this.n), count: 0 };
    });
    this.drawn = 0; // objects drawn last update, all levels
    this.tris = 0; // their triangles
    this._tris = levels.map((lv) => lv.parts.reduce((s, p) => s + (p.geo.index ? p.geo.index.count : p.geo.attributes.position.count) / 3, 0));
  }

  // camera: the view; focus: the player (for shadows); near / far / shadowReach in metres.
  update(camera, focus, { near = 32, far = 130, shadowReach = 22, impostor = Infinity } = {}) {
    _pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _f.setFromProjectionMatrix(_pv);
    const cp = camera.position, mid = this.mid >= 0 ? this.mid : 0, imp = this.imp >= 0 ? this.imp : mid;
    for (const lv of this.levels) lv.count = 0;
    for (let i = 0; i < this.n; i++) {
      const x = this.centers[i * 3], y = this.centers[i * 3 + 1], z = this.centers[i * 3 + 2], r = this.radii[i];
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z);
      if (d - r > far) continue;
      _s.center.set(x, y, z); _s.radius = r;
      // (across the ground; from high above, e.g. dropping in, the height over its top counts too)
      const nearPlayer = focus && Math.hypot(x - focus.x, z - focus.z, Math.max(0, focus.y - y - r)) - r < shadowReach;
      if (!_f.intersectsSphere(_s) && !nearPlayer) continue;
      const lv = this.levels[d < near || nearPlayer ? 0 : d > impostor ? imp : mid];
      lv.idx[lv.count++] = i;
    }
    let drawn = 0, tris = 0;
    this.levels.forEach((lv, li) => {
      for (const im of lv.meshes) {
        const arr = im.instanceMatrix.array;
        for (let k = 0; k < lv.count; k++) this.matrices[lv.idx[k]].toArray(arr, k * 16);
        im.count = lv.count;
        im.instanceMatrix.clearUpdateRanges();
        im.instanceMatrix.addUpdateRange(0, lv.count * 16);
        im.instanceMatrix.needsUpdate = true;
      }
      for (const [k, a] of Object.entries(lv.packed)) {
        const src = this.attrs[k];
        for (let j = 0; j < lv.count; j++) a.array[j] = src[lv.idx[j]];
        a.clearUpdateRanges();
        a.addUpdateRange(0, lv.count);
        a.needsUpdate = true;
      }
      drawn += lv.count;
      tris += lv.count * this._tris[li];
    });
    this.drawn = drawn;
    this.tris = tris;
  }
}
