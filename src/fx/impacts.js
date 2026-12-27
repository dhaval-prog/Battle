// Bullet hits on things (not people), done for real rather than as a cartoon star: a split-second hot flash
// on hard surfaces, a jet of dust out along the surface's normal in the colour of what was hit, a spray of
// small bits that fall and bounce, and a hole left in the surface that fades after a while.
// Surfaces (IMPACT): 'fabric' (the sofas: no flash, dark fibres, a soft puff), 'wood' (the TV unit), 'floor'
// (the tiles), 'metal', 'stone' (rocks), 'dirt' and 'grass' (the forest floor) and 'wall' (anything else).
import * as THREE from 'three';
import { FX_LOOK, grade, mix } from './fxLook.js';
import { DUST_OF } from './moveDust.js';

export const IMPACT = {
  fabric: { flash: 0, dust: [0.2, 0.2, 0.22], bits: [0.03, 0.03, 0.035], n: 3, puff: 0.12, speed: 1.6, hole: 0.07, holeDark: 0.85 },
  wood: { flash: 0.18, dust: [0.42, 0.31, 0.2], bits: [0.12, 0.075, 0.04], n: 11, puff: 0.13, speed: 2.8, hole: 0.05, holeDark: 0.9 },
  floor: { flash: 0.18, dust: [0.86, 0.85, 0.82], bits: [0.5, 0.49, 0.47], n: 9, puff: 0.15, speed: 3, hole: 0.06, holeDark: 0.7 },
  // Metal (the containers, the tank, lamps, rails, ribbed sheds): a bigger hot flash, a spray of sparks
  // (SPARKS), hardly any dust, few bits, a small bright hole.
  metal: { flash: 0.3, dust: [0.55, 0.53, 0.5], bits: [0.35, 0.36, 0.38], n: 3, puff: 0.08, speed: 2, hole: 0.04, holeDark: 0.6, sparks: 14 },
  wall: { flash: 0.18, dust: [0.9, 0.88, 0.84], bits: [0.55, 0.53, 0.5], n: 10, puff: 0.15, speed: 2.8, hole: 0.055, holeDark: 0.75 },
  // Rock (the forest's boulders): sharp grey chips flung hard, a few sparks off the stone, a grey puff.
  stone: { flash: 0.22, dust: [0.66, 0.65, 0.62], bits: [0.42, 0.41, 0.39], n: 13, puff: 0.14, speed: 3.4, hole: 0.045, holeDark: 0.7, sparks: 4 },
  // Earth (the forest floor, its needles and leaves): no flash, a brown spray of soil and clods kicked up high.
  dirt: { flash: 0, dust: [0.45, 0.36, 0.26], bits: [0.24, 0.17, 0.11], n: 15, puff: 0.2, speed: 3.6, hole: 0.07, holeDark: 0.85 },
  // Grass: blades and soil, a little dust.
  grass: { flash: 0, dust: [0.5, 0.45, 0.32], bits: [0.22, 0.38, 0.12], n: 13, puff: 0.16, speed: 3.1, hole: 0.06, holeDark: 0.8 },
};
// A bullet's puff is the same dust a foot kicks off that surface (fx/moveDust.js DUST_OF, already in the warm grade
// of fx/fxLook.js), a little lighter as it bursts; its bits in the same grade.
for (const [k, I] of Object.entries(IMPACT)) {
  const D = DUST_OF[k];
  if (D) I.dust = mix(D.c, D.c1, FX_LOOK.impactLift);
  else I.dust = grade(I.dust);
  I.bits = grade(I.bits);
}
// The furniture's own bigger reaction on top (in metres, the furniture being giant): the TV unit throws wood
// splinters (long thin sticks) and chunks with a puff of sawdust; a sofa throws scraps of its navy fabric and
// crumbs of yellow foam with a little fluff. Each: [how many, size [min, max] as [x, y, z], colours, speed].
export const CHUNKS = {
  wood: { puff: [0.9, 0.81, 0.68], parts: [
    { n: 7, size: [[0.05, 0.05, 0.45], [0.12, 0.1, 1.2]], cols: [[0.79, 0.54, 0.33], [0.89, 0.72, 0.53], [0.94, 0.81, 0.62]], speed: 5 },
    { n: 4, size: [[0.14, 0.1, 0.14], [0.3, 0.22, 0.35]], cols: [[0.54, 0.35, 0.21], [0.79, 0.54, 0.33]], speed: 4 },
  ] },
  fabric: { puff: [0.96, 0.92, 0.82], parts: [
    { n: 6, size: [[0.25, 0.025, 0.2], [0.6, 0.03, 0.45]], cols: [[0.17, 0.21, 0.33], [0.23, 0.27, 0.41]], speed: 3.5, flutter: true },
    { n: 7, size: [[0.09, 0.09, 0.09], [0.22, 0.2, 0.2]], cols: [[0.95, 0.87, 0.55], [1, 0.95, 0.76]], speed: 4.2 },
    { n: 5, size: [[0.16, 0.12, 0.16], [0.34, 0.24, 0.3]], cols: [[0.98, 0.97, 0.94], [0.93, 0.92, 0.9]], speed: 2.2, float: true }, // (wisps of the cushions' white stuffing, drifting down slowly)
  ] },
};
// Sparks off metal: short hot streaks flung out (reflected off the face), falling, cooling from white to orange.
const SPARKS = { max: 160, speed: [3.5, 8], life: [0.18, 0.45], len: 0.1, gravity: 9 };
const BITS = 400, HOLES = 120, FLASHES = 8, GLOWS = 40, GLOW_LIFE = 1.4;
const HOLE_LIFE = 25, HOLE_FADE = 5, BIT_LIFE = 1.4, CHUNK_LIFE = 2.6, FLASH_LIFE = 0.06;
const rand = (a, b) => a + Math.random() * (b - a);
const _sc = new THREE.Color(), srgb = (c) => { _sc.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [_sc.r, _sc.g, _sc.b]; }; // (CHUNKS' colours as seen)

