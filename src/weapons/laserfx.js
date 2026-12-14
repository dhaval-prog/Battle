// The laser gun's shots: each a bolt of red light, a hot white-pink core in a red glow, flying from the
// muzzle to where it lands (at the speed the other guns' rounds fly, so the hit lands as it gets there:
// weapons/gunfx.js does the hit), a red glow at the muzzle as it leaves, and the gun's coil, mouth and cell
// lighting up as it fires and dimming after (world/laserGun.js laserGlow).
// Drawn always (the other guns' tracers can be turned off in the style: these are what the gun fires).
import * as THREE from 'three';
import { laserGlow } from '../world/laserGun.js';

export const LASER_FX = {
  speed: 220, // m/s (weapons/gunfx.js TRACER_SPEED: the hit lands when the bolt gets there)
  length: 3.6, // m
  width: 0.085, // m, the glow's half width (more far away, so it stays visible)
  flash: 0.07, // s the muzzle glow lasts
  max: 48,
};

const VERT = `
attribute float aX; // -1 .. 1 across the bolt
attribute float aA; // its strength (fading at the end)
varying float vX; varying float vA;
void main() { vX = aX; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
varying float vX; varying float vA;
void main() {
  float x = abs(vX);
  float core = 1.0 - smoothstep(0.0, 0.28, x);
  float glow = 1.0 - smoothstep(0.1, 1.0, x);
  vec3 c = mix(vec3(1.0, 0.12, 0.06), vec3(1.0, 0.85, 0.8), core);
  gl_FragColor = vec4(c, max(core, glow * glow * 0.75) * vA);
}`;

// A soft round red glow (the muzzle), drawn once.
function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,240,230,1)'); g.addColorStop(0.25, 'rgba(255,70,40,.95)'); g.addColorStop(1, 'rgba(255,30,10,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class LaserFx {
  constructor(scene) {
    const n = LASER_FX.max;
    const geo = (this.geo = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(n * 4), 1).setUsage(THREE.DynamicDrawUsage));
    const ax = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) { ax.set([-1, 1, -1, 1], i * 4); const b = i * 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    geo.setAttribute('aX', new THREE.BufferAttribute(ax, 1));
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    this.bolts = [];
    // Muzzle glows: a few sprites, reused.
    const tex = glowTexture();
    this.glows = Array.from({ length: 6 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, color: 0xffffff }));
      s.visible = false;
      s.renderOrder = 6;
      scene.add(s);
      return { s, t: 0 };
    });
    this.guns = new Set(); // guns that have fired (to cool them down)
  }

  // A shot from `muzzle` (an Object3D on the gun) along dir, landing `dist` m away (300: nothing hit).
  shot(gun, muzzle, dir, dist) {
    const start = muzzle.getWorldPosition(new THREE.Vector3());
    if (this.bolts.length >= LASER_FX.max) this.bolts.shift();
    this.bolts.push({ start, dir: dir.clone(), dist: Math.min(dist, 300), traveled: 0.2 });
    const g = this.glows.find((x) => x.t <= 0) ?? this.glows[0];
    g.t = LASER_FX.flash;
    g.s.position.copy(start).addScaledVector(dir, 0.05);
    g.s.visible = true;
    if (gun) { gun.userData.heat = 1; this.guns.add(gun); }
  }

  update(dt, camera) {
    // Guns cooling down.
    for (const g of this.guns) {
      const h = (g.userData.heat = Math.max(0, (g.userData.heat ?? 0) - dt * 4));
      const m = g.userData.model ?? g;
      laserGlow(m, h);
      if (h <= 0) this.guns.delete(g);
    }
    for (const g of this.glows) {
      if (g.t <= 0) { g.s.visible = false; continue; }
      g.t -= dt;
      const k = Math.max(0, g.t / LASER_FX.flash);
      const d = g.s.position.distanceTo(camera.position);
      g.s.scale.setScalar((0.28 + d * 0.01) * (0.6 + 0.6 * k));
      g.s.material.opacity = k;
    }
    // Bolts.
    const P = this.geo.attributes.position.array, A = this.geo.attributes.aA.array, cam = camera.position;
    let n = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.traveled += LASER_FX.speed * dt;
      if (b.traveled - LASER_FX.length >= b.dist) this.bolts.splice(i, 1);
    }
    const head = new THREE.Vector3(), tail = new THREE.Vector3(), side = new THREE.Vector3(), to = new THREE.Vector3();
    for (const b of this.bolts) {
      head.copy(b.start).addScaledVector(b.dir, Math.min(b.traveled, b.dist));
      tail.copy(b.start).addScaledVector(b.dir, Math.max(0, Math.min(b.dist, b.traveled - LASER_FX.length)));
      const w = LASER_FX.width * (1 + head.distanceTo(cam) * 0.07);
      side.crossVectors(b.dir, to.subVectors(cam, head)).normalize().multiplyScalar(w);
      const a = b.traveled > b.dist ? Math.max(0, 1 - (b.traveled - b.dist) / LASER_FX.length) : 1;
      const o = n * 12;
      P[o] = tail.x - side.x; P[o + 1] = tail.y - side.y; P[o + 2] = tail.z - side.z;
      P[o + 3] = tail.x + side.x; P[o + 4] = tail.y + side.y; P[o + 5] = tail.z + side.z;
      P[o + 6] = head.x - side.x; P[o + 7] = head.y - side.y; P[o + 8] = head.z - side.z;
      P[o + 9] = head.x + side.x; P[o + 10] = head.y + side.y; P[o + 11] = head.z + side.z;
      A.fill(a, n * 4, n * 4 + 4);
      n++;
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aA.needsUpdate = true;
    this.geo.setDrawRange(0, n * 6);
  }
}
