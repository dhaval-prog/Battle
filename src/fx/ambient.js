// Life in the air (AMBIENT), all seen only, round the camera:
//  - Leaves falling in the forest: a few at a time from up in the canopy, fluttering and tumbling as they drift
//    down, lying a moment on the floor, then gone (only while the camera's in the forest: inForest).
//  - Over a blast (blast(at)): embers rising from where it burned, glowing and cooling, and flakes of grey ash
//    drifting down round it for a while.
//  - Dust indoors (stir(at, k)): motes thrown up into the air by someone running about inside, or by a blast
//    shaking a room, lit warm, drifting and slowly settling.
// Two draws (the leaves and ash, painted; the embers and motes, added light), each a pool of points, each point
// with its own colour, size, turn and squash (a leaf tumbling shows edge-on), written each frame.
import * as THREE from 'three';

export const AMBIENT = {
  leaves: { n: 70, rate: 3.2, r: 14, up: [5, 11], fall: [0.55, 1.0], sway: 0.9, size: [0.09, 0.15], ahead: 0.75, rest: 3, colors: [[0.87, 0.37, 0.11], [0.99, 0.73, 0.42], [0.62, 0.75, 0.27], [0.75, 0.52, 0.2]] },
  embers: { per: 26, life: [1.5, 4], rise: [0.5, 1.4], size: [0.025, 0.05], for: 6 },
  ash: { per: 34, life: [4, 8], size: [0.03, 0.06], r: 3.5, for: 9 },
  dust: { life: [3, 6], size: [0.012, 0.028], max: 260, run: 7, blast: 70, blastR: 6 },
};
const rand = (a, b) => a + Math.random() * (b - a);
const _c = new THREE.Color(), lin = (c) => { _c.setRGB(c[0], c[1], c[2], THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; };
const LEAF_LIN = AMBIENT.leaves.colors.map(lin); // (the palette's colours as the shader wants them)
const _fw = new THREE.Vector3();

const VERT = /* glsl */ `
attribute vec4 aCol;   // colour, alpha
attribute vec3 aSRS;   // size (m), turn, squash
uniform float uPx;
varying vec4 vCol;
varying vec2 vRS;
void main() {
  vCol = aCol; vRS = aSRS.yz;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSRS.x * uPx / max(0.3, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
varying vec4 vCol;
varying vec2 vRS;
void main() {
  vec2 q = gl_PointCoord - 0.5;
  float c = cos(vRS.x), s = sin(vRS.x);
  q = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
#ifdef LEAF
  q.x /= max(0.15, vRS.y);                                  // (tumbling: edge-on)
  float d = length(vec2(q.x * 2.1, q.y)) + abs(q.x) * 0.6;  // (a leaf: pointed at the ends)
  float a = smoothstep(0.5, 0.42, d);
  float rib = 1.0 - 0.25 * smoothstep(0.03, 0.0, abs(q.x));
  gl_FragColor = vec4(vCol.rgb * rib * (0.75 + 0.25 * vRS.y), a * vCol.a);
  if (gl_FragColor.a < 0.02) discard;
#else
  float a = smoothstep(0.5, 0.0, length(q)) * vCol.a;
  gl_FragColor = vec4(vCol.rgb * a, 1.0);
#endif
}`;

class Pool {
  constructor(scene, max, leaf) {
    this.max = max; this.list = [];
    const g = (this.geo = new THREE.BufferGeometry());
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.srs = new Float32Array(max * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSRS', new THREE.BufferAttribute(this.srs, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uPx: { value: 900 } }, defines: leaf ? { LEAF: '' } : {},
      transparent: true, depthWrite: false, blending: leaf ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Points(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.raycast = () => {};
    scene.add(this.mesh);
  }
  add(o) { if (this.list.length >= this.max) this.list.shift(); this.list.push(o); return o; }
  write() {
    const L = this.list, n = Math.min(L.length, this.max);
    for (let i = 0; i < n; i++) {
      const o = L[i];
      this.pos[i * 3] = o.p.x; this.pos[i * 3 + 1] = o.p.y; this.pos[i * 3 + 2] = o.p.z;
      this.col[i * 4] = o.c[0]; this.col[i * 4 + 1] = o.c[1]; this.col[i * 4 + 2] = o.c[2]; this.col[i * 4 + 3] = o.a;
      this.srs[i * 3] = o.s; this.srs[i * 3 + 1] = o.rot; this.srs[i * 3 + 2] = o.sq ?? 1;
    }
    this.geo.setDrawRange(0, n);
    for (const k of ['position', 'aCol', 'aSRS']) this.geo.attributes[k].needsUpdate = true;
  }
}

export class Ambient {
  // inForest(p): true in the forest (its leaves); floorAt(x, z, y): the floor's height there.
  constructor(scene, { inForest = () => false, floorAt = () => 0, quality = 'high' } = {}) {
    this.inForest = inForest; this.floorAt = floorAt;
    const k = quality === 'low' ? 0.5 : 1;
    this.painted = new Pool(scene, Math.round((AMBIENT.leaves.n + AMBIENT.ash.per * 3) * k), true); // (leaves and ash)
    this.light = new Pool(scene, Math.round((AMBIENT.dust.max + AMBIENT.embers.per * 3) * k), false); // (embers and motes)
    this.k = k; this.leafAcc = 0; this.blasts = [];
  }
  // A blast at `at` (world): embers and ash over it for a while, dust stirred up round it.
  blast(at) {
    this.blasts.push({ p: at.clone(), t: 0, ea: 0, aa: 0 });
    if (this.blasts.length > 3) this.blasts.shift();
    this.stir(at, AMBIENT.dust.blast * this.k, AMBIENT.dust.blastR);
  }
  // Dust thrown up into the air at `at`: n motes, within r m.
  stir(at, n = 1, r = 0.6) {
    const D = AMBIENT.dust;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * r;
      this.light.add({ kind: 'dust', p: new THREE.Vector3(at.x + Math.cos(a) * d, at.y + rand(0.1, 1.4), at.z + Math.sin(a) * d),
        v: new THREE.Vector3(rand(-0.25, 0.25), rand(0.05, 0.35), rand(-0.25, 0.25)), t: 0, life: rand(...D.life), s: rand(...D.size), rot: 0, c: [1, 0.9, 0.72], a: 0, seed: Math.random() * 6.28 });
    }
  }
  update(dt, camera, renderer = null) {
    const cam = camera.position, A = AMBIENT;
    if (renderer) { const pr = renderer.getPixelRatio(), px = 900 * pr * (renderer.domElement.height / pr) / 720; this.painted.mat.uniforms.uPx.value = px; this.light.mat.uniforms.uPx.value = px; }
    // Leaves: new ones up in the canopy round the camera while it's in the forest.
    const L = A.leaves;
    if (this.inForest(cam)) {
      this.leafAcc += dt * L.rate * this.k;
      while (this.leafAcc > 1) {
        this.leafAcc--;
        camera.getWorldDirection(_fw); // (most of them ahead, where they're seen)
        const a = Math.random() < L.ahead ? Math.atan2(_fw.z, _fw.x) + rand(-0.9, 0.9) : Math.random() * Math.PI * 2, d = rand(2, L.r);
        this.painted.add({ kind: 'leaf', p: new THREE.Vector3(cam.x + Math.cos(a) * d, cam.y + rand(...L.up), cam.z + Math.sin(a) * d), t: 0,
          fall: rand(...L.fall), s: rand(...L.size), rot: rand(0, 6.28), spin: rand(-2.5, 2.5), flip: rand(2, 5), seed: Math.random() * 6.28, c: LEAF_LIN[(Math.random() * LEAF_LIN.length) | 0], a: 1, ground: null });
      }
    }
    // Embers and ash over recent blasts.
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const b = this.blasts[i]; b.t += dt;
      const E = A.embers, S = A.ash;
      if (b.t < E.for) { b.ea += dt * E.per * this.k * (1 - b.t / E.for) * 1.6; while (b.ea > 1) { b.ea--;
        this.light.add({ kind: 'ember', p: b.p.clone().add(new THREE.Vector3(rand(-0.8, 0.8), rand(0, 0.4), rand(-0.8, 0.8))), v: new THREE.Vector3(rand(-0.2, 0.2), rand(...E.rise), rand(-0.2, 0.2)),
          t: 0, life: rand(...E.life), s: rand(...E.size), rot: 0, c: [3, 1.3, 0.35], a: 1, seed: Math.random() * 6.28 }); } }
      if (b.t < S.for) { b.aa += dt * S.per * this.k * (1 - b.t / S.for) * 1.3; while (b.aa > 1) { b.aa--;
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * S.r, gr = rand(0.12, 0.3);
        this.painted.add({ kind: 'ash', p: b.p.clone().add(new THREE.Vector3(Math.cos(a) * d, rand(1.5, 4), Math.sin(a) * d)), t: 0, life: rand(...S.life),
          fall: rand(0.15, 0.35), s: rand(...S.size), rot: rand(0, 6.28), spin: rand(-3, 3), flip: rand(3, 7), seed: Math.random() * 6.28, c: [gr, gr, gr * 1.05], a: 0.9, ground: null }); } }
      if (b.t > Math.max(E.for, S.for)) this.blasts.splice(i, 1);
    }
    // Move them all.
    const P = this.painted.list;
    for (let i = P.length - 1; i >= 0; i--) {
      const o = P[i]; o.t += dt;
      if (o.ground === null) {
        const sw = (o.kind === 'leaf' ? L.sway : 0.4) * Math.sin(o.t * 1.3 + o.seed);
        o.p.x += (sw * Math.cos(o.seed) + 0.15) * dt; o.p.z += (sw * Math.sin(o.seed) + 0.08) * dt;
        o.p.y -= o.fall * (0.7 + 0.3 * Math.sin(o.t * o.flip * 0.5 + o.seed)) * dt;
        o.rot += o.spin * dt; o.sq = Math.cos(o.t * o.flip + o.seed);
        if (((i + (o.seed * 10 | 0)) & 7) === 0 || o.fy === undefined) o.fy = this.floorAt(o.p.x, o.p.z, o.p.y + 0.5);
        if (Number.isFinite(o.fy) && o.p.y <= o.fy + 0.01) { o.p.y = o.fy + 0.01; o.ground = o.t; o.sq = -0.35; }
        if (o.kind === 'ash') o.a = 0.9 * Math.min(1, o.t / 0.5) * (1 - THREE.MathUtils.smoothstep(o.t, o.life * 0.7, o.life));
        if (o.t > 40 || (o.kind === 'ash' && o.t > o.life) || (o.kind === 'leaf' && o.p.distanceToSquared(cam) > (L.r * 1.6) ** 2)) { P.splice(i, 1); continue; }
      } else {
        const lying = o.t - o.ground;
        o.a = 1 - THREE.MathUtils.smoothstep(lying, L.rest * 0.6, L.rest);
        if (lying > L.rest || o.kind === 'ash') { P.splice(i, 1); continue; }
      }
    }
    const Q = this.light.list;
    for (let i = Q.length - 1; i >= 0; i--) {
      const o = Q[i]; o.t += dt;
      if (o.t > o.life) { Q.splice(i, 1); continue; }
      const k = o.t / o.life;
      if (o.kind === 'ember') {
        o.v.x += Math.sin(o.t * 3 + o.seed) * 0.6 * dt; o.v.z += Math.cos(o.t * 2.6 + o.seed) * 0.6 * dt; o.v.y *= Math.exp(-0.4 * dt);
        o.p.addScaledVector(o.v, dt);
        const hot = 1 - k; o.c[0] = 3 * hot + 0.4; o.c[1] = 1.3 * hot * hot + 0.1; o.c[2] = 0.35 * hot * hot * hot;
        o.a = Math.min(1, o.t / 0.15) * (1 - k) * (0.7 + 0.3 * Math.sin(o.t * 18 + o.seed));
      } else { // dust: thrown up, then hanging and settling
        o.v.multiplyScalar(Math.exp(-1.6 * dt)); o.v.y -= 0.02 * dt;
        o.p.addScaledVector(o.v, dt); o.p.x += Math.sin(o.t * 0.7 + o.seed) * 0.03 * dt; o.p.z += Math.cos(o.t * 0.6 + o.seed) * 0.03 * dt;
        o.a = 0.5 * Math.min(1, o.t / 0.4) * (1 - THREE.MathUtils.smoothstep(k, 0.55, 1)) * (0.6 + 0.4 * Math.sin(o.t * 1.7 + o.seed * 3));
      }
    }
    this.painted.write(); this.light.write();
  }
}
