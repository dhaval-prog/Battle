// The rush of a fast fall (player/controller.js sky, 'fall'): cloud puffs in the way that the player falls
// through (they rush past the camera), and thin wind streaks streaming past close by. Both are left in the
// air where they are made, so the faster the fall, the faster they go by. intensity 0..1: a plain fall shows
// a few, a dive many.
import * as THREE from 'three';

const CLOUDS = 34, STREAKS = 70;
const _d = new THREE.Vector3(), _s = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3();

function cloudTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  // A puffy cloud: overlapping soft blobs, brighter on top.
  for (let i = 0; i < 14; i++) {
    const x = 30 + Math.random() * 68, y = 44 + Math.random() * 44, r = 16 + Math.random() * 22;
    const rg = g.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    const b = 235 + Math.round(Math.random() * 20);
    rg.addColorStop(0, `rgba(${b},${b},${b + 3},.55)`);
    rg.addColorStop(0.6, `rgba(${b - 10},${b - 8},${b},.25)`);
    rg.addColorStop(1, 'rgba(230,232,236,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 128, 128);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class SkyFx {
  constructor(scene) {
    const tex = cloudTexture();
    this.clouds = [];
    for (let i = 0; i < CLOUDS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, fog: false }));
      s.visible = false;
      s.material.rotation = Math.random() * Math.PI * 2;
      s.userData = { a: 0, max: 0.5 + Math.random() * 0.4, live: false };
      scene.add(s);
      this.clouds.push(s);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(STREAKS * 6), 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    this.streaks = Array.from({ length: STREAKS }, () => ({ p: new THREE.Vector3(), live: false }));
    this.k = 0; // eased intensity
  }

  // pos: the player, vel: their velocity, intensity 0..1 (0: none, fading out), floor: the ground's height there.
  update(dt, pos, vel, intensity, floor = 0) {
    this.k += (intensity - this.k) * (1 - Math.exp(-3 * dt));
    const on = this.k > 0.01, speed = vel.length();
    const dir = _d.copy(vel).normalize();
    if (speed < 1) dir.set(0, -1, 0);
    // Two directions across the way it falls.
    _s.set(1, 0, 0); if (Math.abs(dir.x) > 0.9) _s.set(0, 0, 1);
    _u.crossVectors(dir, _s).normalize(); _s.crossVectors(_u, dir).normalize();

    // Clouds: put in the way ahead (20-110 m), off to the side (up to 30 m), never close to the ground; gone once
    // behind, then put ahead again. They fade in and out.
    for (const c of this.clouds) {
      const u = c.userData;
      const ahead = _v.copy(c.position).sub(pos).dot(dir);
      if (u.live && (ahead < -12 || c.position.distanceTo(pos) > 160)) u.live = false;
      if (!u.live && on && Math.random() < dt * 6 * this.k) {
        const d = 20 + Math.random() * 90, a = Math.random() * Math.PI * 2, r = 5 + Math.random() * 28;
        c.position.copy(pos).addScaledVector(dir, d).addScaledVector(_s, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r);
        if (c.position.y > floor + 25) { u.live = true; u.a = 0; const sz = 8 + Math.random() * 14; c.scale.set(sz, sz * (0.55 + Math.random() * 0.3), 1); }
      }
      // (fades out as it closes in, so it never fills the screen)
      const near = THREE.MathUtils.clamp((c.position.distanceTo(pos) - 4) / 14, 0, 1);
      u.a += ((u.live && on ? u.max * this.k : 0) - u.a) * (1 - Math.exp(-4 * dt));
      c.material.opacity = u.a * near;
      c.visible = c.material.opacity > 0.005;
    }

    // Wind streaks: close round the body (1.5-7 m off the line it falls along, up to 30 m ahead), drawn along
    // the way it moves, longer the faster.
    this.lines.visible = on && speed > 8;
    if (!this.lines.visible) { for (const s of this.streaks) s.live = false; return; }
    const arr = this.lines.geometry.attributes.position.array, len = Math.min(4, speed * 0.07);
    this.streaks.forEach((s, i) => {
      if (s.live && _v.copy(s.p).sub(pos).dot(dir) < -6) s.live = false;
      if (!s.live) {
        const a = Math.random() * Math.PI * 2, r = 1.5 + Math.random() * 5.5;
        s.p.copy(pos).addScaledVector(dir, 2 + Math.random() * 28).addScaledVector(_s, Math.cos(a) * r).addScaledVector(_u, Math.sin(a) * r);
        s.live = true;
      }
      arr[i * 6] = s.p.x; arr[i * 6 + 1] = s.p.y; arr[i * 6 + 2] = s.p.z;
      arr[i * 6 + 3] = s.p.x - dir.x * len; arr[i * 6 + 4] = s.p.y - dir.y * len; arr[i * 6 + 5] = s.p.z - dir.z * len;
    });
    this.lines.geometry.attributes.position.needsUpdate = true;
    this.lines.material.opacity = 0.55 * Math.max(0, this.k - 0.25) / 0.75;
  }
}
