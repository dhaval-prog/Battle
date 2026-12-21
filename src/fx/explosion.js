// Effects shared by everything that bangs or burns: the particle systems
// (fire + smoke flipbooks), marks on the ground, and the grenade explosion
// itself: the cartoon blast (fx/cartoonBlast.js: fireball flash, puffy cloud,
// breaking into puffs and crescents), light burst, camera shake and sound, and
// what it leaves round it (fx/blastExtras.js: dust ring, star-shaped scorch,
// hot fragments and embers, lingering smoke).
import * as THREE from 'three';
import { Particles, Decals } from './particles.js';
import { play } from './audio.js';
import { CartoonBlasts } from './cartoonBlast.js';
import { BlastExtras } from './blastExtras.js';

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

const rand = (a, b) => a + Math.random() * (b - a);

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
    this.blasts = new CartoonBlasts(scene);
    // Dust ring, star scorch, hot fragments and embers, lingering smoke and haze (fx/blastExtras.js).
    // extras.world = { solids } is set once the map's solids exist (main.js).
    this.extras = new BlastExtras(scene, this.smoke, null);
    this.items = []; // short-lived meshes/lights: { obj, life, age, update(age, dt) }
    this.shake = 0; // camera shake amount, decays
    this.onShockwave = null; // (pos) => void, for the screen ripple
    // The blast lights live in the scene for good, switched off / hidden when unused:
    // adding a light changes every material's shader, and the first use of a new material
    // compiles it, both of which froze the frame of each explosion.
    this.flash = new THREE.PointLight(0xffd7a0, 0, 30, 1.6);
    this.glow = new THREE.PointLight(0xff7a30, 0, 18, 1.6);
    scene.add(this.flash, this.glow);
  }

  // Shows every pooled object once so the renderer can compile its shaders before play.
  warmup(on) {
    this.flash.intensity = this.glow.intensity = on ? 0.001 : 0;
    if (on) this.blasts.warmup();
  }

  _add(obj, life, update, done) {
    this.items.push({ obj, life, age: 0, update, done });
  }

  explode(pos, camera) {
    const P = (x = 0, y = 0, z = 0) => new THREE.Vector3(pos.x + x, pos.y + y, pos.z + z);

    // The blast itself: the cartoon flipbook (fx/cartoonBlast.js).
    this.blasts.spawn(pos);
    // Light: white-hot flash, then an orange glow from the fireball (the newest blast owns them).
    const { flash, glow } = this;
    const owner = (this._lightGen = (this._lightGen ?? 0) + 1);
    flash.position.copy(P(0, 0.8, 0));
    glow.position.copy(P(0, 1.2, 0));
    this._add(flash, 0.25, (a) => { if (this._lightGen === owner) flash.intensity = 120 * Math.pow(1 - a / 0.25, 2); },
      () => { if (this._lightGen === owner) flash.intensity = 0; });
    this._add(glow, 1.1, (a) => { if (this._lightGen === owner) glow.intensity = 25 * Math.pow(1 - a / 1.1, 1.5); },
      () => { if (this._lightGen === owner) glow.intensity = 0; });

    this.extras.blast(pos); // (its scorch replaces the old round one: this.scorch, kept for other marks)

    // Shake + sound fall off with distance from the camera.
    const dist = camera ? camera.position.distanceTo(pos) : 10;
    this.shake = Math.max(this.shake, Math.min(1, 6 / (dist + 2)));
    play('boom', { volume: 1, pos, camera, wet: 0.45, echo: 0.55 });
    this.onShockwave?.(pos);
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
    this.blasts.update(dt);
    this.extras.update(dt, camera);
    this.fire.update(dt, camera);
    this.smoke.update(dt, camera);
    this.scorch.update(dt);
    this.holes.update(dt);
  }
}
