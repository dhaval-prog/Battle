// The static scenery's far and hidden copies, in one place: every kind of object that's drawn many times (the
// forest's trees, ferns and rocks, the mountain's pines) registers here, gets its impostor in the one shared
// atlas (world/impostor.js), and is culled copy by copy on the GPU (world/cull.js); single props (the things on
// the walls, the container) are culled whole.
//
//   const scenery = new Scenery(quality);
//   scenery.addKind({ ... })   (world/roomForest.js, world/snowPeak.js)
//   scenery.addObject(obj)     (main.js: the room's props)
//   await scenery.finish({ renderer, solids, root })   once the map's solid, then scenery.update(camera) each frame
import * as THREE from 'three';
import { ImpostorAtlas, impostorMesh } from './impostor.js';
import { Culler } from './cull.js';

export class Scenery {
  constructor(quality = 'high') {
    // (a phone hands each kind over to its pictures at four fifths of the distance: on its small screen they
    // can't be told apart there, and each full tree is thousands of triangles)
    this.lod = quality === 'phone' ? 0.8 : 1;
    this.quality = quality; this.kinds = []; this.objects = []; this.culler = null;
    this.atlas = new ImpostorAtlas(quality);
  }

  // A kind: meshes (one InstancedMesh per part, the same copies), and for an impostor bake: [{ parts, scale,
  // small, name }] (more than one: pick(i) says which copy uses which, the maples green or orange), near / far
  // (m: handed over to the impostor between), shadow (culled copies still cast their shadow), post (more
  // changes to the impostor's shader: the forest's colour grade), per (other per-copy attributes), tintImpostor
  // (false: the copies' instance colours aren't put on their impostors).
  addKind(k) {
    k.entries = (k.bake ?? []).map((b) => this.atlas.add(b.parts, b));
    this.kinds.push(k);
    return k;
  }

  // A single prop (an Object3D that stays put): hidden whole while it's out of the view or behind the ground.
  addObject(obj, opts = {}) { this.objects.push({ obj, ...opts }); }

  // Bakes the atlas, makes the impostors and starts the culling. solids: for the heightmap of the whole map.
  async finish({ renderer, solids, root }) {
    if (this.atlas.list.length) this.atlas.bake(renderer);
    const sb = new THREE.Box3(), p = new THREE.Vector3(), a = solids.pos;
    for (let i = 0; i < a.length; i += 3) sb.expandByPoint(p.set(a[i], 0, a[i + 2]));
    const c = this.culler = new Culler(renderer, { heightAt: (x, z) => solids.ground(x, z, 1e4), bounds: [sb.min.x, sb.min.z, sb.max.x, sb.max.z], res: this.quality === 'low' ? 96 : 160 });
    for (const k of this.kinds) {
      const n = k.meshes[0].count, cast = k.meshes.some((m) => m.castShadow);
      const imps = k.entries.map((e) => {
        const m = impostorMesh(e, n, { post: k.post, key: e.name });
        m.castShadow = cast;
        if (k.meshes[0].instanceColor && k.tintImpostor !== false) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
        (k.root ?? root).add(m); return m;
      });
      let shadow = null;
      if (cast && k.entries.length) { // (a culled copy's shadow: its impostor, drawing no colour)
        shadow = impostorMesh(k.entries[0], n, { key: k.entries[0].name + '-shadow' });
        Object.assign(shadow.material, { colorWrite: false, depthWrite: false });
        shadow.castShadow = true; shadow.receiveShadow = false; shadow.name += '_shadow';
        (k.root ?? root).add(shadow);
      }
      c.add({ name: k.name, meshes: k.meshes, impostor: imps, pick: k.pick, shadow, near: (k.near ?? Infinity) * this.lod, far: (k.far ?? Infinity) * this.lod, per: k.per ?? [] });
    }
    for (const o of this.objects) c.addObject(o.obj, o);
    return this;
  }

  update(camera) { this.culler?.update(camera); }
  get stats() { return this.culler?.stats; }
}
