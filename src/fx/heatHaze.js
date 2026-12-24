// Heat haze (High): the air shimmering over something hot, done on the picture: a column rising over each
// source (HEAT.max at once), the picture behind it wobbling, faster and finer near the bottom, fading out up
// the column and at its sides. Sources: where a blast was (blast(at): for HEAT.blast.life s, dying down), and
// the gun's barrel after a long burst (barrel(at, k) each frame it's hot). Nothing hot: the pass draws nothing.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const HEAT = { max: 4, amp: 0.006, blast: { life: 7, r: 1.6, h: 5, k: 1 }, barrel: { r: 0.07, h: 0.5, k: 0.8 } };

const SHADER = {
  uniforms: { tDiffuse: { value: null }, uT: { value: 0 }, uN: { value: 0 }, uAmp: { value: HEAT.amp },
    uB: { value: Array.from({ length: HEAT.max }, () => new THREE.Vector4()) }, uA: { value: Array.from({ length: HEAT.max }, () => new THREE.Vector4()) }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    #define MAXH ${HEAT.max}
    uniform sampler2D tDiffuse; uniform float uT, uAmp, aspect; uniform int uN;
    uniform vec4 uB[MAXH]; // (base x, y on screen; up x, y: the column's top minus its base)
    uniform vec4 uA[MAXH]; // (half-width on screen, strength, -, -)
    varying vec2 vUv;
    void main() {
      vec2 off = vec2(0.0);
      for (int i = 0; i < MAXH; i++) {
        if (i >= uN) break;
        vec2 b = uB[i].xy, up = uB[i].zw, d = vUv - b; d.x *= aspect; vec2 u = up; u.x *= aspect;
        float L = max(1e-4, dot(u, u)), along = dot(d, u) / L;
        float across = length(d - u * along) / max(1e-4, uA[i].x);
        float m = smoothstep(-0.05, 0.12, along) * (1.0 - smoothstep(0.55, 1.0, along)) * (1.0 - smoothstep(0.35, 1.0, across)) * uA[i].y;
        if (m <= 0.0) continue;
        float f = mix(90.0, 40.0, clamp(along, 0.0, 1.0)); // (finer low down)
        vec2 p = vUv * f;
        off += m * vec2(sin(p.y - uT * 7.0 + sin(p.x * 0.7 + uT * 2.3) * 1.6), sin(p.x * 1.1 - uT * 5.0 + sin(p.y * 0.6 - uT * 3.1) * 1.4)) * (1.0 - 0.5 * clamp(along, 0.0, 1.0));
      }
      gl_FragColor = texture2D(tDiffuse, vUv + off * uAmp);
    }`,
};

export class HeatHazePass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera; this.sources = []; this.t = 0; this._bar = null;
    this.mat = new THREE.ShaderMaterial({ ...SHADER, uniforms: THREE.UniformsUtils.clone(SHADER.uniforms) });
    this.quad = new FullScreenQuad(this.mat);
  }
  blast(at) {
    const B = HEAT.blast;
    this.sources.push({ p: at.clone(), r: B.r, h: B.h, k: B.k, t: B.life, life: B.life });
    if (this.sources.length > HEAT.max - 1) this.sources.shift();
  }
  // The barrel, hot (k 0..1): this frame only.
  barrel(at, k) { this._bar = k > 0.01 ? { p: at, r: HEAT.barrel.r, h: HEAT.barrel.h, k: HEAT.barrel.k * k, t: 1, life: 1 } : null; }
  tick(dt) {
    this.t += dt;
    for (let i = this.sources.length - 1; i >= 0; i--) if ((this.sources[i].t -= dt) <= 0) this.sources.splice(i, 1);
  }
  setSize(w, h) { this.mat.uniforms.aspect.value = w / Math.max(1, h); }
  render(renderer, writeBuffer, readBuffer) {
    const cam = this.camera, u = this.mat.uniforms, list = this._bar ? [...this.sources, this._bar] : this.sources;
    let n = 0;
    for (const s of list) {
      if (n >= HEAT.max) break;
      const fade = s.life > 1 ? Math.min(1, s.t / (s.life * 0.6)) : 1;
      const b = _a.copy(s.p).project(cam);
      if (b.z > 1 || Math.abs(b.x) > 1.6 || Math.abs(b.y) > 1.6) continue; // (behind, or well off the screen)
      const top = _b.copy(s.p).setY(s.p.y + s.h).project(cam);
      _c.setFromMatrixColumn(cam.matrixWorld, 0); const side = _d.copy(s.p).addScaledVector(_c, s.r).project(cam);
      const w = Math.abs(side.x - b.x) * 0.5 * u.aspect.value;
      u.uB.value[n].set(b.x * 0.5 + 0.5, b.y * 0.5 + 0.5, (top.x - b.x) * 0.5, (top.y - b.y) * 0.5);
      u.uA.value[n].set(Math.max(w, 0.004), s.k * fade, 0, 0);
      n++;
    }
    u.uN.value = n; u.uT.value = this.t;
    this.needsSwap = n > 0;
    if (!n) return;
    u.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() { this.mat.dispose(); this.quad.dispose(); }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
