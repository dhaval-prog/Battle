// A flag on a pole, waving in the wind: a steel pole with a ball on top and a cloth that ripples (its
// vertices moved each frame: a travelling wave that grows towards the free end, plus a gentle flap).
import * as THREE from 'three';

const W = 1.8, H = 1.15, POLE = 3.4;

export class Flag {
  constructor(color) {
    this.group = new THREE.Group();
    this.group.name = 'flag';
    const steel = new THREE.MeshStandardMaterial({ color: 0xcfd3d6, metalness: 0.7, roughness: 0.35 });
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, POLE, 10), steel);
    pole.position.y = POLE / 2;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), steel);
    ball.position.y = POLE + 0.05;
    const geo = new THREE.PlaneGeometry(W, H, 16, 8);
    geo.translate(W / 2 + 0.05, POLE - H / 2 - 0.12, 0);
    this.cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.85 }));
    for (const m of [pole, ball, this.cloth]) { m.castShadow = true; m.receiveShadow = true; this.group.add(m); }
    this.base = Float32Array.from(geo.attributes.position.array);
    this.t = Math.random() * 10;
  }

  // Wind from the side the cloth streams to (it flies along the group's +x).
  update(dt) {
    this.t += dt;
    const P = this.cloth.geometry.attributes.position, a = P.array, b = this.base, t = this.t;
    for (let i = 0; i < P.count; i++) {
      const x = b[i * 3] - 0.05, y = b[i * 3 + 1], k = Math.max(0, x / W); // 0 at the pole, 1 at the end
      const wave = Math.sin(x * 3.4 - t * 6.5 + y * 0.8) * 0.16 + Math.sin(x * 7.1 - t * 9.3) * 0.05;
      a[i * 3] = b[i * 3] - k * k * 0.08 * (1 + Math.sin(t * 1.3)); // the end pulled in a little as it flaps
      a[i * 3 + 1] = y - k * k * 0.1;                                // and droops a touch
      a[i * 3 + 2] = wave * k;
    }
    P.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
  }
}
