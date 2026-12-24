// God rays (High): shafts of sunlight streaming out past the edges of whatever stands in front of the sun (tree
// trunks, window frames, a roof's edge, a soldier), done in the picture itself:
//  1. what of the picture is open sky and bright (from the scene's depth, fx/ao.js, far = sky; without it, only
//     what's very bright), at a quarter of the size;
//  2. that smeared out towards the sun's place on the screen (GOD_RAYS.samples steps, each a little fainter);
//  3. added onto the picture, warm, strongest looking towards the sun and gone as it leaves the screen.
// Off when the sun's behind you (nothing drawn: the pass passes the picture straight on).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { SUN } from './sunLit.js';

export const GOD_RAYS = { res: 0.25, samples: 36, density: 0.9, decay: 0.96, weight: 0.5, strength: 0.7, sky: 30, bright: [0.8, 1.5], color: [1, 0.84, 0.6], off: 1.2 };

const MASK = {
  uniforms: { tScene: { value: null }, tDepth: { value: null }, useDepth: { value: 0 }, near: { value: 0.1 }, far: { value: 1500 }, sky: { value: GOD_RAYS.sky }, bright: { value: new THREE.Vector2(...GOD_RAYS.bright) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene, tDepth; uniform float useDepth, near, far, sky; uniform vec2 bright; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tScene, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      float m = smoothstep(bright.x, bright.y, l);
      if (useDepth > 0.5) {
        float d = texture2D(tDepth, vUv).x;
        float z = near * far / (far - d * (far - near));
        m = d >= 0.99999 ? max(m, 0.6) : m * smoothstep(sky * 0.6, sky, z);
      } else m *= m;
      gl_FragColor = vec4(c * m, 1.0);
    }`,
};
const RAYS = {
  uniforms: { tMask: { value: null }, sun: { value: new THREE.Vector2() }, density: { value: GOD_RAYS.density }, decay: { value: GOD_RAYS.decay }, weight: { value: GOD_RAYS.weight } },
  vertexShader: MASK.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tMask; uniform vec2 sun; uniform float density, decay, weight; varying vec2 vUv;
    void main() {
      vec2 step = (vUv - sun) * density / float(SAMPLES);
      vec2 p = vUv; float w = 1.0; vec3 sum = vec3(0.0);
      for (int i = 0; i < SAMPLES; i++) { p -= step; sum += texture2D(tMask, clamp(p, 0.0, 1.0)).rgb * w; w *= decay; }
      gl_FragColor = vec4(sum * weight / float(SAMPLES) * 4.0, 1.0);
    }`,
};
const ADD = {
  uniforms: { tScene: { value: null }, tRays: { value: null }, k: { value: 0 }, show: { value: 0 }, color: { value: new THREE.Vector3(...GOD_RAYS.color) } },
  vertexShader: MASK.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene, tRays; uniform float k, show; uniform vec3 color; varying vec2 vUv;
    void main() { vec4 c = texture2D(tScene, vUv); vec3 r = texture2D(tRays, vUv).rgb * color * k; gl_FragColor = show > 0.5 ? vec4(r * 3.0, 1.0) : vec4(c.rgb + r, c.a); }`,
};

export class GodRaysPass extends Pass {
  // aoPass: the scene's own (fx/ao.js), for its depth.
  constructor(camera, aoPass = null) {
    super();
    this.camera = camera; this.aoPass = aoPass;
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.maskRT = rt(); this.raysRT = rt();
    this.mask = new THREE.ShaderMaterial({ ...MASK, uniforms: THREE.UniformsUtils.clone(MASK.uniforms) });
    this.rays = new THREE.ShaderMaterial({ ...RAYS, uniforms: THREE.UniformsUtils.clone(RAYS.uniforms), defines: { SAMPLES: GOD_RAYS.samples } });
    this.add = new THREE.ShaderMaterial({ ...ADD, uniforms: THREE.UniformsUtils.clone(ADD.uniforms) });
    this.rays.uniforms.tMask.value = this.maskRT.texture;
    this.add.uniforms.tRays.value = this.raysRT.texture;
    this.quad = new FullScreenQuad(null);
    this.debug = false; // (true: the rays alone)
  }
  setSize(w, h) { const s = GOD_RAYS.res; for (const r of [this.maskRT, this.raysRT]) r.setSize(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))); }
  // How much, and where the sun is on the screen (null: behind, or too far off).
  _sun() {
    const cam = this.camera, f = cam.getWorldDirection(_f), d = _d.set(SUN.dir.x, SUN.dir.y, SUN.dir.z);
    const facing = f.dot(d);
    if (facing < 0.1 || d.y < 0.02) return 0;
    const p = _p.copy(cam.position).addScaledVector(d, 1000).project(cam);
    const off = Math.max(Math.abs(p.x), Math.abs(p.y)); // (1: the screen's edge)
    this.rays.uniforms.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
    return GOD_RAYS.strength * THREE.MathUtils.smoothstep(facing, 0.1, 0.6) * (1 - THREE.MathUtils.smoothstep(off, 1 + GOD_RAYS.off, 2 + GOD_RAYS.off));
  }
  render(renderer, writeBuffer, readBuffer) {
    const k = this._sun();
    this.needsSwap = k > 0.003;
    if (!this.needsSwap) return; // (the picture stays where it is for the next pass)
    const ao = this.aoPass, useDepth = !!(ao && ao.aoOn && ao.quality !== 'off' && ao.sceneRT), m = this.mask.uniforms;
    m.tScene.value = readBuffer.texture; m.useDepth.value = useDepth ? 1 : 0;
    if (useDepth) { m.tDepth.value = ao.sceneRT.depthTexture; m.near.value = this.camera.near; m.far.value = this.camera.far; }
    this._draw(renderer, this.mask, this.maskRT);
    this._draw(renderer, this.rays, this.raysRT);
    this.add.uniforms.tScene.value = readBuffer.texture; this.add.uniforms.k.value = k; this.add.uniforms.show.value = this.debug ? 1 : 0;
    this._draw(renderer, this.add, this.renderToScreen ? null : writeBuffer);
  }
  _draw(renderer, mat, target) { this.quad.material = mat; renderer.setRenderTarget(target); this.quad.render(renderer); }
  dispose() { this.maskRT.dispose(); this.raysRT.dispose(); this.mask.dispose(); this.rays.dispose(); this.add.dispose(); this.quad.dispose(); }
}
const _f = new THREE.Vector3(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
