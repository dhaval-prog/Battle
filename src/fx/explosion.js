// Effects shared by everything that bangs or burns: the particle systems
// (fire + smoke flipbooks), marks on the ground, and the grenade explosion
// itself, done for real (BLAST): a split-second white-hot flash, a rolling fireball
// of the fire flipbook that burns out in under a second, a column of dark, sooty
// smoke pushed up through it and thinning to grey, dirt thrown up off the floor and
// sparks; a light burst, camera shake and sound; and what it leaves round it
// (fx/blastExtras.js: dust ring, scorch, hot fragments and embers, lingering smoke).
import * as THREE from 'three';
import { Particles, Decals } from './particles.js';
import { play } from './audio.js';
import { BlastExtras } from './blastExtras.js';
import { FX_LOOK } from './fxLook.js';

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

// The blast, real: how many of each and how big (m), how fast (m/s), how long (s).
export const BLAST = {
  flash: { n: 3, size: [1.6, 3.4], life: 0.14 }, // the white-hot core, gone almost at once
  fire: { n: 16, size: [0.7, 2.3], speed: [4, 9], life: [0.45, 0.85] }, // the fireball, rolling out and up
  soot: { n: 16, size: [1, 3.6], speed: [1.5, 4], rise: [1.5, 3.2], life: [2.6, 4.2] }, // dark smoke through it
  dirt: { n: 12, size: [0.4, 1.7], speed: [2, 5], rise: [4, 8], life: [1.2, 2] }, // earth and dust thrown up (low blasts)
};