// A hole: a dark, slightly ragged middle with a lighter crushed ring round it, soft at the edge.
function holeTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2;
  const ring = g.createRadialGradient(m, m, 0, m, m, m);
  ring.addColorStop(0, 'rgba(0,0,0,1)');
  ring.addColorStop(0.28, 'rgba(10,8,6,1)');
  ring.addColorStop(0.42, 'rgba(40,34,28,0.75)');
  ring.addColorStop(0.65, 'rgba(70,62,54,0.25)');
  ring.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = ring;
  g.beginPath();
  for (let k = 0; k <= 24; k++) { const a = (k / 24) * Math.PI * 2, r = m * (0.82 + 0.18 * Math.sin(k * 2.7) * Math.cos(k * 1.3)); g[k ? 'lineTo' : 'moveTo'](m + Math.cos(a) * r, m + Math.sin(a) * r); }
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// A glowing hole: a hot core with a soft edge, white (tinted per gun).
function holeGlowTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2, r = g.createRadialGradient(m, m, 0, m, m, m);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.3, 'rgba(255,255,255,0.9)'); r.addColorStop(0.65, 'rgba(255,255,255,0.3)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}
function glowTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2, r = g.createRadialGradient(m, m, 0, m, m, m);
  r.addColorStop(0, 'rgba(255,250,235,1)');
  r.addColorStop(0.25, 'rgba(255,200,120,0.85)');
  r.addColorStop(0.6, 'rgba(255,140,50,0.25)');
  r.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, S, S);
  return new THREE.CanvasTexture(c);
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _c = new THREE.Color();
const Z = new THREE.Vector3(0, 0, 1), _t = new THREE.Vector3(), _u = new THREE.Vector3();

