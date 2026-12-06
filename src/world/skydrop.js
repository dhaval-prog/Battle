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
const _at = new THREE.Vector3(), _back = new THREE.Vector3(), _j = new THREE.Vector3();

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
    this._open = 0; this._opening = false; this._folding = 0; this._bank = 0;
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
        this._addExhaust(m);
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

  // The fire out of the back: the nozzle found in the model (the middle and size of its last few cm at the
  // tail), a flame of three cones (a white-hot core, a yellow one, a long orange one fading out), a glow and an
  // orange light on the tail; fire and smoke particles stream back from it (update).
  _addExhaust(m) {
    this.plane.updateMatrixWorld(true);
    const v = new THREE.Vector3(), pts = [];
    let minZ = Infinity;
    m.traverse((o) => {
      if (!o.isMesh) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); pts.push(v.clone()); minZ = Math.min(minZ, v.z); }
    });
    const tail = pts.filter((p) => p.z < minZ + 0.35);
    const c = tail.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(tail.length || 1);
    let r = 0; for (const p of tail) r = Math.max(r, Math.hypot(p.x - c.x, p.y - c.y));
    r = THREE.MathUtils.clamp(r * 0.8, 0.2, 0.8);
    const ex = new THREE.Group();
    ex.position.set(c.x, c.y, minZ + 0.05);
    this.plane.add(ex);
    const grad = (stops) => {
      const cv = document.createElement('canvas'); cv.width = 4; cv.height = 128;
      const g = cv.getContext('2d'), lg = g.createLinearGradient(0, 0, 0, 128);
      for (const [o, col] of stops) lg.addColorStop(1 - o, col); // (the stops from the nozzle: the bottom of the picture)
      g.fillStyle = lg; g.fillRect(0, 0, 4, 128);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
    };
    const cone = (len, rad, stops) => {
      const geo = new THREE.ConeGeometry(rad, len, 20, 1, true);
      geo.rotateX(Math.PI); // (its point down)
      geo.translate(0, -len / 2, 0); // (its wide end at the nozzle, the point along -y)
      geo.rotateX(Math.PI / 2); // (-y -> -z: backwards out of the tail)
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: grad(stops), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
      ex.add(mesh);
      return mesh;
    };
    this._flames = [
      cone(r * 9, r * 1.05, [[0, 'rgba(255,140,40,.9)'], [0.35, 'rgba(255,90,20,.55)'], [1, 'rgba(160,30,5,0)']]),
      cone(r * 5, r * 0.8, [[0, 'rgba(255,230,120,1)'], [0.5, 'rgba(255,150,40,.6)'], [1, 'rgba(255,90,20,0)']]),
      cone(r * 2.4, r * 0.5, [[0, 'rgba(255,255,245,1)'], [0.6, 'rgba(200,220,255,.7)'], [1, 'rgba(150,180,255,0)']]),
    ];
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,200,110,1)'); rg.addColorStop(0.35, 'rgba(255,120,40,.45)'); rg.addColorStop(1, 'rgba(255,80,20,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    const gt = new THREE.CanvasTexture(cv); gt.colorSpace = THREE.SRGBColorSpace;
    this._glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: gt, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this._glow.scale.setScalar(r * 7);
    this._glow.position.z = -r * 0.6;
    ex.add(this._glow);
    this._light = new THREE.PointLight(0xff8a3a, 30, r * 25, 2);
    this._light.position.z = -r * 2;
    ex.add(this._light);
    this.exhaust = ex;
    this._r = r;
    this._puff = 0;
  }

  // Flicker, and fire and smoke streaming back (effects: fx/explosion.js Effects).
  _burn(dt, effects) {
    if (!this.exhaust) return;
    const t = performance.now() / 1000, n = (k) => Math.sin(t * k) * 0.5 + Math.sin(t * k * 2.7 + 1.3) * 0.3 + (Math.random() - 0.5) * 0.4;
    this._flames.forEach((f, i) => f.scale.set(1 + n(19 + i) * 0.1, 1 + n(23 + i) * 0.1, 1 + n(31 + i * 3) * (0.18 - i * 0.04)));
    this._glow.material.opacity = 0.75 + n(27) * 0.2;
    this._light.intensity = 26 + n(17) * 8;
    if (!effects) return;
    // Fire puffs a short way back, then dark smoke left hanging in the air behind.
    const at = this.exhaust.getWorldPosition(_at), back = _back.copy(this.dir).multiplyScalar(-1), r = this._r;
    this._puff += dt * 90;
    while (this._puff >= 1) {
      this._puff -= 1;
      const k = Math.random();
      const pos = at.clone().addScaledVector(back, r * (1 + 4 * k)).add(_j.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(r * 0.6));
      const vel = this.velocity(new THREE.Vector3()).addScaledVector(back, 6 + Math.random() * 4);
      effects.fire.spawn({ pos, vel, life: 0.14 + Math.random() * 0.1, size: r * (1.3 - k * 0.5), size1: r * (2 + k), alpha: 0.7, color: [1, 0.75, 0.45], color1: [1, 0.4, 0.15], fadeIn: 0.05, fadeOut: 0.7 });
      if (Math.random() < 0.2) {
        effects.smoke.spawn({ pos: at.clone().addScaledVector(back, r * 6), vel: back.clone().multiplyScalar(3 + Math.random() * 2).add(_j.set(Math.random() - 0.5, Math.random() * 0.6, Math.random() - 0.5)),
          life: 2.5 + Math.random() * 1.5, size: r * 2.2, size1: r * 9, drag: 0.6, alpha: 0.45, color: [0.32, 0.3, 0.29], color1: [0.6, 0.58, 0.56], fadeIn: 0.08, fadeOut: 0.6, wind: 1 });
      }
    }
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

  update(dt, effects) {
    if (this.flying) {
      this.t += dt;
      this._place(dt);
      this._burn(dt, effects);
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
    this._open = 0; this._opening = true; this._folding = 0; this._bank = 0;
    this.chute.rotation.set(0, 0, 0);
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
      // In the air: it breathes a little. Steering (_bank): the whole rig banks into the turn about the pilot's
      // hands, the canopy turns into it ahead of the pilot and its inner wing, pulled down, folds in a little
      // while the fabric ripples in the wind.
      const t = performance.now() / 1000, b = this._bank, ab = Math.abs(b);
      const ripple = Math.sin(t * 9.5) * 0.012 + Math.sin(t * 13.7 + 1) * 0.008;
      c.scale.set(1 + Math.sin(t * 2.1) * 0.015 - ab * 0.06 + ripple * ab, 1 + ripple * (0.5 + ab), 1 + Math.sin(t * 1.7 + 1) * 0.02 + ripple * ab);
      c.rotation.set(-ab * 0.12, -b * 0.22, b * 0.12);
    }
  }

  // Steering (bank: -1 left .. 1 right, roll: the pilot's swing, rad): the canopy banks with the pilot, about
  // the hands on the lines.
  steer(bank, roll) {
    this._bank = bank;
    this.chute.rotation.z = roll;
    this.chute.position.x = 0.65 * Math.sin(roll); // (it hangs from above the hands: pivot 0.65 m above the shoulders)
    this.chute.position.y = 1.45 + 0.65 * (1 - Math.cos(roll));
  }

  stop() { this.flying = false; this.plane.visible = false; this.hideChute(); }
}
