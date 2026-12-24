// Speed blur (High graphics: one pass in the composer, main.js): sprinting, the picture's edges smeared out from
// the middle, a little, the middle left sharp; off (the pass skipped) below SPEED_BLUR.off.
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

export const SPEED_BLUR = { max: 0.018, from: 0.28, off: 0.02 };

export function createSpeedBlur() {
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, strength: { value: 0 }, from: { value: SPEED_BLUR.from }, center: { value: new THREE.Vector2(0.5, 0.52) } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float strength, from;
      uniform vec2 center;
      varying vec2 vUv;
      void main() {
        vec2 d = vUv - center;
        float edge = smoothstep(from, 0.75, length(d * vec2(1.0, 0.8)));
        vec2 step = d * strength * edge;
        vec4 c = texture2D(tDiffuse, vUv);
        c += texture2D(tDiffuse, vUv - step);
        c += texture2D(tDiffuse, vUv - step * 2.0);
        c += texture2D(tDiffuse, vUv - step * 3.0);
        c += texture2D(tDiffuse, vUv - step * 4.0);
        gl_FragColor = c / 5.0;
      }`,
  });
  pass.enabled = false;
  return {
    pass,
    set(k) { // (0..1: how fast)
      pass.uniforms.strength.value = SPEED_BLUR.max * k;
      pass.enabled = k > SPEED_BLUR.off;
    },
  };
}