export class Impacts {
  // smoke: the soft smoke pops (fx/pop.js, soft) the dust is drawn with.
  constructor(scene, smoke) {
    this.smoke = smoke;
    // Bits: small chips, lit, each its own colour.
    this.bitMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 }), BITS);
    this.bitMesh.setColorAt(0, _c.setRGB(1, 1, 1));
    this.bitMesh.count = 0;
    this.bitMesh.frustumCulled = false;
    scene.add(this.bitMesh);
    this.bits = [];
    // Holes: flat on the surface they're in, darkening it (multiplied), fading away at the end.
    const hm = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.holeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), hm, HOLES);
    this.holeMesh.setColorAt(0, _c.setRGB(1, 1, 1));
    hm.onBeforeCompile = (sh) => { // (instance colour's red: how much is left, 1 to 0)
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_INSTANCING_COLOR\n diffuseColor.a *= vColor.r;\n#endif');
    };
    this.holeMesh.count = 0;
    this.holeMesh.frustumCulled = false;
    this.holeMesh.renderOrder = 1;
    scene.add(this.holeMesh);
    this.holes = [];
    // Flashes: a tiny hot glow for a frame or two.
    // Glowing holes (glow): a hot spot where a round went in, in the gun's colour, cooling off in GLOW_LIFE s.
    // (drawn over, not added: on the white floor added light would vanish. The instance colour's brightest channel is
    // how much is left: the colour itself is that, brought back up to full.)
    const gm = new THREE.MeshBasicMaterial({ map: holeGlowTexture(), transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    gm.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_INSTANCING_COLOR\n float lv = max(vColor.r, max(vColor.g, vColor.b));\n diffuseColor.rgb *= vColor / max(lv, 1e-3);\n diffuseColor.a *= clamp(lv * 1.6, 0.0, 1.0);\n#endif');
    };
    this.glowMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), gm, GLOWS);
    this.glowMesh.setColorAt(0, _c.setRGB(1, 1, 1));
    this.glowMesh.count = 0;
    this.glowMesh.frustumCulled = false;
    this.glowMesh.renderOrder = 3;
    scene.add(this.glowMesh);
    this.glows = [];
    const fm = new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    // Sparks: line segments, each a streak along its own velocity (SPARKS), added light.
    {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS.max * 6), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SPARKS.max * 6), 3).setUsage(THREE.DynamicDrawUsage));
      g.setDrawRange(0, 0);
      this.sparkLines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
      this.sparkLines.frustumCulled = false;
      this.sparkLines.renderOrder = 4;
      scene.add(this.sparkLines);
      this.sparks = [];
    }
    this.flashes = Array.from({ length: FLASHES }, () => { const s = new THREE.Sprite(fm); s.visible = false; s.userData.age = 9; scene.add(s); return s; });
    this._fi = 0;
  }

  // A hit at p on a face with normal n (unit, facing the shooter), of surface `kind`; dir: the bullet's way.
  // small: a buckshot pellet (less of everything).
  // chunky: the Thompson's heavy .45, throwing big jagged splinters of what it hit as well.
  // thin: a shot of the player's own fired aiming down the sight: a little dust, quickly gone, so the target
  // stays in sight.
  hit(p, n, kind = 'wall', dir = null, small = false, { chunky = false, thin = false } = {}) {
    const K = IMPACT[kind] ?? IMPACT.wall, k = small ? 0.5 : 1;
    const out = _p.copy(n);
    // Glancing shots throw their dust partly on along the way the bullet went (reflected).
    if (dir) out.addScaledVector(_t.copy(dir).addScaledVector(n, -2 * dir.dot(n)), 0.35).normalize();
    const at = p.clone().addScaledVector(n, 0.02);
    // The flash.
    if (K.flash && !small) {
      const f = this.flashes[this._fi++ % FLASHES];
      f.position.copy(at);
      f.scale.setScalar(K.flash * rand(0.8, 1.2));
      f.material.rotation = rand(0, 6);
      f.visible = true;
      f.userData.age = 0;
    }
    // Sparks (metal), sprayed round the bounce off the face.
    if (K.sparks) for (let i = 0; i < Math.round(K.sparks * (small ? 0.4 : 1)); i++) {
      if (this.sparks.length >= SPARKS.max) this.sparks.shift();
      const v = out.clone().add(_u.set(rand(-0.7, 0.7), rand(-0.3, 0.8), rand(-0.7, 0.7))).normalize().multiplyScalar(rand(...SPARKS.speed));
      this.sparks.push({ p: at.clone(), v, age: 0, life: rand(...SPARKS.life) });
    }
    // The dust: a quick jet along the normal that slows and spreads, and a slower cloud hanging after it.
    for (let i = 0; i < (thin ? 1 : Math.round(3 * k) + 1); i++) {
      const v = out.clone().multiplyScalar(K.speed * rand(0.5, 1) * k).add(_u.set(rand(-0.4, 0.4), rand(-0.1, 0.5), rand(-0.4, 0.4)));
      this.smoke.spawn({ pos: at.clone(), vel: v, drag: 4.5, size: K.puff * rand(0.7, 1.1) * (small ? 0.6 : 1), life: rand(0.6, 1.1) * (thin ? 0.5 : 1), tile: Math.floor(rand(0, 4)), spin: rand(-1, 1), color: K.dust, alpha: rand(0.45, 0.65) * (thin ? 0.5 : 1), grow: thin ? 2.5 : 4 });
    }
    if (!thin) this.smoke.spawn({ pos: at.clone().addScaledVector(out, 0.05), vel: out.clone().multiplyScalar(0.3).setY(0.15), drag: 1.5, size: K.puff * 1.6 * (small ? 0.6 : 1), life: rand(1.4, 2), tile: Math.floor(rand(0, 4)), spin: rand(-0.4, 0.4), color: K.dust, alpha: 0.3, grow: 2.5 });
    // The bits.
    for (let i = 0; i < Math.round(K.n * k); i++) {
      if (this.bits.length >= BITS) this.bits.shift();
      const v = out.clone().multiplyScalar(rand(1.5, 4) * (kind === 'fabric' ? 0.5 : 1)).add(_u.set(rand(-1.2, 1.2), rand(0.2, 1.6), rand(-1.2, 1.2)));
      const s = rand(0.012, 0.03) * (kind === 'fabric' ? 0.7 : 1);
      this.bits.push({ pos: at.clone(), vel: v, q: new THREE.Quaternion().random(), spin: new THREE.Vector3(rand(-20, 20), rand(-20, 20), rand(-20, 20)), s: new THREE.Vector3(s, s * rand(0.3, 0.8), s * rand(0.5, 1)), col: K.bits, age: 0, life: BIT_LIFE, rest: false, floor: p.y - 3 });
    }
    // The Thompson's: a handful of big, flat, jagged splinters of the surface flung out hard.
    if (chunky && !small) for (let i = 0; i < 5; i++) {
      if (this.bits.length >= BITS) this.bits.shift();
      const v = out.clone().multiplyScalar(rand(2.5, 5)).add(_u.set(rand(-1.6, 1.6), rand(1, 2.6), rand(-1.6, 1.6)));
      const s = rand(0.045, 0.08) * (kind === 'fabric' ? 0.6 : 1);
      const col = K.bits.map((c) => Math.min(1, c * rand(1.1, 1.5)));
      this.bits.push({ pos: at.clone(), vel: v, q: new THREE.Quaternion().random(), spin: new THREE.Vector3(rand(-16, 16), rand(-16, 16), rand(-16, 16)), s: new THREE.Vector3(s, s * rand(0.15, 0.3), s * rand(1.2, 2.2)), col, age: 0, life: BIT_LIFE * 1.6, rest: false, floor: p.y - 3 });
    }
    // The furniture's splinters, scraps and crumbs (CHUNKS), and its sawdust or fluff.
    const C = CHUNKS[kind];
    if (C) {
      for (const P of C.parts) for (let i = 0; i < Math.round(P.n * k); i++) {
        if (this.bits.length >= BITS) this.bits.shift();
        const v = out.clone().multiplyScalar(P.speed * rand(0.5, 1.1)).add(_u.set(rand(-1.8, 1.8), rand(0.5, 3), rand(-1.8, 1.8)));
        const [a, b] = P.size, f = rand(0, 1);
        this.bits.push({ pos: at.clone().addScaledVector(out, 0.1), vel: v, q: new THREE.Quaternion().random(), spin: new THREE.Vector3(rand(-12, 12), rand(-12, 12), rand(-12, 12)),
          s: new THREE.Vector3(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * rand(0, 1), a[2] + (b[2] - a[2]) * rand(0, 1)), col: srgb(P.cols[i % P.cols.length]), age: 0, life: CHUNK_LIFE * rand(0.8, 1.1) * (P.float ? 2.2 : 1), rest: false, floor: p.y - 8, flutter: !!P.flutter || !!P.float, float: !!P.float });
      }
      for (let i = 0; i < (thin ? 0 : Math.round(4 * k)); i++) {
        const v = out.clone().multiplyScalar(rand(0.8, 2)).add(_u.set(rand(-0.6, 0.6), rand(0.2, 0.9), rand(-0.6, 0.6)));
        this.smoke.spawn({ pos: at.clone().addScaledVector(out, 0.3), vel: v, drag: 2.2, size: rand(0.35, 0.6) * k, life: rand(1, 1.6), tile: Math.floor(rand(0, 4)), spin: rand(-0.6, 0.6), color: C.puff, alpha: 0.4, grow: 2.4 });
      }
    }
    // The hole.
    if (this.holes.length >= HOLES) this.holes.shift();
    _q.setFromUnitVectors(Z, n).multiply(new THREE.Quaternion().setFromAxisAngle(Z, rand(0, Math.PI * 2)));
    const r = K.hole * rand(0.85, 1.15) * (small ? 0.55 : 1);
    this.holes.push({ m: new THREE.Matrix4().compose(p.clone().addScaledVector(n, 0.004), _q.clone(), new THREE.Vector3(r, r, 1)), age: 0 });
  }

  // A glowing hole at p (normal n): color [r, g, b], size m. Cools off and goes in GLOW_LIFE s.
  _updateSparks(dt) {
    const S = this.sparks, g = this.sparkLines.geometry, P = g.attributes.position.array, C = g.attributes.color.array;
    for (let i = S.length - 1; i >= 0; i--) if ((S[i].age += dt) > S[i].life) S.splice(i, 1);
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      s.v.y -= SPARKS.gravity * dt;
      s.v.multiplyScalar(Math.exp(-1.5 * dt));
      s.p.addScaledVector(s.v, dt);
      const k = 1 - s.age / s.life, o = i * 6, l = SPARKS.len * (0.4 + k) / Math.max(0.5, s.v.length()); // (a streak SPARKS.len m long, shorter as it cools)
      P[o] = s.p.x; P[o + 1] = s.p.y; P[o + 2] = s.p.z;
      P[o + 3] = s.p.x - s.v.x * l; P[o + 4] = s.p.y - s.v.y * l; P[o + 5] = s.p.z - s.v.z * l;
      const r = 1.6 * k + 0.4, gg = (0.55 + 0.6 * k * k) * k, b = 0.6 * k * k * k; // (white hot, then orange, fading)
      C[o] = r; C[o + 1] = gg; C[o + 2] = b; C[o + 3] = r * 0.4; C[o + 4] = gg * 0.3; C[o + 5] = b * 0.2;
    }
    g.setDrawRange(0, S.length * 2);
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
  }

  glow(p, n, color, size = 0.12) {
    if (this.glows.length >= GLOWS) this.glows.shift();
    _q.setFromUnitVectors(Z, n);
    this.glows.push({ m: new THREE.Matrix4().compose(p.clone().addScaledVector(n, 0.006), _q.clone(), new THREE.Vector3(size, size, 1)), c: color, age: 0 });
  }

  clearGlows() { this.glows.length = 0; this.glowMesh.count = 0; }

  update(dt, floorAt) {
    if (this.sparks.length || this.sparkLines.geometry.drawRange.count) this._updateSparks(dt);
    const G = this.glows;
    for (let i = G.length - 1; i >= 0; i--) if ((G[i].age += dt) > GLOW_LIFE) G.splice(i, 1);
    for (let i = 0; i < G.length; i++) {
      const k = 1 - G[i].age / GLOW_LIFE, hot = Math.max(0, k - 0.65) / 0.35; // (white hot at first, cooling to the colour, then gone)
      const c = G[i].c, a = Math.min(1, k * 1.25);
      this.glowMesh.setMatrixAt(i, G[i].m);
      this.glowMesh.setColorAt(i, _c.setRGB((c[0] + (1 - c[0]) * hot * 0.8) * a, (c[1] + (1 - c[1]) * hot * 0.8) * a, (c[2] + (1 - c[2]) * hot * 0.8) * a));
    }
    this.glowMesh.count = G.length;
    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;
    for (const f of this.flashes) if (f.visible && (f.userData.age += dt) > FLASH_LIFE) f.visible = false;
    // Bits: fly, fall and come to rest on the floor (floorAt(x, z, y) where given, else where they started less 3 m).
    const B = this.bits;
    for (let i = B.length - 1; i >= 0; i--) {
      const b = B[i];
      if ((b.age += dt) > b.life) { B.splice(i, 1); continue; }
      if (b.rest) continue;
      b.vel.y -= (b.float ? 1.2 : b.flutter ? 4 : 9.8) * dt; // (a scrap of cloth falls slower, drifting; stuffing slower still)
      b.vel.multiplyScalar(1 - (b.float ? 3.2 : b.flutter ? 2.5 : 1.2) * dt);
      if (b.float) { b.vel.x += Math.sin(b.age * 3 + b.pos.y) * 0.8 * dt; b.vel.z += Math.cos(b.age * 2.4 + b.pos.x) * 0.8 * dt; }
      b.pos.addScaledVector(b.vel, dt);
      b.q.multiply(_q.setFromEuler(new THREE.Euler(b.spin.x * dt, b.spin.y * dt, b.spin.z * dt))).normalize();
      // (the floor under it, worked out again only once it has moved: a query per bit per frame added up)
      if (floorAt && (b.fx === undefined || Math.abs(b.pos.x - b.fx) + Math.abs(b.pos.z - b.fz) > 0.15)) { const f = floorAt(b.pos.x, b.pos.z, b.pos.y + 0.2); b.fl = Number.isFinite(f) ? f : b.floor; b.fx = b.pos.x; b.fz = b.pos.z; }
      const fl = floorAt ? b.fl : b.floor;
      if (b.pos.y < fl) { b.pos.y = fl; if (b.vel.y < -1.2) { b.vel.y *= -0.3; b.vel.x *= 0.5; b.vel.z *= 0.5; b.spin.multiplyScalar(0.5); } else b.rest = true; }
    }
    for (let i = 0; i < B.length; i++) {
      const b = B[i], shrink = Math.min(1, (b.life - b.age) / 0.3);
      this.bitMesh.setMatrixAt(i, _m.compose(b.pos, b.q, _s.copy(b.s).multiplyScalar(shrink)));
      this.bitMesh.setColorAt(i, _c.setRGB(...b.col));
    }
    this.bitMesh.count = B.length;
    this.bitMesh.instanceMatrix.needsUpdate = true;
    if (this.bitMesh.instanceColor) this.bitMesh.instanceColor.needsUpdate = true;
    // Holes.
    const H = this.holes;
    // (rewritten only when the list changes; the colours only of those fading out: hundreds of holes, every frame, added up)
    let gone = false;
    for (let i = H.length - 1; i >= 0; i--) if ((H[i].age += dt) > HOLE_LIFE) { H.splice(i, 1); gone = true; }
    if (gone || H.length !== this._holeN || H[H.length - 1] !== this._holeLast) {
      for (let i = 0; i < H.length; i++) { this.holeMesh.setMatrixAt(i, H[i].m); this.holeMesh.setColorAt(i, _c.setScalar(1)); }
      this.holeMesh.count = H.length; this._holeN = H.length; this._holeLast = H[H.length - 1];
      this.holeMesh.instanceMatrix.needsUpdate = true;
      var colDirty = true;
    }
    let fading = !!colDirty;
    for (let i = 0; i < H.length && H[i].age > HOLE_LIFE - HOLE_FADE; i++) { this.holeMesh.setColorAt(i, _c.setScalar(1 - THREE.MathUtils.smoothstep(H[i].age, HOLE_LIFE - HOLE_FADE, HOLE_LIFE))); fading = true; }
    if (this.holeMesh.instanceColor && fading) this.holeMesh.instanceColor.needsUpdate = true;
  }
}
