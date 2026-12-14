// What a grenade leaves around it, on top of the cartoon blast (fx/explosion.js):
//  - a ring of dust racing out low across the floor (stopped short by the furniture in its way);
//  - a ragged, star-shaped scorch: a dark burnt middle with streaks running outward, and a clean gap
//    behind anything that shielded the floor (worked out with rays along the floor);
//  - hot fragments: glowing streaks flying out in straight lines, falling, bouncing off walls and the
//    floor, cooling from white-yellow to red, leaving embers glowing on the floor for a few seconds;
//  - smoke that lingers: grey puffs rising from the spot for several seconds and drifting, and a light haze
//    over the view for a while if you're near.
// Visual only (random), so nothing for the multiplayer server. world: { solids } (ground and rays).
import * as THREE from 'three';

export const EXTRAS = {
  ringPuffs: 40, ringSpeed: [7, 10], // m/s outward (drag 2.2: about 4 m out)
  scorch: { radius: 2.4, max: 10, life: 40, fade: 8, rays: 72 },
  frags: { n: 34, speed: [16, 34], life: 1.3, embers: 0.55 }, // embers: the share that leave one
  embers: { max: 80, life: [3, 6] },
  smoke: { time: 5, rate: 12, life: [7, 11] }, // s it keeps coming, puffs a second at first, each puff's life
  haze: { strength: 0.17, near: 28, rise: 1.5, hold: 4, fade: 8 }, // (near: m from the camera for full haze)
};

const rand = (a, b) => a + Math.random() * (b - a);
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// ---- the scorch: one canvas per blast, drawn with the gaps that blast had --------------------------------
const SCORCH_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
// Multiplied onto the floor: white = no mark. uFade 0 = full, 1 = gone.
const SCORCH_FRAG = 'uniform sampler2D map; uniform float uFade; varying vec2 vUv; void main() { vec3 c = texture2D(map, vUv).rgb; gl_FragColor = vec4(mix(c, vec3(1.0), uFade), 1.0); }';

function scorchCanvas(reach, R) {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d'), k = S / 2 / R; // px a metre
  x.fillStyle = '#fff';
  x.fillRect(0, 0, S, S);
  x.translate(S / 2, S / 2);
  const n = reach.length, at = (a) => reach[Math.round(((a % (2 * Math.PI)) + 2 * Math.PI) / (2 * Math.PI) * n) % n];
  // The burnt middle, clipped to where the blast reached.
  x.save();
  x.beginPath();
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, r = Math.min(reach[i % n], R * rand(0.5, 0.62)) * k; x[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  x.closePath();
  x.clip();
  const g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.62 * k);
  g.addColorStop(0, 'rgb(52,42,33)'); g.addColorStop(0.3, 'rgb(78,64,52)'); g.addColorStop(0.7, 'rgb(165,150,135)'); g.addColorStop(1, 'rgb(255,255,255)');
  x.fillStyle = g;
  x.fillRect(-S, -S, 2 * S, 2 * S);
  x.restore();
  // Streaks running out from it: thin dark wedges, as far as the blast reached that way.
  x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 80; i++) {
    const a = rand(0, Math.PI * 2), L = Math.min(at(a), R * rand(0.55, 1)) * k, w = rand(2, 9);
    if (L < R * 0.3 * k) continue;
    x.save();
    x.rotate(a);
    const sg = x.createLinearGradient(R * 0.2 * k, 0, L, 0);
    sg.addColorStop(0, `rgba(60,48,38,${rand(0.4, 0.75)})`); sg.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = sg;
    x.beginPath(); x.moveTo(R * 0.2 * k, -w); x.lineTo(L, 0); x.lineTo(R * 0.2 * k, w); x.fill();
    x.restore();
  }
  // Pocks: small dark dots where bits hit, inside the reach.
  for (let i = 0; i < 50; i++) {
    const a = rand(0, Math.PI * 2), r = Math.min(at(a), R) * rand(0.25, 0.95) * k;
    x.fillStyle = `rgba(35,28,22,${rand(0.4, 0.9)})`;
    x.beginPath(); x.arc(Math.cos(a) * r, Math.sin(a) * r, rand(1, 3), 0, Math.PI * 2); x.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace; // (multiplied onto the floor as drawn: 0.2 = a fifth as bright)
  return t;
}

