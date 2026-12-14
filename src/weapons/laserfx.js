// The laser machine gun's beam: a continuous green laser for as long as the trigger is held. A thin hot core
// (near white, a touch of green) inside a bright green beam inside a soft green glow that falls off smoothly,
// added on top of what's behind it like light; it shimmers a little along its length and flickers faintly.
// It leaves the muzzle in a green flare with a few thin rays, and where it lands it burns: a white-hot spot in a
// green glare, sparks spitting off it and falling, and a green light thrown on what's round it. The beam starts
// at the muzzle every frame (it moves with the gun) and runs to where the last shot landed; it switches on with
// the first shot and off a moment after the last (shots come every GUN.laser.interval while the trigger is held:
// the damage still comes in those ticks, each landing at once, weapons/gunfx.js). The gun's coil, mouth and
// cell light up as it fires and dim after (world/laserGun.js laserGlow).
//
// One mesh for every beam, flare and hot spot (camera-facing quads, the light worked out in the fragment
// shader), one Points draw for the sparks, one green light (the local player's beam).
import * as THREE from 'three';
import { laserGlow } from '../world/laserGun.js';

export const LASER_FX = {
  width: 0.065, // m, the beam's half width (its glow; the core is a third of it), more far away so it stays visible
  hold: 0.13, // s the beam stays on after the last shot (a little more than the gap between shots)
  on: 0.03, // s to switch on (and about twice that to fade off)
  flare: 0.16, // m, the muzzle flare's radius
  spot: 0.22, // m, the hot spot's radius
  sparks: 5, // a frame, at the hot spot
  sparkLife: 0.5, // s
  max: 16, // beams at once
  color: [0.12, 1.0, 0.22], // the green
};

