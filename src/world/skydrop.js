// The drop at the start of a match: a plane (public/models/drop-plane.glb) flies across the map high up with
// you on board. Jump out where you like (or you are pushed out at the end of its run) and skydive all the way
// down, landing in a roll. The falling, turning and landing are the controller's (player/controller.js, `sky`);
// this is the plane and where the run goes.
import * as THREE from 'three';

// Inside the room, under its ceiling: alt: the plane's height (m); speed: its speed (m/s); side: how far to
// the side of the middle it may pass (m); plane: its length (m). Its run goes from one wall to the opposite
// one (start's `half`: how far the walls are from the middle; `back`: from the middle to the back wall, less
// where something hangs down there), where it's gone. start's `alt` (if given) sets its height.
export const DROP = { alt: 10, speed: 4, side: 6, plane: 4.5 };

const _at = new THREE.Vector3(), _back = new THREE.Vector3(), _j = new THREE.Vector3();

export class SkyDrop {
  constructor(scene, loader) {
    this.scene = scene;
    this.plane = new THREE.Group(); // its nose along +Z
    this.plane.visible = false;
    scene.add(this.plane);
    this.from = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, 1);
    this.t = 0; // seconds along the run
    this.run = 20; // its length (m): start
    this.flying = false;
    this.loader = loader;
    this.ready = null; // (the model: loaded once it's wanted, load(), not behind the home screen)
  }

  // The plane's model (with the match: main.js loadWorld). Once; the same promise after.
  load() {
    if (this.ready) return this.ready;
    const loader = this.loader;
    return (this.ready = Promise.all([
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
    ]).catch((e) => console.warn('sky drop models', e)));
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
    // (The light is kept in the scene all the time, off when the plane is gone: a light coming and going changes
    // how many lights every material is drawn with, and each of them would be compiled again, a long stall.)
    this._light = new THREE.PointLight(0xff8a3a, 0, r * 25, 2);
    this._lightAt = new THREE.Vector3(0, 0, -r * 2);
    this.scene.add(this._light);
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
    this._light.position.copy(this._lightAt);
    this.exhaust.localToWorld(this._light.position);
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
  // (speed: m/s, DROP.speed unless given: a bigger map can fly it faster, to keep the ride short)
  start(cx = 0, cz = 0, half = 11.5, { back = half, alt = DROP.alt, speed = DROP.speed } = {}) {
    this.speed = speed;
    const a = Math.random() * Math.PI * 2;
    this.dir.set(Math.sin(a), 0, Math.cos(a));
    const off = (Math.random() - 0.5) * 2 * DROP.side; // passes a little to the side of the middle
    // From its tail at one wall to its nose at the other: how far the walls are ahead and behind along the line.
    const px = Math.cos(a) * off, pz = -Math.sin(a) * off, d = this.dir;
    const wall = (sx, sz) => Math.min(Math.abs(d.x) > 1e-3 ? (half - px * sx) / Math.abs(d.x) : Infinity, Math.abs(d.z) > 1e-3 ? ((sz < 0 ? back : half) - pz * sz) / Math.abs(d.z) : Infinity);
    const ahead = wall(Math.sign(d.x), Math.sign(d.z)), behind = wall(-Math.sign(d.x), -Math.sign(d.z));
    this.run = Math.max(2, ahead + behind - DROP.plane);
    this.from.set(cx + px, alt, cz + pz).addScaledVector(d, DROP.plane / 2 - behind);
    this.t = 0;
    this.flying = true;
    this.plane.visible = true;
    this._place(0);
  }

  get length() { return this.run / (this.speed ?? DROP.speed); } // seconds
  get done() { return this.t >= this.length; }
  velocity(out) { return out.copy(this.dir).multiplyScalar(this.speed ?? DROP.speed); }
  // Where you sit (and drop from): under the middle of the plane.
  seat(out) { return out.copy(this.plane.position).y -= DROP.plane * 0.08; }

  _place(dt) {
    this.plane.position.copy(this.from).addScaledVector(this.dir, this.t * (this.speed ?? DROP.speed));
    this.plane.position.y += Math.sin(this.t * 1.4) * 0.12; // riding the air
    this.plane.rotation.set(Math.sin(this.t * 0.9) * 0.02, Math.atan2(this.dir.x, this.dir.z), Math.sin(this.t * 0.5) * 0.04, 'YXZ');
  }

  update(dt, effects) {
    if (this.flying) {
      this.t += dt;
      this._place(dt);
      this._burn(dt, effects);
      // At the far wall: gone.
      if (this.t > this.length + 0.1) this.stop();
    }
  }

  // A copy of the plane, its flames and glow (not its light or smoke), for another player's (net/remote.js).
  // Null until the model has loaded.
  copy() {
    if (!this.exhaust) return null;
    const p = this.plane.clone();
    p.visible = true;
    p.userData.flames = [];
    p.traverse((o) => { if (o.isMesh && this._flames.some((f) => f.geometry === o.geometry)) p.userData.flames.push(o); });
    return p;
  }

  stop() { this.flying = false; this.plane.visible = false; if (this._light) this._light.intensity = 0; }
}
