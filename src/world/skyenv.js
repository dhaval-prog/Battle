// The light the scene's materials reflect and are softly lit by (scene.environment): the game's own outdoor
// sky rather than an indoor studio. A dome, blue overhead, pale at the horizon (the haze's colour), the
// green-brown ground below, and a warm glow where the sun is. Skin, cloth, metal and the guns pick up a
// cool sky from above and a dark green bounce from below, as they would outside.
// Made once, at load (one small render to a cube map, then PMREM): it costs nothing per frame.
import * as THREE from 'three';

export const SKY_ENV = {
  zenith: 0x8fb4dc,
  horizon: 0xe2ecf2, // the bright haze at the horizon (world/field.js)
  ground: 0x66704a, // the field and the forest floor
  sun: 0xfff0d0,
  sunSize: 0.9965, // cos of the glow's radius (about 4.8°)
  sunGlow: 6, // how bright the sun's disc is, relative to the sky
};

export function skyEnvironment(renderer, sunDir, opt = SKY_ENV) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      zenith: { value: new THREE.Color(opt.zenith) },
      horizon: { value: new THREE.Color(opt.horizon) },
      ground: { value: new THREE.Color(opt.ground) },
      sun: { value: new THREE.Color(opt.sun) },
      sunDir: { value: sunDir.clone().normalize() },
      sunSize: { value: opt.sunSize },
      sunGlow: { value: opt.sunGlow },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 zenith, horizon, ground, sun, sunDir;
      uniform float sunSize, sunGlow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float up = d.y;
        // Sky: horizon haze into blue overhead; below: a quick fade into the ground's colour.
        vec3 c = up > 0.0 ? mix(horizon, zenith, pow(up, 0.6)) : mix(horizon, ground, smoothstep(0.0, 0.12, -up));
        // The sun: a bright disc and a wide soft glow round it.
        float s = dot(d, sunDir);
        c += sun * (smoothstep(sunSize, 1.0, s) * sunGlow + pow(max(s, 0.0), 8.0) * 0.35);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat));
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0).texture;
  pmrem.dispose();
  mat.dispose();
  scene.children[0].geometry.dispose();
  return env;
}
