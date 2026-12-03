// Explosion effect: flash, fireball, smoke, flying debris, a light burst,
// a scorch mark on the ground and a synthesized "boom". All procedural.
import * as THREE from 'three';

function radialTexture(stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) grd.addColorStop(o, col);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const FIRE_TEX = radialTexture([[0, 'rgba(255,250,220,1)'], [0.3, 'rgba(255,190,80,0.9)'], [0.7, 'rgba(220,80,20,0.4)'], [1, 'rgba(120,30,0,0)']]);
const SMOKE_TEX = radialTexture([[0, 'rgba(150,145,138,0.8)'], [0.55, 'rgba(125,120,112,0.4)'], [1, 'rgba(110,108,104,0)']]);
const SCORCH_TEX = radialTexture([[0, 'rgba(15,12,10,0.85)'], [0.5, 'rgba(25,20,15,0.5)'], [1, 'rgba(30,25,20,0)']]);
const debrisGeo = new THREE.BoxGeometry(0.05, 0.04, 0.06);
const debrisMat = new THREE.MeshStandardMaterial({ color: 0x3b3328, roughness: 1 });
const rand = (a, b) => a + Math.random() * (b - a);

// ---- sound --------------------------------------------------------------------------------
let audio = null;
// Browsers only allow sound after a tap/click: call this from an input handler.
export function unlockAudio() {
  if (!audio) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) audio = new Ctx();
  }
  if (audio?.state === 'suspended') audio.resume();
}

function boom(volume) {
  if (!audio || volume <= 0.01) return;
  const t0 = audio.currentTime;
  const len = 2.2;
  const buf = audio.createBuffer(1, audio.sampleRate * len, audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.5);
  const src = audio.createBufferSource();
  src.buffer = buf;
  const lp = audio.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1800, t0);
  lp.frequency.exponentialRampToValueAtTime(90, t0 + 1.2);
  const g = audio.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  // A low thump underneath.
  const osc = audio.createOscillator();
  osc.frequency.setValueAtTime(70, t0);
  osc.frequency.exponentialRampToValueAtTime(30, t0 + 0.5);
  const og = audio.createGain();
  og.gain.setValueAtTime(volume * 0.9, t0);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.6);
  src.connect(lp).connect(g).connect(audio.destination);
  osc.connect(og).connect(audio.destination);
  src.start(t0);
  osc.start(t0);
  osc.stop(t0 + 0.7);
}

// ---- effects manager ----------------------------------------------------------------------
export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.items = []; // { obj, life, age, update(age, dt) }
    this.shake = 0; // camera shake amount, decays
  }

  explode(pos, listener) {
    const scene = this.scene;
    const add = (obj, life, update) => {
      scene.add(obj);
      this.items.push({ obj, life, age: 0, update });
    };

    // Flash ball.
    const flash = new THREE.Mesh(
      new THREE.SphereGeometry(1, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xffe0a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    flash.position.copy(pos);
    add(flash, 0.25, (a) => {
      flash.scale.setScalar(0.3 + a * 12);
      flash.material.opacity = 1 - a / 0.25;
    });

    // Light burst.
    const light = new THREE.PointLight(0xffaa55, 80, 25, 1.6);
    light.position.copy(pos).y += 0.6;
    add(light, 0.45, (a) => { light.intensity = 80 * Math.pow(1 - a / 0.45, 2); });

    // Fireball puffs.
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: FIRE_TEX, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      const dir = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.2), rand(-1, 1)).normalize();
      const speed = rand(2, 6);
      const size0 = rand(0.6, 1.2);
      s.position.copy(pos);
      const life = rand(0.45, 0.8);
      add(s, life, (a, dt) => {
        s.position.addScaledVector(dir, speed * dt * Math.max(0, 1 - a * 2));
        s.scale.setScalar(size0 + a * 3);
        s.material.opacity = 1 - a / life;
        s.material.rotation += dt;
      });
    }

    // Smoke.
    for (let i = 0; i < 16; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: SMOKE_TEX, transparent: true, depthWrite: false, opacity: 0 }));
      const v = new THREE.Vector3(rand(-2, 2), rand(0.5, 1.6), rand(-2, 2));
      s.position.copy(pos).add(new THREE.Vector3(rand(-0.4, 0.4), rand(0, 0.5), rand(-0.4, 0.4)));
      const life = rand(2.5, 4.5);
      const delay = rand(0.05, 0.3);
      add(s, life, (a, dt) => {
        if (a < delay) return;
        const k = (a - delay) / (life - delay);
        s.position.addScaledVector(v, dt * (1 - k * 0.7));
        s.scale.setScalar(1 + k * 4);
        s.material.opacity = Math.min(1, k * 8) * 0.6 * (1 - k);
      });
    }

    // Debris chunks.
    for (let i = 0; i < 18; i++) {
      const d = new THREE.Mesh(debrisGeo, debrisMat);
      d.castShadow = true;
      d.position.copy(pos).y += 0.1;
      const v = new THREE.Vector3(rand(-5, 5), rand(4, 9), rand(-5, 5));
      const spin = new THREE.Vector3(rand(-10, 10), rand(-10, 10), rand(-10, 10));
      add(d, rand(1.2, 1.8), (a, dt) => {
        v.y -= 18 * dt;
        d.position.addScaledVector(v, dt);
        if (d.position.y < 0.02) { d.position.y = 0.02; v.multiplyScalar(0.3); v.y = Math.abs(v.y) * 0.3; }
        d.rotation.x += spin.x * dt;
        d.rotation.y += spin.y * dt;
      });
    }

    // Scorch mark on the ground.
    const scorch = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), new THREE.MeshBasicMaterial({ map: SCORCH_TEX, transparent: true, depthWrite: false }));
    scorch.rotation.x = -Math.PI / 2;
    scorch.rotation.z = Math.random() * Math.PI;
    scorch.position.set(pos.x, 0.012, pos.z);
    scorch.renderOrder = 1;
    add(scorch, 25, (a) => { scorch.material.opacity = a < 20 ? 1 : 1 - (a - 20) / 5; });

    // Shake + sound fall off with distance from the listener (the camera).
    const dist = listener ? listener.distanceTo(pos) : 10;
    this.shake = Math.max(this.shake, Math.min(1, 6 / (dist + 2)));
    boom(Math.min(0.9, 8 / (dist + 4)));
  }

  update(dt) {
    this.shake *= Math.exp(-5 * dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.age += dt;
      if (it.age >= it.life) {
        this.scene.remove(it.obj);
        it.obj.material?.dispose?.();
        if (it.obj.geometry && it.obj.geometry !== debrisGeo) it.obj.geometry.dispose();
        this.items.splice(i, 1);
      } else {
        it.update(it.age, dt);
      }
    }
  }
}
