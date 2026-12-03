// Effects shared by everything that bangs or burns: the particle systems
// (fire + smoke flipbooks), marks on the ground, and the grenade explosion
// itself: flash, fireball, sparks, dirt column, dust shockwave ring,
// dark smoke, lingering smoke drifting in the wind, flying clods, scorch
// mark, light burst, camera shake and sound.
import * as THREE from 'three';
import { Particles, Decals } from './particles.js';
import { play } from './audio.js';

export { unlockAudio } from './audio.js';

function canvasTex(size, paint) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// White = no mark (the decals multiply the ground colour).
const SCORCH_TEX = canvasTex(256, (g, S) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  for (let k = 0; k < 26; k++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * S * 0.22;
    const x = S / 2 + Math.cos(a) * r, y = S / 2 + Math.sin(a) * r, rad = S * (0.12 + Math.random() * 0.2);
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, 'rgba(30,26,22,0.35)');
    grd.addColorStop(1, 'rgba(30,26,22,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  }
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(20,16,12,0.85)');
  grd.addColorStop(0.45, 'rgba(45,38,30,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
});
const HOLE_TEX = canvasTex(64, (g, S) => {
  g.fillStyle = '#fff';
  g.fillRect(0, 0, S, S);
  const grd = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grd.addColorStop(0, 'rgba(15,12,10,1)');
  grd.addColorStop(0.25, 'rgba(40,32,24,0.9)');
  grd.addColorStop(0.55, 'rgba(90,75,55,0.35)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);
});

const clodGeo = new THREE.DodecahedronGeometry(0.035, 0);
const clodMat = new THREE.MeshStandardMaterial({ color: 0x3a3024, roughness: 1 });
const rand = (a, b) => a + Math.random() * (b - a);
const dirIn = (spread, up) => new THREE.Vector3(rand(-spread, spread), up, rand(-spread, spread)).normalize();

export class Effects {
  constructor(scene) {
    this.scene = scene;
    const loader = new THREE.TextureLoader();
    // Fire colours are stored as sRGB; smoke brightness is stored as plain
    // (linear) values, premultiplied by alpha.
    const tex = (url, srgb) => {
      const t = loader.load(url);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      return t;
    };
    this.fire = new Particles(scene, { map: tex('/fx/fire.webp', true), additive: true, max: 160, soft: 0.5, intensity: 3, renderOrder: 3 });
    this.smoke = new Particles(scene, { map: tex('/fx/smoke.webp', false), max: 600, soft: 0.45, renderOrder: 2 });
    this.scorch = new Decals(scene, { map: SCORCH_TEX, max: 12, life: 30, fade: 6 });
    this.holes = new Decals(scene, { map: HOLE_TEX, max: 150, life: 20, fade: 4 });
    this.items = []; // short-lived meshes/lights: { obj, life, age, update(age, dt) }
    this.shake = 0; // camera shake amount, decays
    this.onShockwave = null; // (pos) => void, for the screen ripple
    // The blast lights and clods live in the scene for good, switched off / hidden when unused:
    // adding a light changes every material's shader, and the first use of a new material
    // compiles it, both of which froze the frame of each explosion.
    this.flash = new THREE.PointLight(0xffd7a0, 0, 30, 1.6);
    this.glow = new THREE.PointLight(0xff7a30, 0, 18, 1.6);
    scene.add(this.flash, this.glow);
    this.clods = [];
    for (let i = 0; i < 40; i++) {
      const m = new THREE.Mesh(clodGeo, clodMat);
      m.castShadow = true;
      m.visible = false;
      m.frustumCulled = false;
      m.userData.v = new THREE.Vector3();
      m.userData.spin = new THREE.Vector3();
      scene.add(m);
      this.clods.push(m);
    }
    this._clodNext = 0;
  }

  // Shows every pooled object once so the renderer can compile its shaders before play.
  warmup(on) {
    for (const m of this.clods) m.visible = on;
    this.flash.intensity = this.glow.intensity = on ? 0.001 : 0;
  }

  _add(obj, life, update, done) {
    this.items.push({ obj, life, age: 0, update, done });
  }

  // surface: { point, normal } of a floor or wall of the village under it (else the mark is on the field).
  explode(pos, camera, surface = null) {
    const P = (x = 0, y = 0, z = 0) => new THREE.Vector3(pos.x + x, pos.y + y, pos.z + z);

    // Flash: one huge, very bright fire frame.
    this.fire.spawn({ pos: P(0, 0.5, 0), size: 2.2, size1: 4.5, life: 0.16, frame0: 0, frame1: 4, color: [1.4, 1.25, 1.1], fadeIn: 0.01, fadeOut: 0.2 });
    // Fireball: a few overlapping animated fire puffs.
    for (let i = 0; i < 8; i++) {
      const d = dirIn(1, rand(0.3, 1.1));
      this.fire.spawn({
        pos: P(d.x * 0.3, 0.35 + d.y * 0.3, d.z * 0.3), vel: d.multiplyScalar(rand(2.5, 5.5)), drag: 4.5, gravity: 1.5,
        size: rand(1.0, 1.6), size1: rand(2.6, 3.8), grow: 0.35, life: rand(0.75, 1.15), delay: rand(0, 0.07),
        spin: rand(-1, 1), fadeIn: 0.02, fadeOut: 0.55,
      });
    }
    // Sparks.
    for (let i = 0; i < 26; i++) {
      const d = dirIn(1, rand(0.1, 1.2));
      this.fire.spawn({
        pos: P(0, 0.3, 0), vel: d.multiplyScalar(rand(7, 16)), drag: 1.2, gravity: -9.8,
        size: rand(0.08, 0.14), size1: 0.03, life: rand(0.35, 0.8), frame0: 0, frame1: 2, color: [1.6, 1.2, 0.8], fadeIn: 0.01, fadeOut: 0.6,
      });
    }
    // Dirt column thrown up.
    for (let i = 0; i < 14; i++) {
      const d = dirIn(0.28, 1);
      this.smoke.spawn({
        pos: P(rand(-0.2, 0.2), 0.3, rand(-0.2, 0.2)), vel: d.multiplyScalar(rand(6, 12)), drag: 0.9, gravity: -9,
        size: rand(0.3, 0.5), size1: rand(1.1, 1.7), life: rand(1.0, 1.6), frame0: 0, frame1: 40,
        color: [0.24, 0.19, 0.14], color1: [0.42, 0.37, 0.3], alpha: 0.95, fadeIn: 0.02, fadeOut: 0.5, spin: rand(-1, 1),
      });
    }
    // Shockwave dust ring rolling out across the ground.
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + rand(-0.1, 0.1);
      const d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      this.smoke.spawn({
        pos: P(d.x * 0.5, 0.45, d.z * 0.5), vel: d.multiplyScalar(rand(9, 13)).setY(rand(0.2, 0.8)), drag: 3.2, gravity: 0.2,
        size: rand(0.7, 1.0), size1: rand(2.4, 3.2), grow: 0.4, life: rand(1.6, 2.4), frame0: 8, frame1: 63,
        color: [0.55, 0.48, 0.38], color1: [0.66, 0.62, 0.55], alpha: 0.6, fadeIn: 0.03, fadeOut: 0.35, wind: 0.4, spin: rand(-0.5, 0.5),
      });
    }
    // Dark smoke billowing up from the fireball.
    for (let i = 0; i < 14; i++) {
      const d = dirIn(1, rand(0.6, 1.6));
      this.smoke.spawn({
        pos: P(d.x * 0.5, 0.6 + d.y * 0.3, d.z * 0.5), vel: d.multiplyScalar(rand(1.8, 3.6)), drag: 1.3, gravity: 0.45,
        size: rand(1.2, 1.8), size1: rand(3.8, 5.2), grow: 0.4, life: rand(3, 4.5), delay: rand(0.08, 0.3),
        color: [0.2, 0.18, 0.16], color1: [0.5, 0.48, 0.45], alpha: 0.9, fadeIn: 0.08, fadeOut: 0.5, wind: 0.35, spin: rand(-0.3, 0.3),
      });
    }
    // Lingering smoke: slow, pale, drifts away with the wind for ~10 s.
    for (let i = 0; i < 9; i++) {
      const d = dirIn(1, rand(0.2, 0.7));
      this.smoke.spawn({
        pos: P(d.x * 1.2, 0.8 + rand(0, 1.2), d.z * 1.2), vel: d.multiplyScalar(rand(0.2, 0.6)), drag: 0.4, gravity: 0.08,
        size: rand(2.5, 3.5), size1: rand(6, 8), grow: 0.6, life: rand(8, 10.5), delay: rand(0.7, 1.6), frame0: 16, frame1: 63,
        color: [0.62, 0.6, 0.57], alpha: 0.38, fadeIn: 0.15, fadeOut: 0.45, wind: 1, spin: rand(-0.15, 0.15),
      });
    }
    // Dirt clods (from the pool; the oldest are reused).
    for (let i = 0; i < 20; i++) {
      const m = this.clods[this._clodNext];
      this._clodNext = (this._clodNext + 1) % this.clods.length;
      const v = m.userData.v.set(rand(-6, 6), rand(4, 11), rand(-6, 6));
      const spin = m.userData.spin.set(rand(-12, 12), rand(-12, 12), rand(-12, 12));
      m.userData.rest = false;
      m.userData.gen = (m.userData.gen ?? 0) + 1;
      const gen = m.userData.gen;
      m.visible = true;
      m.position.copy(P(0, 0.15, 0));
      m.scale.setScalar(rand(0.6, 1.6));
      this._add(m, rand(2.5, 4), (a, dt) => {
        if (m.userData.gen !== gen || m.userData.rest) return;
        v.y -= 18 * dt;
        m.position.addScaledVector(v, dt);
        if (m.position.y < 0.02) {
          m.position.y = 0.02;
          if (Math.abs(v.y) < 1.5) m.userData.rest = true;
          v.multiplyScalar(0.3);
          v.y = Math.abs(v.y);
        }
        m.rotation.x += spin.x * dt;
        m.rotation.z += spin.z * dt;
      }, () => { if (m.userData.gen === gen) m.visible = false; });
    }
    // Light: white-hot flash, then an orange glow from the fireball (the newest blast owns them).
    const { flash, glow } = this;
    const owner = (this._lightGen = (this._lightGen ?? 0) + 1);
    flash.position.copy(P(0, 0.8, 0));
    glow.position.copy(P(0, 1.2, 0));
    this._add(flash, 0.25, (a) => { if (this._lightGen === owner) flash.intensity = 120 * Math.pow(1 - a / 0.25, 2); },
      () => { if (this._lightGen === owner) flash.intensity = 0; });
    this._add(glow, 1.1, (a) => { if (this._lightGen === owner) glow.intensity = 25 * Math.pow(1 - a / 1.1, 1.5); },
      () => { if (this._lightGen === owner) glow.intensity = 0; });

    this.scorch.add(surface ? surface.point : pos, rand(3, 3.8), surface?.normal ?? null);
    if (this.world) this._ceilingDust(pos);

    // Shake + sound fall off with distance from the camera.
    const dist = camera ? camera.position.distanceTo(pos) : 10;
    this.shake = Math.max(this.shake, Math.min(1, 6 / (dist + 2)));
    play('boom', { volume: 1, pos, camera, wet: 0.45, echo: 0.55 });
    this.onShockwave?.(pos);
  }

  // Indoors the blast shakes the ceiling: dust and plaster grit sift down over the room for a
  // few seconds (only where there is a ceiling within 7 m above).
  _ceilingDust(pos) {
    const at = new THREE.Vector3();
    for (let i = 0; i < 36; i++) {
      const r = Math.sqrt(Math.random()) * 4.5, a = Math.random() * Math.PI * 2;
      at.set(pos.x + Math.cos(a) * r, 0, pos.z + Math.sin(a) * r);
      const ceil = this.world.ceilingAt(at.x, at.z, pos.y + 0.5);
      if (ceil > pos.y + 7) continue;
      at.y = ceil - 0.05;
      const near = 1 - r / 4.5;
      // A falling veil of fine dust.
      this.smoke.spawn({
        pos: at, vel: new THREE.Vector3(rand(-0.1, 0.1), -rand(0.4, 1.0), rand(-0.1, 0.1)), drag: 0.6, gravity: -0.8,
        size: rand(0.2, 0.4), size1: rand(1.0, 1.8), grow: 0.5, life: rand(2.2, 3.8), delay: rand(0.05, 0.5) + (1 - near) * 0.3,
        frame0: 10, frame1: 50, color: [0.62, 0.6, 0.56], alpha: 0.35 + near * 0.3, fadeIn: 0.1, fadeOut: 0.5, wind: 0.1, spin: rand(-0.3, 0.3),
      });
      // Bits of plaster dropping straight down.
      if (i % 2 === 0) this.smoke.spawn({
        pos: at, vel: new THREE.Vector3(0, -rand(0.5, 1.5), 0), gravity: -9.8,
        size: rand(0.04, 0.08), size1: 0.04, life: rand(0.8, 1.3), delay: rand(0.05, 0.9),
        frame0: 0, frame1: 4, color: [0.35, 0.33, 0.3], alpha: 0.95, fadeIn: 0.02, fadeOut: 0.2,
      });
    }
  }

  update(dt, camera) {
    this.shake *= Math.exp(-5 * dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        it.done?.();
        this.items.splice(i, 1);
      } else {
        it.update(it.age, dt);
      }
    }
    this.fire.update(dt, camera);
    this.smoke.update(dt, camera);
    this.scorch.update(dt);
    this.holes.update(dt);
  }
}
