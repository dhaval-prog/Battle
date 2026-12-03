// Thrown grenades: fly in an arc, bounce and roll on the ground, then explode
// when the fuse runs out.
import * as THREE from 'three';

const GRAVITY = 12;
const RADIUS = 0.05;
export const FUSE = 2.6; // seconds from release to explosion

export class Grenades {
  constructor(scene, model, effects) {
    this.scene = scene;
    this.model = model; // grenade mesh (origin at its centre) or null
    this.effects = effects;
    this.live = [];
  }

  // A grenade object to hold in a hand (simple ball if no model loaded).
  makeMesh() {
    if (this.model) {
      const g = this.model.clone();
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      return g;
    }
    const m = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3c4a2a, roughness: 0.7 }));
    m.castShadow = true;
    return m;
  }

  // Take `mesh` (currently in a hand) and launch it from where it is.
  throw(mesh, velocity) {
    this.scene.attach(mesh); // keep its world position/rotation
    this.live.push({
      mesh,
      vel: velocity.clone(),
      spin: new THREE.Vector3(8 + Math.random() * 6, Math.random() * 4, Math.random() * 4),
      fuse: FUSE,
    });
  }

  update(dt, listener) {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      g.fuse -= dt;
      if (g.fuse <= 0) {
        this.scene.remove(g.mesh);
        this.effects.explode(g.mesh.position.clone().setY(Math.max(g.mesh.position.y, 0.05)), listener);
        this.live.splice(i, 1);
        continue;
      }
      const p = g.mesh.position;
      g.vel.y -= GRAVITY * dt;
      p.addScaledVector(g.vel, dt);
      if (p.y < RADIUS) {
        // Bounce, losing energy; roll to a stop.
        p.y = RADIUS;
        g.vel.y = Math.abs(g.vel.y) > 1 ? -g.vel.y * 0.35 : 0;
        g.vel.x *= 0.65;
        g.vel.z *= 0.65;
        g.spin.multiplyScalar(0.6);
      }
      if (p.y <= RADIUS + 1e-3) {
        const f = Math.exp(-2.5 * dt); // ground friction
        g.vel.x *= f;
        g.vel.z *= f;
      }
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
    }
  }
}
