// Ambient occlusion (High graphics): the scene drawn once, its own depth reused for the occlusion (no second
// drawing of the whole scene for a depth and normal buffer, as three's GTAOPass does), the occlusion worked out at
// half the picture's size and laid back over it smoothly, keeping edges.
//
// One pass in the composer, in place of the RenderPass:
//  1. the scene, without what's drawn late (below: off the camera's layer for it, so it still casts its shadows),
//     into its own multisampled target, its depth kept in a texture;
//  2. GTAO from that depth (normals rebuilt from it), at AO.res of the size, then smoothed (Poisson denoise);
//  3. shaped at that size: less on bright pixels (sunlit: occlusion only takes away the sky's and bounced light,
//     not the sun's: AO.lit), faded out with distance (AO.fade: no halos and noise on far buildings, nothing
//     towards the horizon), the strength (AO.strength);
//  4. into the composer's buffer: the picture with the occlusion over it, scaled back up keeping edges, and the
//     scene's depth with it;
//  5. in the same drawing, the late things over it on that depth: see-through things (smoke, particles, glass, the
//     grenade arc), points, lines, sprites and whatever's marked userData.noAO (leaves, hair, outlines, overlays).
//     They neither take nor cast occlusion.
// (Drawn in one go because three throws away a multisampled target's picture once it's been read back.)
// quality: 'off' | 'low' | 'high' (Settings › Ambient occlusion: AO.quality); debug: the occlusion alone, white
// where there's none (window.__game.aoDebug(true)).
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GTAOShader, generateMagicSquareNoise } from 'three/examples/jsm/shaders/GTAOShader.js';
import { PoissonDenoiseShader, generatePdSamplePointInitializer } from 'three/examples/jsm/shaders/PoissonDenoiseShader.js';

// res: the occlusion's size (of the picture's); radius (m), distanceExponent, thickness, scale: GTAO's own
// (radius: big enough for a room's corners and the foot of a wall, not only small creases); quality: the
// directions-and-steps samples and the smoothing's, by Settings › Ambient occlusion; strength: how dark it goes
// at most (0..1); lit: [luma, luma2, keep]: from luma it eases off, by luma2 down to `keep` of the strength;
// fade: [from, to] m: gone by `to`; edge: the upscale's depth tolerance (of the view depth).
export const AO = {
  res: 0.5, radius: 0.8, distanceExponent: 2, thickness: 1.4, scale: 2.2,
  quality: { low: { samples: 8, denoise: 8 }, high: { samples: 16, denoise: 16 } },
  strength: 0.85, lit: [0.85, 1.8, 0.4], fade: [28, 55], edge: 0.06,
};
const LATE_LAYER = 5; // (drawn late: step 5)
const _cc = new THREE.Color();

