// Red aiming arc for grenades: a camera-facing ribbon from the throwing hand
// to where the grenade first lands, plus a ring on the ground there.
import * as THREE from 'three';

const MAX = 200; // points
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _t = new THREE.Vector3(), _c = new THREE.Vector3();

export class Trajectory {
  constructor(scene) {
    const geo = (this.geo = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const fade = new Float32Array(MAX * 2);
    geo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < MAX - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: `attribute float aFade; varying float vF; void main() { vF = aFade; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vF; void main() { gl_FragColor = vec4(1.0, 0.13, 0.08, 0.9 * vF); }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    this.line = new THREE.Mesh(geo, mat);
    this.line.frustumCulled = false;
    this.line.renderOrder = 5;

    // Landing marker: a red ring and a faint disc.
    this.marker = new THREE.Group();
    const flat = (g) => g.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(flat(new THREE.RingGeometry(0.42, 0.55, 40)), new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.9, depthWrite: false }));
    const disc = new THREE.Mesh(flat(new THREE.CircleGeometry(0.42, 40)), new THREE.MeshBasicMaterial({ color: 0xff2a14, transparent: true, opacity: 0.18, depthWrite: false }));
    this.marker.add(ring, disc);
    this.marker.renderOrder = 5;
    this.group = new THREE.Group();
    this.group.add(this.line, this.marker);
    this.group.visible = false;
    this.group.userData.noAO = true; // an overlay: no ambient occlusion from it
    scene.add(this.group);
  }

  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }

  // points: arc from the hand; the last one is where it lands.
  update(points, camera) {
    const n = Math.min(points.length, MAX);
    const P = this.geo.attributes.position.array;
    const F = this.geo.attributes.aFade.array;
    for (let i = 0; i < n; i++) {
      const p = points[i];
      _t.subVectors(points[Math.min(i + 1, n - 1)], points[Math.max(i - 1, 0)]).normalize();
      _c.subVectors(camera.position, p);
      const w = 0.025 + _c.length() * 0.004; // thicker further away so it stays visible
      _a.crossVectors(_t, _c).normalize().multiplyScalar(w);
      _b.copy(p).add(_a);
      _a.multiplyScalar(-1).add(p);
      P.set([_a.x, _a.y, _a.z, _b.x, _b.y, _b.z], i * 6);
      const f = Math.min(1, 0.35 + i / 3); // fade in out of the hand
      F[i * 2] = F[i * 2 + 1] = f;
    }
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aFade.needsUpdate = true;
    const land = points[n - 1];
    if (land) {
      this.marker.position.set(land.x, 0.02, land.z);
      // Grow with distance so the ring is still easy to see far away.
      this.marker.scale.setScalar(Math.max(1, camera.position.distanceTo(this.marker.position) * 0.08));
    }
  }
}
