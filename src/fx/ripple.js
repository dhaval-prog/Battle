// Shockwave: a quick ring of air distortion spreading out from an explosion
// on screen (High graphics only; it's a post-processing pass).
import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const WORLD_RADIUS = 10; // metres the ring travels
const DURATION = 0.45;

export function createRipple() {
  const pass = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      center: { value: new THREE.Vector2(0.5, 0.5) },
      radius: { value: 0 },
      width: { value: 0.05 },
      strength: { value: 0 },
      aspect: { value: 1 },
    },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 center;
      uniform float radius, width, strength, aspect;
      varying vec2 vUv;
      void main() {
        vec2 d = vUv - center;
        d.x *= aspect;
        float r = length(d);
        float k = (r - radius) / width;
        float w = k * exp(-k * k * 2.0) * strength;
        vec2 dir = r > 1e-4 ? d / r : vec2(0.0);
        dir.x /= aspect;
        gl_FragColor = texture2D(tDiffuse, vUv - dir * w);
      }`,
  });
  pass.enabled = false;
  const st = { t: DURATION, pos: new THREE.Vector3(), str: 0 };
  const ndc = new THREE.Vector3();

  return {
    pass,
    trigger(pos) {
      st.t = 0;
      st.pos.copy(pos).y += 0.6;
    },
    update(dt, camera) {
      if (st.t >= DURATION) { pass.enabled = false; return; }
      st.t += dt;
      const k = Math.min(1, st.t / DURATION);
      ndc.copy(st.pos).project(camera);
      const dist = camera.position.distanceTo(st.pos);
      const behind = ndc.z > 1 || Math.abs(ndc.x) > 2 || Math.abs(ndc.y) > 2;
      if (behind || dist < 0.5) { pass.enabled = false; return; }
      const metresPerUv = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * dist;
      const u = pass.uniforms;
      u.center.value.set(ndc.x * 0.5 + 0.5, ndc.y * 0.5 + 0.5);
      u.aspect.value = camera.aspect;
      u.radius.value = (WORLD_RADIUS * (1 - Math.pow(1 - k, 2))) / metresPerUv;
      u.width.value = Math.max(0.01, 1.4 / metresPerUv);
      u.strength.value = Math.min(0.03, 0.35 / dist) * Math.pow(1 - k, 1.5);
      pass.enabled = true;
    },
  };
}