const SHAPE = {
  uniforms: { tAO: { value: null }, tScene: { value: null }, tDepth: { value: null }, near: { value: 0.1 }, far: { value: 1000 },
    strength: { value: AO.strength }, lit: { value: new THREE.Vector3(...AO.lit) }, fade: { value: new THREE.Vector2(...AO.fade) } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tAO, tScene, tDepth; uniform float near, far, strength; uniform vec3 lit; uniform vec2 fade;
    void main() {
      float d = texture2D(tDepth, vUv).x;
      if (d >= 1.0) { gl_FragColor = vec4(1.0); return; }
      float z = -perspectiveDepthToViewZ(d, near, far);
      vec3 c = texture2D(tScene, vUv).rgb;
      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      float k = strength * mix(1.0, lit.z, smoothstep(lit.x, lit.y, luma)) * (1.0 - smoothstep(fade.x, fade.y, z));
      gl_FragColor = vec4(vec3(mix(1.0, texture2D(tAO, vUv).r, k)), 1.0);
    }`,
};

// The picture, the occlusion laid over it (scaled back up keeping edges: each of the four nearest half-size values
// by its bilinear share and how near its depth is to the pixel's) and the scene's depth with it (gl_FragDepth),
// drawn first in the late drawing (so the late things go over it on the right depth). debug: the occlusion alone.
const COMPOSITE = {
  uniforms: { tScene: { value: null }, tAO: { value: null }, tDepth: { value: null }, aoSize: { value: new THREE.Vector2(1, 1) }, near: { value: 0.1 }, far: { value: 1000 },
    edge: { value: AO.edge }, debug: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
  fragmentShader: /* glsl */`
    #include <packing>
    varying vec2 vUv;
    uniform sampler2D tScene, tAO, tDepth; uniform vec2 aoSize; uniform float near, far, edge, debug;
    float viewZ(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, near, far); }
    void main() {
      float d = texture2D(tDepth, vUv).x, z = viewZ(vUv);
      vec2 p = vUv * aoSize - 0.5, f = fract(p), b = (floor(p) + 0.5) / aoSize, t = 1.0 / aoSize;
      float sum = 0.0, wsum = 0.0;
      for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) {
        vec2 uv = b + vec2(float(i), float(j)) * t;
        float bw = (i == 0 ? 1.0 - f.x : f.x) * (j == 0 ? 1.0 - f.y : f.y);
        float w = bw / (abs(viewZ(uv) - z) / (edge * z + 1e-3) + 0.05);
        sum += texture2D(tAO, uv).r * w; wsum += w;
      }
      float ao = d >= 1.0 ? 1.0 : (wsum > 0.0 ? sum / wsum : 1.0);
      vec4 c = texture2D(tScene, vUv);
      gl_FragColor = debug > 0.5 ? vec4(vec3(ao), 1.0) : vec4(c.rgb * ao, c.a);
      gl_FragDepth = d;
    }`,
};

export class SceneAOPass extends Pass {
  constructor(scene, camera, width, height) {
    super();
    this.scene = scene; this.camera = camera; this.needsSwap = false;
    this.aoOn = true; this.quality = 'high'; this.debug = false;
    this._late = []; this._had = [];
    const rt = () => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.aoRT = rt(); this.pdRT = rt(); this.shapeRT = rt();
    this.gtao = new THREE.ShaderMaterial({
      defines: { ...GTAOShader.defines, NORMAL_VECTOR_TYPE: 0, DEPTH_SWIZZLING: 'x', PERSPECTIVE_CAMERA: 1 },
      uniforms: THREE.UniformsUtils.clone(GTAOShader.uniforms), vertexShader: GTAOShader.vertexShader, fragmentShader: GTAOShader.fragmentShader,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.gtao.uniforms.tNoise.value = generateMagicSquareNoise();
    this.gtao.uniforms.radius.value = AO.radius; this.gtao.uniforms.distanceExponent.value = AO.distanceExponent;
    this.gtao.uniforms.thickness.value = AO.thickness; this.gtao.uniforms.scale.value = AO.scale;
    this.pd = new THREE.ShaderMaterial({
      defines: { ...PoissonDenoiseShader.defines, NORMAL_VECTOR_TYPE: 0, DEPTH_VALUE_SOURCE: 0 },
      uniforms: THREE.UniformsUtils.clone(PoissonDenoiseShader.uniforms), vertexShader: PoissonDenoiseShader.vertexShader, fragmentShader: PoissonDenoiseShader.fragmentShader,
      blending: THREE.NoBlending, depthTest: false, depthWrite: false,
    });
    this.pd.uniforms.lumaPhi.value = 10; this.pd.uniforms.depthPhi.value = 2; this.pd.uniforms.normalPhi.value = 3; this.pd.uniforms.radius.value = 8;
    this.pd.uniforms.tDiffuse.value = this.aoRT.texture; this.pd.uniforms.tNoise.value = noiseTexture();
    this.shape = new THREE.ShaderMaterial({ ...SHAPE, uniforms: THREE.UniformsUtils.clone(SHAPE.uniforms), blending: THREE.NoBlending, depthTest: false, depthWrite: false });
    this.shape.uniforms.tAO.value = this.pdRT.texture;
    this.comp = new THREE.ShaderMaterial({
      ...COMPOSITE, uniforms: THREE.UniformsUtils.clone(COMPOSITE.uniforms), blending: THREE.NoBlending,
      depthTest: true, depthFunc: THREE.AlwaysDepth, depthWrite: true, toneMapped: false, fog: false,
    });
    this.comp.uniforms.tAO.value = this.shapeRT.texture;
    this.compQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.comp);
    Object.assign(this.compQuad, { frustumCulled: false, renderOrder: -1e9, visible: false, name: 'ao composite' });
    this.compQuad.layers.set(LATE_LAYER);
    scene.add(this.compQuad);
    // (the scene drawn here first, multisampled, its depth kept for the occlusion)
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.FloatType) }); // (32-bit depth: the normals rebuilt from it without banding)
    this.quad = new FullScreenQuad(null);
    this.setQuality('high');
    this.setSize(width, height);
  }

  setQuality(q) {
    this.quality = q;
    const Q = AO.quality[q === 'low' ? 'low' : 'high'];
    if (this.gtao.defines.SAMPLES !== Q.samples) { this.gtao.defines.SAMPLES = Q.samples; this.gtao.needsUpdate = true; }
    if (this.pd.defines.SAMPLES !== Q.denoise) {
      this.pd.defines.SAMPLES = Q.denoise; this.pd.defines.SAMPLE_VECTORS = generatePdSamplePointInitializer(Q.denoise, 2, 2); this.pd.needsUpdate = true;
    }
  }

  setSize(width, height) {
    const w = Math.max(1, Math.round(width * AO.res)), h = Math.max(1, Math.round(height * AO.res));
    for (const r of [this.aoRT, this.pdRT, this.shapeRT]) r.setSize(w, h);
    this.gtao.uniforms.resolution.value.set(w, h); this.pd.uniforms.resolution.value.set(w, h);
    this.comp.uniforms.aoSize.value.set(w, h);
    this.sceneRT.setSize(Math.max(1, width), Math.max(1, height));
  }

  // What's drawn late (step 5), sorted out once a frame. Lights go on the late layer too (else the late things
  // would be drawn unlit), and their shadow cameras see it (the late things still cast their shadows in step 1).
  _sort() {
    const late = this._late; late.length = 0;
    this.scene.traverseVisible((o) => {
      if (o.isLight) { o.layers.enable(LATE_LAYER); o.shadow?.camera.layers.enable(LATE_LAYER); return; }
      if (o === this.compQuad || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return;
      if (!o.layers.isEnabled(0)) return; // (culled this frame, world/occlusion.js: not drawn, late or not)
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      // (a body whose material can fade (transparent, but at full opacity) keeps its occlusion)
      if (o.userData.noAO || o.isPoints || o.isLine || o.isSprite || mats.some((m) => m && m.transparent && (m.opacity < 0.99 || !o.isSkinnedMesh))) late.push(o);
    });
  }

  render(renderer, writeBuffer, readBuffer) {
    const scene = this.scene, camera = this.camera, target = this.renderToScreen ? null : readBuffer;
    if (!(this.aoOn && this.quality !== 'off')) { renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera); return; }
    // 1. the scene without the late things (off the camera's layer for it, still on the shadows')
    this._sort();
    const late = this._late, had = this._had; had.length = 0;
    for (const o of late) { had.push(o.layers.mask); o.layers.enable(LATE_LAYER); o.layers.disable(0); }
    renderer.setRenderTarget(this.sceneRT); renderer.clear(); renderer.render(scene, camera);
    // (they stay on the late layer only till step 5 has drawn them: the camera sees nothing else then)
    // 2. the occlusion from its depth, smoothed; 3. shaped
    const depth = this.sceneRT.depthTexture, cam = camera, u = this.gtao.uniforms;
    u.tDepth.value = depth; u.cameraNear.value = cam.near; u.cameraFar.value = cam.far;
    u.cameraProjectionMatrix.value.copy(cam.projectionMatrix); u.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse); u.cameraWorldMatrix.value.copy(cam.matrixWorld);
    this._quad(renderer, this.gtao, this.aoRT);
    this.pd.uniforms.tDepth.value = depth; this.pd.uniforms.cameraProjectionMatrixInverse.value.copy(cam.projectionMatrixInverse);
    this._quad(renderer, this.pd, this.pdRT);
    const s = this.shape.uniforms;
    s.tScene.value = this.sceneRT.texture; s.tDepth.value = depth; s.near.value = cam.near; s.far.value = cam.far;
    this._quad(renderer, this.shape, this.shapeRT);
    // 4 and 5. the picture with the occlusion over it, then the late things, in one drawing (no clearing of
    // the shadows, no sky: the picture has it)
    const c = this.comp.uniforms;
    c.tScene.value = this.sceneRT.texture; c.tDepth.value = depth; c.near.value = cam.near; c.far.value = cam.far; c.debug.value = this.debug ? 1 : 0; c.tAO.value = this.debug === 'raw' ? this.aoRT.texture : this.shapeRT.texture;
    const sm = renderer.shadowMap, au = sm.autoUpdate, bg = scene.background, mask = camera.layers.mask;
    sm.autoUpdate = false; sm.needsUpdate = false; scene.background = null;
    camera.layers.set(LATE_LAYER); this.compQuad.visible = true;
    renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera);
    this.compQuad.visible = false; camera.layers.mask = mask; scene.background = bg; sm.autoUpdate = au;
    for (let i = 0; i < late.length; i++) late[i].layers.mask = had[i];
  }

  _quad(renderer, mat, rt) {
    renderer.setRenderTarget(rt);
    { // (white: no occlusion; the clear colour put back for the scene's own)
      renderer.getClearColor(_cc); const ca = renderer.getClearAlpha();
      renderer.setClearColor(0xffffff, 1); renderer.clear(true, false, false); renderer.setClearColor(_cc, ca);
    }
    this.quad.material = mat; this.quad.render(renderer);
  }

  dispose() { for (const r of [this.aoRT, this.pdRT, this.shapeRT]) r.dispose(); this.gtao.dispose(); this.pd.dispose(); this.shape.dispose(); this.comp.dispose(); this.sceneRT.dispose(); this.quad.dispose(); }
}

// (the denoise's own random rotations: as three's GTAOPass makes them)
function noiseTexture(size = 64) {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < data.length; i += 4) {
    const a = Math.random() * Math.PI * 2;
    data[i] = (Math.cos(a) * 0.5 + 0.5) * 255; data[i + 1] = (Math.sin(a) * 0.5 + 0.5) * 255; data[i + 2] = Math.random() * 255; data[i + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}
