// The drop at the start of a match: a plane (public/models/drop-plane.glb) flies across the map high up with
// you on board. Jump out where you like (or you are pushed out at the end of its run), fall face down, then
// open the parachute (public/models/parachute.glb; it opens by itself low down) and steer it to the ground.
// The falling and gliding are the controller's (player/controller.js, `sky`); this is the plane, the canopy
// and where the run goes.
import * as THREE from 'three';

// alt: the plane's height (m); speed: its speed (m/s); run: how long its path is (m), centred near the
// middle of the map; plane: its length (m); chute: the canopy's width (m).
export const DROP = { alt: 140, speed: 30, run: 620, plane: 15, chute: 5.2 };

const ease = (x) => x * x * (3 - 2 * x);

export class SkyDrop {
  constructor(scene, loader) {
    this.scene = scene;
    this.plane = new THREE.Group(); // its nose along +Z
    this.plane.visible = false;
    scene.add(this.plane);
    this.chute = new THREE.Group(); // on the player's back: the lines' ends at the shoulders, the canopy above and ahead
    this.chute.visible = false;
    this.canopy = new THREE.Group();
    this.chute.add(this.canopy);
    this.from = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, 1);
    this.t = 0; // seconds along the run
    this.flying = false;
    this._open = 0; this._opening = false; this._folding = 0;
    this.ready = Promise.all([
      loader.loadAsync('/models/drop-plane.glb').then((g) => {
        const m = g.scene;
        // (The model is about 1.8 long, nose along -X.)
        const b = new THREE.Box3().setFromObject(m), size = b.getSize(new THREE.Vector3());
        m.scale.setScalar(DROP.plane / size.x);
        m.rotation.y = Math.PI / 2;
        m.position.copy(b.getCenter(new THREE.Vector3()).multiplyScalar(-DROP.plane / size.x)).applyAxisAngle(THREE.Object3D.DEFAULT_UP, Math.PI / 2);
        m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
        this.plane.add(m);
      }),
      loader.loadAsync('/models/parachute.glb').then((g) => {
        const m = g.scene;
        // (About 1.9 wide along X, the canopy towards +Z and up, the lines' ends low at the back, -Z.)
        const b = new THREE.Box3().setFromObject(m), k = DROP.chute / b.getSize(new THREE.Vector3()).x;
        m.scale.setScalar(k);
        // The lines' ends (the lowest point) at the group's origin.
        m.position.set(-(b.min.x + b.max.x) / 2 * k, -b.min.y * k, -b.min.z * k);
        m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; for (const mt of [].concat(o.material)) mt.side = THREE.DoubleSide; } });
        this.canopy.add(m);
      }),
    ]).catch((e) => console.warn('sky drop models', e));
  }

  // A new run: straight across near the middle (cx, cz), from a random side.
  start(cx = 0, cz = 0) {
    const a = Math.random() * Math.PI * 2;
    this.dir.set(Math.sin(a), 0, Math.cos(a));
    const off = (Math.random() - 0.5) * 80; // passes up to 40 m to the side of the middle
    this.from.set(cx + Math.cos(a) * off, DROP.alt, cz - Math.sin(a) * off).addScaledVector(this.dir, -DROP.run / 2);
    this.t = 0;
    this.flying = true;
    this.plane.visible = true;
    this._place(0);
  }

  get length() { return DROP.run / DROP.speed; } // seconds
  get done() { return this.t >= this.length; }
  velocity(out) { return out.copy(this.dir).multiplyScalar(DROP.speed); }
  // Where you sit (and drop from): under the middle of the plane.
  seat(out) { return out.copy(this.plane.position).y -= 1.2; }

  _place(dt) {
    this.plane.position.copy(this.from).addScaledVector(this.dir, this.t * DROP.speed);
    this.plane.position.y += Math.sin(this.t * 0.7) * 0.6; // riding the air
    this.plane.rotation.set(Math.sin(this.t * 0.9) * 0.02, Math.atan2(this.dir.x, this.dir.z), Math.sin(this.t * 0.5) * 0.04, 'YXZ');
  }

  update(dt) {
    if (this.flying) {
      this.t += dt;
      this._place(dt);
      // Off the far side of the map: gone.
      if (this.t > this.length + 12) { this.flying = false; this.plane.visible = false; }
    }
    this._updateChute(dt);
  }

  // ---- the parachute ------------------------------------------------------------------------------------
  // Opens (unfolds out of the pack over half a second) on `on` (the player's root); folds and drops away on
  // landing.
  openChute(on) {
    on.add(this.chute);
    this.chute.position.set(0, 1.45, -0.12); // the lines' ends at the shoulders
    this.chute.visible = true;
    this._open = 0; this._opening = true; this._folding = 0;
  }

  foldChute() {
    if (!this.chute.visible || this._folding) return;
    this.scene.attach(this.chute); // (left where you landed)
    this._opening = false;
    this._folding = 0.001;
  }

  hideChute() { this.chute.visible = false; this._opening = false; this._folding = 0; this.chute.removeFromParent(); }

  _updateChute(dt) {
    if (!this.chute.visible) return;
    const c = this.canopy;
    if (this._opening) {
      this._open = Math.min(1, this._open + dt / 0.55);
      const e = this._open, s = ease(e);
      // Out of the pack: narrow and long first, then wide, with a little overshoot as it fills.
      const fill = s + Math.sin(e * Math.PI) * 0.12;
      c.scale.set(0.15 + 0.85 * fill, 0.3 + 0.7 * s, 0.4 + 0.6 * fill);
      c.rotation.x = (1 - s) * 0.9; // swings up from behind
      if (e >= 1) this._opening = false;
    } else if (this._folding) {
      this._folding += dt / 0.9;
      const e = Math.min(1, this._folding);
      // Collapses and falls behind.
      c.scale.set(1 - 0.7 * e, 1 - 0.8 * e, 1 - 0.5 * e);
      c.rotation.x = -e * 1.2;
      c.position.y = -e * 1.2;
      if (e >= 1) { this.hideChute(); c.position.y = 0; c.rotation.x = 0; c.scale.setScalar(1); }
    } else {
      // In the air: it breathes a little.
      const t = performance.now() / 1000;
      c.scale.set(1 + Math.sin(t * 2.1) * 0.015, 1, 1 + Math.sin(t * 1.7 + 1) * 0.02);
    }
  }

  // Swing with the turns (roll, rad) and pitch with the speed.
  sway(roll, pitch) {
    this.chute.rotation.z += (roll - this.chute.rotation.z) * 0.1;
    this.chute.rotation.x += (pitch - this.chute.rotation.x) * 0.1;
  }

  stop() { this.flying = false; this.plane.visible = false; this.hideChute(); }
}