// ---- fragments and embers: camera-facing quads, one draw each ------------------------------------------
const STREAK_VERT = `
attribute float aX; attribute vec4 aC;
varying float vX; varying vec4 vC;
void main() { vX = aX; vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const STREAK_FRAG = `
varying float vX; varying vec4 vC;
void main() { float x = abs(vX); float a = (1.0 - smoothstep(0.35, 1.0, x)) * vC.a; gl_FragColor = vec4(mix(vC.rgb, vec3(1.0, 0.97, 0.85), (1.0 - smoothstep(0.0, 0.4, x)) * 0.6), a); }`;
const EMBER_VERT = `
attribute vec4 aC; attribute float aS; varying vec4 vC;
void main() { vC = aC; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = aS * projectionMatrix[1][1] * 300.0 / max(-mv.z, 0.1); }`;
const EMBER_FRAG = `
varying vec4 vC;
void main() { float d = length(gl_PointCoord * 2.0 - 1.0); float core = 1.0 - smoothstep(0.0, 0.45, d); float a = (1.0 - smoothstep(0.3, 1.0, d)) * vC.a;
  gl_FragColor = vec4(mix(vC.rgb, vec3(1.0, 0.92, 0.6), core * 0.8), a); }`;

// Hot colour by how far it has cooled (0 white-yellow .. 1 dull red).
function heat(k, out) {
  const s = [[1, 0.95, 0.7], [1, 0.62, 0.15], [0.85, 0.25, 0.05], [0.45, 0.1, 0.03]];
  const f = Math.min(0.999, Math.max(0, k)) * (s.length - 1), i = Math.floor(f), t = f - i;
  for (let j = 0; j < 3; j++) out[j] = s[i][j] + (s[i + 1][j] - s[i][j]) * t;
  return out;
}

export class BlastExtras {
  // scene; smoke: fx/particles.js Particles (lit puffs); world: { solids }
  constructor(scene, smoke, world) {
    this.scene = scene;
    this.smoke = smoke;
    this.world = world;
    this.scorches = [];
    this.frags = [];
    this.embers = [];
    this.smokers = []; // spots still giving off smoke: { at, t }
    this.hazes = []; // { at, t }
    // Fragments: quads.
    const F = EXTRAS.frags.n * 3;
    const geo = (this.fGeo = new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(F * 12), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(F * 16), 4).setUsage(THREE.DynamicDrawUsage));
    const ax = new Float32Array(F * 4), idx = [];
    for (let i = 0; i < F; i++) { ax.set([-1, 1, -1, 1], i * 4); const b = i * 4; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    geo.setAttribute('aX', new THREE.BufferAttribute(ax, 1));
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.fMax = F;
    this.fMesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: STREAK_VERT, fragmentShader: STREAK_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.fMesh.frustumCulled = false;
    this.fMesh.renderOrder = 4;
    scene.add(this.fMesh);
    // Embers: points.
    const E = EXTRAS.embers.max, eg = (this.eGeo = new THREE.BufferGeometry());
    eg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(E * 3), 3).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('aC', new THREE.BufferAttribute(new Float32Array(E * 4), 4).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(E), 1).setUsage(THREE.DynamicDrawUsage));
    eg.setDrawRange(0, 0);
    this.eMesh = new THREE.Points(eg, new THREE.ShaderMaterial({ vertexShader: EMBER_VERT, fragmentShader: EMBER_FRAG, transparent: true, depthWrite: false, toneMapped: false }));
    this.eMesh.frustumCulled = false;
    this.eMesh.renderOrder = 3;
    scene.add(this.eMesh);
    // The haze over the view.
    this.hazeEl = document.createElement('div');
    this.hazeEl.id = 'blastHaze';
    Object.assign(this.hazeEl.style, { position: 'fixed', inset: '0', pointerEvents: 'none', background: 'radial-gradient(ellipse at 50% 45%, rgba(190,184,176,.75), rgba(170,164,156,1))', opacity: '0', zIndex: '1' });
    document.body.appendChild(this.hazeEl);
  }

  get solids() { return this.world?.solids ?? null; }
  _ray(from, dir, max) { const s = this.solids; return s?.raycast ? s.raycast(from, dir, max) : null; }

  blast(pos) {
    const s = this.solids;
    const floor = s ? s.groundAt(pos.x, pos.z, pos.y + 0.3) : 0, h = pos.y - floor;
    const low = h < 1.4; // (in the air higher than that: no ring, no scorch)
    if (low) {
      this._ring(pos, floor, 1 - h / 1.4);
      this._scorch(pos, floor);
    }
    this._fragments(pos);
    this.smokers.push({ at: new THREE.Vector3(pos.x, Math.max(floor, pos.y - 0.2), pos.z), t: 0 });
    this.hazes.push({ at: pos.clone(), t: 0 });
  }

  // A ring of dust racing out low over the floor; a puff stops short of what's in its way.
  _ring(pos, floor, k) {
    const N = Math.round(EXTRAS.ringPuffs * (0.5 + 0.5 * k));
    for (let i = 0; i < N; i++) {
      const a = (i + Math.random() * 0.6) / N * Math.PI * 2;
      _d.set(Math.cos(a), 0, Math.sin(a));
      const hit = this._ray(_v.set(pos.x, floor + 0.25, pos.z), _d, 6);
      const drag = 2.2, v = Math.min(rand(...EXTRAS.ringSpeed), hit ? Math.max(0.5, hit.distance - 0.3) * drag : 99);
      this.smoke.spawn({
        pos: new THREE.Vector3(pos.x + _d.x * 0.35, floor + rand(0.12, 0.3), pos.z + _d.z * 0.35),
        vel: new THREE.Vector3(_d.x * v, rand(0.15, 0.45), _d.z * v),
        drag, gravity: 0.03, size: rand(0.3, 0.45), size1: rand(1.2, 1.8), grow: 0.4, life: rand(1.5, 2.4),
        frame0: 6, frame1: 52, color: [1.3, 1.17, 1.0], color1: [1.5, 1.42, 1.3], alpha: rand(0.5, 0.65) * (0.6 + 0.4 * k),
        fadeIn: 0.04, fadeOut: 0.5, wind: 0.3, spin: rand(-0.8, 0.8), floor: floor + 0.05,
      });
    }
    // A low, slower cloud of dust round the middle.
    for (let i = 0; i < 10; i++) {
      const a = rand(0, Math.PI * 2), v = rand(1.5, 3.5);
      this.smoke.spawn({
        pos: new THREE.Vector3(pos.x, floor + 0.2, pos.z), vel: new THREE.Vector3(Math.cos(a) * v, rand(0.3, 0.9), Math.sin(a) * v),
        drag: 1.8, size: rand(0.5, 0.8), size1: rand(1.6, 2.4), grow: 0.4, life: rand(1.8, 2.8),
        frame0: 4, frame1: 56, color: [1.2, 1.08, 0.94], color1: [1.45, 1.38, 1.26], alpha: 0.45 * k, fadeIn: 0.05, fadeOut: 0.55, wind: 0.4, spin: rand(-0.5, 0.5),
      });
    }
  }

  // The scorch: how far the blast reached along the floor each way (shielded behind furniture).
  _scorch(pos, floor) {
    const C = EXTRAS.scorch, R = C.radius * rand(0.9, 1.1), reach = [];
    for (let i = 0; i < C.rays; i++) {
      const a = i / C.rays * Math.PI * 2;
      // (the canvas's +x is the world's +x, its +y the world's +z: see the plane's turn below)
      const hit = this._ray(_v.set(pos.x, floor + 0.2, pos.z), _d.set(Math.cos(a), 0, Math.sin(a)), R);
      reach.push(hit ? Math.max(0.15, hit.distance) : R);
    }
    const map = scorchCanvas(reach, R);
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, uFade: { value: 0 } }, vertexShader: SCORCH_VERT, fragmentShader: SCORCH_FRAG,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * R, 2 * R), mat);
    m.rotation.x = -Math.PI / 2; // facing up; the canvas's down (+y) along the world's +z, as the rays were cast
    m.position.set(pos.x, floor + 0.012, pos.z);
    m.renderOrder = 1;
    this.scene.add(m);
    this.scorches.push({ m, t: 0, R });
    while (this.scorches.length > C.max) this._dropScorch(0);
  }
  _dropScorch(i) {
    const { m } = this.scorches[i];
    m.removeFromParent(); m.geometry.dispose(); m.material.uniforms.map.value.dispose(); m.material.dispose();
    this.scorches.splice(i, 1);
  }

  _fragments(pos) {
    const C = EXTRAS.frags;
    for (let i = 0; i < C.n; i++) {
      if (this.frags.length >= this.fMax) this.frags.shift();
      const d = new THREE.Vector3(rand(-1, 1), rand(-0.15, 0.75), rand(-1, 1)).normalize();
      this.frags.push({ p: pos.clone().addScaledVector(d, 0.15).setY(pos.y + 0.15), v: d.multiplyScalar(rand(...C.speed)), t: 0, life: rand(0.6, C.life), bounces: 0, ember: Math.random() < C.embers });
    }
  }
  _ember(p) {
    if (this.embers.length >= EXTRAS.embers.max) this.embers.shift();
    this.embers.push({ p: p.clone(), t: 0, life: rand(...EXTRAS.embers.life), size: rand(0.05, 0.1), ph: rand(0, 6) });
  }

  // Standing on a blast's scorch (p: the feet; not one nearly faded)?
  scorchAt(p) {
    const C = EXTRAS.scorch;
    return this.scorches.some(({ m, t, R }) => t < C.life - C.fade && Math.abs(p.y - m.position.y) < 0.5 && Math.hypot(p.x - m.position.x, p.z - m.position.z) < R * 0.45);
  }

  // Everything gone (a new match).
  clear() {
    while (this.scorches.length) this._dropScorch(0);
    this.frags.length = this.embers.length = this.smokers.length = this.hazes.length = 0;
    this.hazeEl.style.opacity = '0';
  }

  update(dt, camera) {
    const s = this.solids;
    // Scorches fading.
    const C = EXTRAS.scorch;
    for (let i = this.scorches.length - 1; i >= 0; i--) {
      const sc = this.scorches[i];
      sc.t += dt;
      if (sc.t >= C.life) { this._dropScorch(i); continue; }
      sc.m.material.uniforms.uFade.value = THREE.MathUtils.smoothstep(sc.t, C.life - C.fade, C.life);
    }
    // Fragments: straight lines falling, bouncing off what they meet.
    for (let i = this.frags.length - 1; i >= 0; i--) {
      const f = this.frags[i];
      f.t += dt;
      f.v.y -= 9.8 * dt;
      const step = f.v.length() * dt;
      let dead = f.t >= f.life;
      if (!dead && step > 0) {
        _d.copy(f.v).divideScalar(f.v.length());
        const hit = this._ray(f.p, _d, step);
        if (hit) {
          f.p.addScaledVector(_d, Math.max(0, hit.distance - 0.02));
          _n.copy(hit.normal ?? UP);
          if (_n.dot(_d) > 0) _n.negate();
          f.bounces++;
          const floorHit = _n.y > 0.6;
          if (f.bounces > 2 || f.v.length() < 5 || (floorHit && Math.abs(f.v.y) < 4)) {
            dead = true;
            if (f.ember && floorHit) this._ember(f.p);
          } else {
            f.v.reflect(_n).multiplyScalar(rand(0.3, 0.5));
            if (floorHit && f.ember && Math.random() < 0.4) this._ember(f.p);
          }
        } else f.p.addScaledVector(f.v, dt);
      }
      if (!dead && s && f.p.y < s.groundAt(f.p.x, f.p.z, f.p.y + 0.5) - 0.05) dead = true; // (fallen through a gap)
      if (dead) this.frags.splice(i, 1);
    }
    // Their streaks.
    const P = this.fGeo.attributes.position.array, A = this.fGeo.attributes.aC.array, cam = camera.position, col = [0, 0, 0];
    let n = 0;
    const tail = new THREE.Vector3(), side = new THREE.Vector3(), to = new THREE.Vector3();
    for (const f of this.frags) {
      const sp = f.v.length();
      if (sp < 1e-3) continue;
      _d.copy(f.v).divideScalar(sp);
      tail.copy(f.p).addScaledVector(_d, -Math.min(1.2, sp * 0.03));
      const w = 0.022 * (1 + f.p.distanceTo(cam) * 0.04);
      side.crossVectors(_d, to.subVectors(cam, f.p)).normalize().multiplyScalar(w);
      const o = n * 12;
      P[o] = tail.x - side.x; P[o + 1] = tail.y - side.y; P[o + 2] = tail.z - side.z;
      P[o + 3] = tail.x + side.x; P[o + 4] = tail.y + side.y; P[o + 5] = tail.z + side.z;
      P[o + 6] = f.p.x - side.x; P[o + 7] = f.p.y - side.y; P[o + 8] = f.p.z - side.z;
      P[o + 9] = f.p.x + side.x; P[o + 10] = f.p.y + side.y; P[o + 11] = f.p.z + side.z;
      heat(f.t / f.life, col);
      const a = 1 - THREE.MathUtils.smoothstep(f.t / f.life, 0.7, 1);
      for (let j = 0; j < 4; j++) { const c = (n * 4 + j) * 4; A[c] = col[0]; A[c + 1] = col[1]; A[c + 2] = col[2]; A[c + 3] = j < 2 ? 0 : a; }
      n++;
    }
    this.fGeo.attributes.position.needsUpdate = this.fGeo.attributes.aC.needsUpdate = true;
    this.fGeo.setDrawRange(0, n * 6);
    // Embers on the floor: glowing, flickering, cooling.
    const EP = this.eGeo.attributes.position.array, EC = this.eGeo.attributes.aC.array, ES = this.eGeo.attributes.aS.array;
    let m = 0;
    for (let i = this.embers.length - 1; i >= 0; i--) if ((this.embers[i].t += dt) >= this.embers[i].life) this.embers.splice(i, 1);
    for (const e of this.embers) {
      const k = e.t / e.life, fl = 0.75 + 0.25 * Math.sin(e.t * 13 + e.ph) * Math.sin(e.t * 7.3 + e.ph * 2);
      heat(0.15 + k * 0.7, col);
      EP[m * 3] = e.p.x; EP[m * 3 + 1] = e.p.y + 0.02; EP[m * 3 + 2] = e.p.z;
      EC[m * 4] = col[0]; EC[m * 4 + 1] = col[1]; EC[m * 4 + 2] = col[2]; EC[m * 4 + 3] = fl * (1 - THREE.MathUtils.smoothstep(k, 0.6, 1));
      ES[m] = e.size * (0.8 + 0.2 * fl);
      m++;
    }
    this.eGeo.attributes.position.needsUpdate = this.eGeo.attributes.aC.needsUpdate = this.eGeo.attributes.aS.needsUpdate = true;
    this.eGeo.setDrawRange(0, m);
    // Smoke still coming off the spots, thinning out.
    const SM = EXTRAS.smoke;
    for (let i = this.smokers.length - 1; i >= 0; i--) {
      const sm = this.smokers[i];
      sm.t += dt;
      if (sm.t >= SM.time) { this.smokers.splice(i, 1); continue; }
      const k = 1 - sm.t / SM.time;
      sm.acc = (sm.acc ?? 0) + dt * SM.rate * k;
      for (; sm.acc >= 1; sm.acc--) {
        const a = rand(0, Math.PI * 2), r = rand(0, 0.6);
        this.smoke.spawn({
          pos: new THREE.Vector3(sm.at.x + Math.cos(a) * r, sm.at.y + rand(0.1, 0.5), sm.at.z + Math.sin(a) * r),
          vel: new THREE.Vector3(rand(-0.15, 0.15), rand(0.8, 1.6), rand(-0.15, 0.15)),
          drag: 0.25, gravity: 0.05, size: rand(0.4, 0.7), size1: rand(2.6, 4), grow: 0.55, life: rand(...SM.life),
          frame0: 2, frame1: 60, color: [0.85, 0.83, 0.8], color1: [1.35, 1.33, 1.3], alpha: rand(0.3, 0.42) * (0.5 + 0.5 * k),
          fadeIn: 0.08, fadeOut: 0.45, wind: 1, spin: rand(-0.3, 0.3),
        });
      }
    }
    // The haze: up over a second or two near a blast, then clearing.
    const H = EXTRAS.haze;
    let haze = 0;
    for (let i = this.hazes.length - 1; i >= 0; i--) {
      const hz = this.hazes[i];
      hz.t += dt;
      const end = H.rise + H.hold + H.fade;
      if (hz.t >= end) { this.hazes.splice(i, 1); continue; }
      const k = hz.t < H.rise ? hz.t / H.rise : hz.t < H.rise + H.hold ? 1 : 1 - (hz.t - H.rise - H.hold) / H.fade;
      const near = 1 - THREE.MathUtils.smoothstep(camera.position.distanceTo(hz.at), H.near * 0.5, H.near * 1.6);
      haze += H.strength * k * near;
    }
    this.hazeEl.style.opacity = Math.min(0.3, haze).toFixed(3);
  }
}
