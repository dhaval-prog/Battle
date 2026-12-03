// Items lying on the ground: dropped from the bag, picked up again by walking up to them.
// Each one is a copy of the game's own model, laid flat (its thinnest side down) on the ground.
import * as THREE from 'three';

let nextId = 1;

export class Loot {
  constructor(scene) {
    this.scene = scene;
    this.items = []; // { id, kind, label, data, obj, at }
  }

  // Put a copy of `model` on the ground at `at` (world; y: the height of the floor), turned by `yaw`.
  // size: longest side in metres (else the model's own size).
  drop({ kind, label, data = {}, model, at, yaw = 0, size = null }) {
    const holder = new THREE.Group();
    if (model) {
      const o = model.clone(true);
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      o.scale.setScalar(1);
      o.visible = true;
      o.traverse((m) => { if (m.isMesh) { m.visible = true; m.castShadow = true; m.receiveShadow = true; } });
      const lay = new THREE.Group();
      lay.add(o);
      // Thinnest side down.
      let s = new THREE.Box3().setFromObject(lay).getSize(new THREE.Vector3());
      if (size) { o.scale.setScalar(size / Math.max(s.x, s.y, s.z)); s = new THREE.Box3().setFromObject(lay).getSize(new THREE.Vector3()); }
      if (s.x <= s.y && s.x <= s.z) lay.rotation.z = Math.PI / 2;
      else if (s.z <= s.y && s.z <= s.x) lay.rotation.x = -Math.PI / 2;
      lay.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(lay);
      const c = box.getCenter(new THREE.Vector3());
      lay.position.set(-c.x, -box.min.y + 0.003, -c.z);
      holder.add(lay);
    }
    holder.position.set(at.x, at.y ?? 0, at.z); // the field, or a floor of the village
    holder.rotation.y = yaw;
    this.scene.add(holder);
    const item = { id: nextId++, kind, label, data, obj: holder, at: holder.position.clone() };
    this.items.push(item);
    return item;
  }

  // Items within `r` metres of `pos` (ground distance, on about the same floor), nearest first.
  near(pos, r = 1.6) {
    return this.items
      .map((it) => ({ it, d: Math.hypot(it.at.x - pos.x, it.at.z - pos.z) }))
      .filter((x) => x.d < r && Math.abs(x.it.at.y - pos.y) < 1.2)
      .sort((a, b) => a.d - b.d)
      .map((x) => x.it);
  }

  // Off the ground (returns the item, or null if it was already gone).
  take(id) {
    const i = this.items.findIndex((it) => it.id === id);
    if (i < 0) return null;
    const [it] = this.items.splice(i, 1);
    it.obj.removeFromParent();
    return it;
  }
}
