// The CPU soldiers' (and other players') muzzle-flash light: a few lights shared by all of them instead of one
// each. Every light in the scene is worked through for every lit pixel, every frame, even when it is dark, and
// a light added or taken away has every material compiled again (a long stall); so a fixed few stay in the
// scene, and each frame the flashes nearest the camera get them.
//   flashLights.attach(scene); a character firing: flashLights.flash(owner, worldPos, intensity);
//   every frame: flashLights.update(dt, camera.position).
import * as THREE from 'three';

const N = 2; // lights shared
const HOLD = 0.06; // s a flash's light stays on without being renewed (a far soldier is animated every few frames)

export const flashLights = {
  lights: [],
  on: new Map(), // owner -> { p (world position), i (intensity), left (s) }
  attach(scene) {
    if (!this.lights.length) for (let k = 0; k < N; k++) this.lights.push(new THREE.PointLight(0xffb060, 0, 6, 1.5));
    for (const l of this.lights) if (l.parent !== scene) scene.add(l);
  },
  flash(owner, p, i) {
    const f = this.on.get(owner);
    if (f) { f.p.copy(p); f.i = i; f.left = HOLD; } else this.on.set(owner, { p: p.clone(), i, left: HOLD });
  },
  update(dt, cam) {
    const list = [];
    for (const [k, f] of this.on) { f.left -= dt; if (f.left <= 0) this.on.delete(k); else { f.d = f.p.distanceToSquared(cam); list.push(f); } }
    if (list.length > N) list.sort((a, b) => a.d - b.d);
    this.lights.forEach((l, k) => {
      const f = list[k];
      l.intensity = f ? f.i : 0;
      if (f) l.position.copy(f.p);
    });
  },
};