// Grenade sound by distance: the crack within near m; the rumble from far[0] m, full at far[1] m; the debris
// coming down within debris m.
export const BLAST_SOUND = { near: 18, nearVol: 1, far: [12, 40], farVol: 0.9, debris: 25, debrisVol: 0.6 };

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
    // Dust ring, star scorch, hot fragments and embers, lingering smoke and haze (fx/blastExtras.js).
    // extras.world = { solids } is set once the map's solids exist (main.js).
    this.extras = new BlastExtras(scene, this.smoke, null);
    this.items = []; // short-lived meshes/lights: { obj, life, age, update(age, dt) }
    this.shake = 0; // camera shake amount, decays
    this.onShockwave = null; // (pos) => void, for the screen ripple
    // The blast lights live in the scene for good, switched off / hidden when unused:
    // adding a light changes every material's shader, and the first use of a new material
    // compiles it, both of which froze the frame of each explosion.
    this.flash = new THREE.PointLight(FX_LOOK.flash.light, 0, 30, 1.6); // (the shared flash colours: fx/fxLook.js)
    this.glow = new THREE.PointLight(FX_LOOK.flash.glow, 0, 18, 1.6);
    scene.add(this.flash, this.glow);
  }

  // Shows every pooled object once so the renderer can compile its shaders before play.
  warmup(on) {
    this.flash.intensity = this.glow.intensity = on ? 0.001 : 0;
  }

  _add(obj, life, update, done) {
    this.items.push({ obj, life, age: 0, update, done });
  }

  explode(pos, camera) {
    const P = (x = 0, y = 0, z = 0) => new THREE.Vector3(pos.x + x, pos.y + y, pos.z + z);

    // The blast itself, real (BLAST).
    this._fireball(pos);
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
    // Close by, a crack and thump on top; further off, a rolling rumble (arriving later: play's speed of sound);
    // then what it threw up pattering down (BLAST_SOUND).
    const S = BLAST_SOUND, near = Math.max(0, 1 - dist / S.near);
    if (near > 0) play('boomNear', { volume: S.nearVol * near, pos, camera, wet: 0.2, echo: 0.3 });
    if (dist > S.far[0]) play('boomFar', { volume: S.farVol * Math.min(1, (dist - S.far[0]) / (S.far[1] - S.far[0])), pos, camera, wet: 0.7, echo: 0.8 });
    if (dist < S.debris) play('debris', { volume: S.debrisVol * (1 - dist / S.debris), pos, camera, wet: 0.3, echo: 0.1, delay: 0.45 });
    this.onShockwave?.(pos);
    this.onBlast?.(pos); // (main.js: what it does to you: ears, screen, push)
  }

  _fireball(pos) {
    const B = BLAST, d = new THREE.Vector3();
    const floor = this.extras.solids ? this.extras.solids.groundAt(pos.x, pos.z, pos.y + 0.3) : pos.y - 0.1;
    const low = pos.y - floor < 1.4, y0 = Math.max(pos.y, floor + 0.15);
    // The white-hot core.
    for (let i = 0; i < B.flash.n; i++) this.fire.spawn({
      pos: new THREE.Vector3(pos.x, y0 + 0.3, pos.z), size: B.flash.size[0], size1: B.flash.size[1] * rand(0.8, 1.1), grow: 0.3,
      life: B.flash.life * rand(0.8, 1.2), color: [3, 2.7, 2.2], color1: [2.2, 1.3, 0.6], alpha: 1, fadeIn: 0.01, fadeOut: 0.3, frame0: 0, frame1: 12,
    });
    // The fireball: billows rolling out and up, yellow-white to deep orange, burning out.
    for (let i = 0; i < B.fire.n; i++) {
      d.set(rand(-1, 1), rand(0.15, 1), rand(-1, 1)).normalize();
      const sp = rand(...B.fire.speed);
      this.fire.spawn({
        pos: new THREE.Vector3(pos.x + d.x * 0.2, y0 + 0.2 + d.y * 0.2, pos.z + d.z * 0.2), vel: d.clone().multiplyScalar(sp).setY(d.y * sp * 0.7 + 1.2),
        drag: 5.5, gravity: 1.5, size: B.fire.size[0] * rand(0.8, 1.2), size1: B.fire.size[1] * rand(0.75, 1.15), grow: 0.35,
        life: rand(...B.fire.life), color: [2.2, 1.6, 1], color1: [1.2, 0.42, 0.12], alpha: 1, fadeIn: 0.02, fadeOut: 0.45,
        frame0: rand(0, 10), frame1: rand(48, 63), spin: rand(-1.5, 1.5), delay: rand(0, 0.06),
      });
    }
    // Sooty smoke: black where the fireball was, pushed up through it, spreading and greying as it thins.
    for (let i = 0; i < B.soot.n; i++) {
      d.set(rand(-1, 1), 0, rand(-1, 1)).normalize();
      const sp = rand(...B.soot.speed);
      this.smoke.spawn({
        pos: new THREE.Vector3(pos.x + d.x * 0.3, y0 + rand(0.2, 1), pos.z + d.z * 0.3), vel: new THREE.Vector3(d.x * sp, rand(...B.soot.rise), d.z * sp),
        drag: 1.6, gravity: 0.25, size: B.soot.size[0] * rand(0.8, 1.2), size1: B.soot.size[1] * rand(0.8, 1.2), grow: 0.45,
        life: rand(...B.soot.life), color: [0.05, 0.045, 0.04], color1: [0.3, 0.29, 0.28], alpha: 1, fadeIn: 0.04, fadeOut: 0.45,
        frame0: rand(0, 6), frame1: rand(50, 63), wind: 0.5, spin: rand(-0.6, 0.6), delay: rand(0.04, 0.22),
      });
    }
    // Dirt and dust thrown up off the floor (not from high in the air).
    if (low) for (let i = 0; i < B.dirt.n; i++) {
      d.set(rand(-1, 1), 0, rand(-1, 1)).normalize();
      const sp = rand(...B.dirt.speed);
      this.smoke.spawn({
        pos: new THREE.Vector3(pos.x + d.x * 0.25, floor + 0.15, pos.z + d.z * 0.25), vel: new THREE.Vector3(d.x * sp, rand(...B.dirt.rise), d.z * sp),
        drag: 2.4, gravity: -3, size: B.dirt.size[0] * rand(0.8, 1.2), size1: B.dirt.size[1] * rand(0.8, 1.2), grow: 0.4,
        life: rand(...B.dirt.life), color: [0.36, 0.3, 0.23], color1: [0.62, 0.57, 0.5], alpha: rand(0.6, 0.8), fadeIn: 0.03, fadeOut: 0.5,
        frame0: rand(2, 8), frame1: rand(44, 58), wind: 0.3, spin: rand(-0.8, 0.8), floor: floor + 0.05,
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
    this.extras.update(dt, camera);
    this.fire.update(dt, camera);
    this.smoke.update(dt, camera);
    this.scorch.update(dt);
    this.holes.update(dt);
  }
}
