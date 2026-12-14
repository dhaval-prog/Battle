// The laser's scorch lines: where its beam lands on something (the floor, a wall, the furniture), a burnt line
// follows it as it sweeps, glowing hot at the newest end (green-white where the beam is, cooling to orange) and
// charred black behind, the whole line fading away after SCORCH.life seconds.
import * as THREE from 'three';

export const SCORCH = {
  width: 0.22, // m, half the line's width
  life: 5, // s a piece of line lasts
  hot: 0.6, // s it glows for
  join: 3, // m: a new point this close to a line's last (and soon after it) carries the line on
  gap: 0.2, // s: longer since a line's last point starts a new line
  step: 0.06, // m: points closer than this to the last are skipped
  points: 96, // per line
  lines: 14, // at once (the oldest goes first)
};

const VERT = `
attribute float aBorn; attribute float aSide;
varying float vAge; varying float vX;
uniform float uTime;
void main() { vAge = uTime - aBorn; vX = aSide; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const FRAG = `
uniform float uLife, uHot;
varying float vAge; varying float vX;
void main() {
  float x = abs(vX);
  float n = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
  float charA = smoothstep(1.0, 0.25, x) * (0.75 + 0.25 * n);
  float hot = smoothstep(0.45, 0.0, x) * smoothstep(uHot, 0.0, vAge);
  vec3 c = mix(vec3(0.08, 0.05, 0.04), vec3(1.0, 0.45, 0.08), hot);
  c = mix(c, vec3(0.75, 1.0, 0.6), smoothstep(0.2, 0.0, x) * smoothstep(uHot * 0.4, 0.0, vAge));
  float fade = 1.0 - smoothstep(uLife * 0.6, uLife, vAge);
  float a = max(charA * 0.85, hot) * fade;
  if (a < 0.01) discard;
  gl_FragColor = vec4(c, a);
}`;
const GLOW = `
uniform float uHot;
varying float vAge; varying float vX;
void main() { float x = abs(vX); float a = (1.0 - x) * (1.0 - x) * smoothstep(uHot, 0.0, vAge);
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.15) * a * 0.9 + vec3(0.3, 1.0, 0.35) * a * smoothstep(uHot * 0.3, 0.0, vAge) * 0.8, 1.0); }`;

const _s = new THREE.Vector3(), _t = new THREE.Vector3();

export class Scorch {
  constructor(scene) {
    this.scene = scene;
    this.time = 0;
    this.uniforms = { uTime: { value: 0 }, uLife: { value: SCORCH.life }, uHot: { value: SCORCH.hot } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.glow = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: GLOW, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    this.lines = [];
  }

  _line() {
    let L = this.lines.length >= SCORCH.lines ? this.lines.shift() : null;
    if (!L) {
      const N = SCORCH.points, geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aBorn', new THREE.BufferAttribute(new Float32Array(N * 2), 1).setUsage(THREE.DynamicDrawUsage));
      const side = new Float32Array(N * 2); for (let i = 0; i < N; i++) { side[i * 2] = 1; side[i * 2 + 1] = -1; }
      geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
      const idx = []; for (let i = 0; i < N - 1; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      geo.setIndex(idx);
      geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // (moves about: never culled)
      const mesh = new THREE.Mesh(geo, this.mat), glow = new THREE.Mesh(geo, this.glow);
      mesh.renderOrder = 2; glow.renderOrder = 3;
      this.scene.add(mesh, glow);
      L = { geo, mesh, glow };
    }
    L.pts = []; L.nrm = []; L.born = []; L.last = -1e9;
    L.geo.setDrawRange(0, 0);
    this.lines.push(L);
    return L;
  }

  // The beam landed at p, on a face with normal n (towards the beam).
  mark(p, n) {
    let L = this.lines[this.lines.length - 1];
    const lastP = L?.pts[L.pts.length - 1];
    if (!L || this.time - L.last > SCORCH.gap || !lastP || lastP.distanceTo(p) > SCORCH.join || L.pts.length >= SCORCH.points) {
      L = this._line();
      // (a line carried on from the old one's end, so a long sweep has no gap)
      if (lastP && this.time - this.lines[this.lines.length - 2]?.last < SCORCH.gap && lastP.distanceTo(p) < SCORCH.join) { L.pts.push(lastP.clone()); L.nrm.push(n.clone()); L.born.push(this.time); }
    } else if (lastP.distanceTo(p) < SCORCH.step) { L.last = this.time; return; }
    L.pts.push(p.clone().addScaledVector(n, 0.01)); L.nrm.push(n.clone()); L.born.push(this.time); L.last = this.time;
    this._build(L);
  }

  _build(L) {
    const P = L.geo.attributes.position, B = L.geo.attributes.aBorn, n = L.pts.length, w = SCORCH.width;
    for (let i = 0; i < n; i++) {
      const a = L.pts[Math.max(0, i - 1)], b = L.pts[Math.min(n - 1, i + 1)];
      _t.subVectors(b, a); if (_t.lengthSq() < 1e-8) _t.set(1, 0, 0);
      _s.crossVectors(L.nrm[i], _t).normalize().multiplyScalar(w * (i === 0 || i === n - 1 ? 0.6 : 1));
      const p = L.pts[i];
      P.setXYZ(i * 2, p.x + _s.x, p.y + _s.y, p.z + _s.z);
      P.setXYZ(i * 2 + 1, p.x - _s.x, p.y - _s.y, p.z - _s.z);
      B.setX(i * 2, L.born[i]); B.setX(i * 2 + 1, L.born[i]);
    }
    P.needsUpdate = true; B.needsUpdate = true;
    L.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
  }

  // On a laser scorch line on the floor (p: the feet), one not yet fading?
  near(p, r = SCORCH.width + 0.1) {
    for (const L of this.lines) for (let i = 0; i < L.pts.length; i++) {
      const q = L.pts[i];
      if (L.nrm[i].y > 0.6 && this.time - L.born[i] < SCORCH.life * 0.7 && Math.abs(q.y - p.y) < 0.4 && Math.hypot(q.x - p.x, q.z - p.z) < r) return true;
    }
    return false;
  }

  update(dt) {
    this.time += dt;
    this.uniforms.uTime.value = this.time;
    // (lines all gone: emptied, kept for the next)
    for (const L of this.lines) if (L.pts.length && this.time - L.last > SCORCH.life) { L.pts.length = 0; L.geo.setDrawRange(0, 0); }
  }

  clear() { for (const L of this.lines) { L.pts.length = 0; L.geo.setDrawRange(0, 0); } }
}