const VERT = `
attribute vec2 aUV; // the beam: x 0 (muzzle) .. 1 (end), y -1 .. 1 across; a flare or spot: -1 .. 1 both
attribute vec4 aB; // kind (0 beam, 1 muzzle flare, 2 hot spot), strength, seed, the beam's length in m
varying vec2 vUV; varying vec4 vB;
void main() { vUV = aUV; vB = aB; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const FRAG = `
uniform float uTime;
uniform vec3 uGreen;
varying vec2 vUV; varying vec4 vB;
float hash(float n) { return fract(sin(n) * 43758.5453); }
float noise(float x) { float i = floor(x), f = fract(x); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }
void main() {
  float kind = vB.x, a = vB.y, seed = vB.z, t = uTime;
  vec3 c;
  float cover = 0.0;
  if (kind < 0.5) {
    float along = vUV.x * vB.w, y = abs(vUV.y);
    // A shimmer running along the beam and a faint flicker of the whole of it.
    float shim = 0.85 + 0.15 * noise(along * 3.0 - t * 40.0 + seed * 50.0);
    float flick = 0.9 + 0.1 * noise(t * 60.0 + seed * 9.0);
    float core = exp(-y * y * 90.0); // (the white-hot middle)
    float beam = exp(-y * y * 14.0); // (the green beam)
    float glow = exp(-y * 3.2) * 0.35; // (the soft glow round it)
    c = vec3(0.9, 1.0, 0.85) * core * 1.5 + uGreen * (beam * 1.5 + glow) * shim;
    c *= flick;
    cover = clamp(beam * 0.75 + glow * 0.8, 0.0, 0.85); // (how much of what's behind it it tints: green on a white wall)
  } else {
    vec2 p = vUV;
    float r = length(p), ang = atan(p.y, p.x);
    float spot = step(1.5, kind);
    float core = exp(-r * r * (spot > 0.5 ? 30.0 : 40.0));
    float glow = exp(-r * 3.4) * (1.0 - smoothstep(0.7, 1.0, r));
    // Thin rays (the flare's: a few long ones; the spot's: many short, flickering).
    float n = spot > 0.5 ? 9.0 : 3.0;
    float rays = pow(abs(cos(ang * n + seed * 6.0 + (spot > 0.5 ? t * 9.0 : 0.0))), spot > 0.5 ? 30.0 : 60.0) * exp(-r * (spot > 0.5 ? 3.5 : 2.2)) * (1.0 - smoothstep(0.75, 1.0, r));
    float flick = 0.8 + 0.2 * hash(floor(t * 30.0) + seed * 17.0);
    vec3 hot = spot > 0.5 ? vec3(1.0, 0.95, 0.75) : vec3(0.95, 1.0, 0.9);
    c = hot * core * 1.8 + uGreen * (glow * 1.1 + rays * 1.2) * flick;
    cover = clamp(glow * 0.7 + core, 0.0, 0.85);
  }
  // Light added on top, and the green glow laid over what's behind it (premultiplied).
  gl_FragColor = vec4(c * a, cover * a);
}`;

const SPARK_VERT = `
attribute float aLife; // 0 .. 1 (1 just made)
attribute float aSize;
varying float vLife;
void main() {
  vLife = aLife;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.5, aSize * (0.5 + 0.5 * aLife) * 300.0 / -mv.z);
}`;
const SPARK_FRAG = `
varying float vLife;
void main() {
  float r = length(gl_PointCoord * 2.0 - 1.0);
  if (r > 1.0) discard;
  vec3 c = mix(vec3(1.0, 0.35, 0.05), vec3(1.0, 0.95, 0.7), vLife * vLife); // (white-hot, cooling to orange)
  gl_FragColor = vec4(c * (1.0 - r * r) * min(1.0, vLife * 3.0) * 1.6, 1.0);
}`;

const _a = new THREE.Vector3(), _side = new THREE.Vector3(), _to = new THREE.Vector3(), _dir = new THREE.Vector3();
const _right = new THREE.Vector3(), _up = new THREE.Vector3();
const _c0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _c2 = new THREE.Vector3(), _c3 = new THREE.Vector3();

export class LaserFx {
  constructor(scene, { light = true } = {}) {
    const quads = LASER_FX.max * 3;
    const geo = (this.geo = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(quads * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aUV', new THREE.BufferAttribute(new Float32Array(quads * 8), 2).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(quads * 16), 4).setUsage(THREE.DynamicDrawUsage));
    const idx = [];
    for (let i = 0; i < quads; i++) { const b = i * 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.uniforms = { uTime: { value: 0 }, uGreen: { value: new THREE.Vector3(...LASER_FX.color) } };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, // (premultiplied: glows and tints)
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
    // Sparks.
    const S = (this.sparkMax = 400);
    const sg = (this.sparkGeo = new THREE.BufferGeometry());
    sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(S * 3), 3).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(S), 1).setUsage(THREE.DynamicDrawUsage));
    sg.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(S), 1).setUsage(THREE.DynamicDrawUsage));
    sg.setDrawRange(0, 0);
    this.sparks = [];
    this.sparkPts = new THREE.Points(sg, new THREE.ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.sparkPts.frustumCulled = false;
    this.sparkPts.renderOrder = 6;
    scene.add(this.sparkPts);
    // The green light where the local player's beam lands (always in the scene, so no shader is rebuilt).
    this.light = light ? new THREE.PointLight(0x55ff70, 0, 5, 2) : null;
    if (this.light) scene.add(this.light);
    this.beams = new Map(); // gun (or muzzle) -> { muzzle, end, hit, t, on, seed, local }
    this.guns = new Set(); // guns that have fired (to cool them down)
    this.time = 0;
  }

  // Is this gun's beam on (it fired a moment ago)? (A shot into a beam that's on is part of it: no new zap.)
  isOn(gun) { const b = this.beams.get(gun); return !!b && b.t < LASER_FX.hold; }

  // A shot from `muzzle` (an Object3D on the gun) along dir, landing `dist` m away (300: nothing hit). local:
  // the player's own gun (its beam lights what it lands on).
  shot(gun, muzzle, dir, dist, { local = false } = {}) {
    const key = gun ?? muzzle;
    let b = this.beams.get(key);
    if (!b) {
      if (this.beams.size >= LASER_FX.max) this.beams.delete(this.beams.keys().next().value);
      b = { muzzle, end: new THREE.Vector3(), t: 0, on: 0, seed: Math.random(), hit: false, local };
      this.beams.set(key, b);
    }
    const start = muzzle.getWorldPosition(_a);
    b.muzzle = muzzle;
    b.hit = dist < 300;
    b.end.copy(start).addScaledVector(dir, Math.min(dist, 300));
    b.t = 0;
    b.local = local;
    if (gun) { gun.userData.heat = 1; this.guns.add(gun); }
  }

  update(dt, camera) {
    this.time += dt;
    this.uniforms.uTime.value = this.time % 1000;
    for (const g of this.guns) {
      const h = (g.userData.heat = Math.max(0, (g.userData.heat ?? 0) - dt * 4));
      laserGlow(g.userData.model ?? g, h);
      if (h <= 0) this.guns.delete(g);
    }
    const cam = camera.position;
    _right.setFromMatrixColumn(camera.matrixWorld, 0);
    _up.setFromMatrixColumn(camera.matrixWorld, 1);
    const P = this.geo.attributes.position.array, U = this.geo.attributes.aUV.array, B = this.geo.attributes.aB.array;
    let q = 0;
    const quad = (uv, b) => {
      const o = q * 12;
      P[o] = _c0.x; P[o + 1] = _c0.y; P[o + 2] = _c0.z; P[o + 3] = _c1.x; P[o + 4] = _c1.y; P[o + 5] = _c1.z;
      P[o + 6] = _c2.x; P[o + 7] = _c2.y; P[o + 8] = _c2.z; P[o + 9] = _c3.x; P[o + 10] = _c3.y; P[o + 11] = _c3.z;
      U.set(uv, q * 8);
      for (let k = 0; k < 4; k++) B.set(b, q * 16 + k * 4);
      q++;
    };
    const SQUARE = [-1, -1, 1, -1, -1, 1, 1, 1], BEAM = [0, -1, 0, 1, 1, -1, 1, 1];
    const facing = (at, r, b) => {
      _c0.copy(at).addScaledVector(_right, -r).addScaledVector(_up, -r);
      _c1.copy(at).addScaledVector(_right, r).addScaledVector(_up, -r);
      _c2.copy(at).addScaledVector(_right, -r).addScaledVector(_up, r);
      _c3.copy(at).addScaledVector(_right, r).addScaledVector(_up, r);
      quad(SQUARE, b);
    };
    let lit = null;
    for (const [key, b] of this.beams) {
      b.t += dt;
      const want = b.t < LASER_FX.hold ? 1 : 0;
      b.on = want > b.on ? Math.min(1, b.on + dt / LASER_FX.on) : Math.max(0, b.on - dt / (LASER_FX.on * 2));
      if (!want && b.on <= 0) { this.beams.delete(key); continue; }
      if (!b.muzzle.parent) { this.beams.delete(key); continue; } // (its gun was put down)
      const start = b.muzzle.getWorldPosition(_a);
      const len = start.distanceTo(b.end);
      if (len < 0.05) continue;
      _dir.subVectors(b.end, start).divideScalar(len);
      // The beam: a ribbon turned to face the camera, wider the further it is (so it stays a few pixels).
      const wNear = LASER_FX.width * (1 + start.distanceTo(cam) * 0.04), wFar = LASER_FX.width * (1 + b.end.distanceTo(cam) * 0.04);
      _side.crossVectors(_dir, _to.subVectors(cam, start)).normalize();
      _c0.copy(start).addScaledVector(_side, -wNear); _c1.copy(start).addScaledVector(_side, wNear);
      _side.crossVectors(_dir, _to.subVectors(cam, b.end)).normalize();
      _c2.copy(b.end).addScaledVector(_side, -wFar); _c3.copy(b.end).addScaledVector(_side, wFar);
      quad(BEAM, [0, b.on, b.seed, len]);
      const fAt = start.clone().addScaledVector(_dir, 0.03);
      facing(fAt, LASER_FX.flare * (1 + fAt.distanceTo(cam) * 0.03), [1, b.on, b.seed, 0]);
      if (b.hit) {
        const sAt = b.end.clone().addScaledVector(_dir, -0.04);
        facing(sAt, LASER_FX.spot * (1 + sAt.distanceTo(cam) * 0.03), [2, b.on, b.seed, 0]);
        if (b.on > 0.5 && this.sparks.length < this.sparkMax - LASER_FX.sparks) {
          for (let k = 0; k < LASER_FX.sparks; k++) {
            const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.1, Math.random() - 0.5).normalize().multiplyScalar(2 + Math.random() * 4).addScaledVector(_dir, -2.5);
            this.sparks.push({ p: b.end.clone().addScaledVector(_dir, -0.03), v, life: 1, size: 0.012 + Math.random() * 0.018, k: 0.6 + Math.random() * 0.8 });
          }
        }
        if (b.local) lit = b;
      }
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aUV.needsUpdate = this.geo.attributes.aB.needsUpdate = true;
    this.geo.setDrawRange(0, q * 6);
    if (this.light) {
      if (lit) {
        _dir.subVectors(lit.muzzle.getWorldPosition(_a), lit.end).normalize();
        this.light.position.copy(lit.end).addScaledVector(_dir, 0.3);
        this.light.intensity = lit.on * (5 + Math.random() * 1.5);
      } else this.light.intensity = 0;
    }

    // Sparks: fly off, fall, bounce off the floor once or twice, cool and go out.
    const SP = this.sparkGeo.attributes.position.array, SL = this.sparkGeo.attributes.aLife.array, SS = this.sparkGeo.attributes.aSize.array;
    let n = 0;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt / (LASER_FX.sparkLife * s.k);
      if (s.life <= 0) { this.sparks.splice(i, 1); continue; }
      s.v.y -= 9.8 * dt;
      s.v.multiplyScalar(1 - 1.2 * dt);
      s.p.addScaledVector(s.v, dt);
      if (s.p.y < 0.01 && s.v.y < 0) { s.p.y = 0.01; s.v.y *= -0.35; s.v.x *= 0.6; s.v.z *= 0.6; }
      SP[n * 3] = s.p.x; SP[n * 3 + 1] = s.p.y; SP[n * 3 + 2] = s.p.z; SL[n] = s.life; SS[n] = s.size;
      n++;
    }
    this.sparkGeo.attributes.position.needsUpdate = this.sparkGeo.attributes.aLife.needsUpdate = this.sparkGeo.attributes.aSize.needsUpdate = true;
    this.sparkGeo.setDrawRange(0, n);
  }
}
