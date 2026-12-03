// Broken glass: a burst of shards from a pane, thrown the way the shot (or grenade) went, that fall,
// skitter on the floor and lie there a while before fading.
import * as THREE from 'three';

const MAX = 240;
const LIFE = 14; // seconds on the floor before they're gone
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler();

export class Shards {
  constructor(scene, ground) {
    this.ground = ground; // (x, z, y) -> floor height under a point
    const g = new THREE.BufferGeometry();
    // A thin, uneven triangle of glass (both faces).
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0.15, 0, 0.35, 1, 0, 0, 0, 0, 0.35, 1, 0, 1, 0.15, 0], 3));
    g.translate(-0.45, -0.38, 0);
    g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xb9cfd6, roughness: 0.05, metalness: 0.6, transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(g, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.list = [];
  }

  // A pane (its world box) breaks where it was hit, the force going along dir.
  burst(box, at, dir, n = 34) {
    const size = box.getSize(_s);
    const thin = size.x < size.z ? 'x' : 'z'; // the pane's plane is across its thin side
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(
        thin === 'x' ? at.x : THREE.MathUtils.lerp(box.min.x, box.max.x, Math.random()),
        THREE.MathUtils.lerp(box.min.y, box.max.y, Math.random()),
        thin === 'z' ? at.z : THREE.MathUtils.lerp(box.min.z, box.max.z, Math.random()));
      // Near the hit they fly with the shot; further out they mostly drop.
      const near = Math.max(0, 1 - p.distanceTo(at) / 0.6);
      const v = dir.clone().multiplyScalar((0.6 + near * 3.2) * (0.5 + Math.random()));
      v.x += (Math.random() - 0.5) * 0.8; v.z += (Math.random() - 0.5) * 0.8; v.y += Math.random() * 0.8 - 0.2;
      const s = 0.02 + Math.random() ** 2 * 0.09;
      this.list.push({ p, v, rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        spin: new THREE.Vector3((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22), s, age: 0, rest: false });
    }
    while (this.list.length > MAX) this.list.shift();
  }

  update(dt) {
    const L = this.list;
    for (let i = L.length - 1; i >= 0; i--) {
      const d = L[i];
      d.age += dt;
      if (d.age > LIFE) { L.splice(i, 1); continue; }
      if (d.rest) continue;
      d.v.y -= 9.81 * dt;
      d.p.addScaledVector(d.v, dt);
      d.rot.addScaledVector(d.spin, dt);
      const floor = this.ground(d.p.x, d.p.z, d.p.y + 0.05) + 0.003;
      if (d.p.y <= floor) {
        d.p.y = floor;
        if (Math.abs(d.v.y) > 0.8) { d.v.y *= -0.25; d.v.x *= 0.5; d.v.z *= 0.5; d.spin.multiplyScalar(0.4); }
        else { d.rest = true; d.rot.x = Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1); } // flat on the floor
      }
    }
    const n = Math.min(L.length, MAX);
    for (let i = 0; i < n; i++) {
      const d = L[i];
      const fade = d.age > LIFE - 2 ? (LIFE - d.age) / 2 : 1;
      _m.compose(d.p, _q.setFromEuler(_e.set(d.rot.x, d.rot.y, d.rot.z)), _s.setScalar(d.s * fade));
      this.mesh.setMatrixAt(i, _m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
