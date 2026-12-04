// The sky and the light from it. A dome round the camera, painted by a shader: a gradient from the zenith
// down to a pale horizon, the sun (a bright disc with a glow), soft drifting clouds, and at night stars and
// the moon. The same dome, rendered once into an environment map, lights everything (the blue sky from
// above, the warm ground below), with the sun as the one light that throws shadows, coming from where the
// sun is drawn. The fog is the horizon's colour, thick enough that the edge of the map (the field past the
// guard rail) fades into a pale wintry haze.
// Times of day: PRESETS (day, dusk, night); setTime() switches between them.
import * as THREE from 'three';

export const PRESETS = {
  // A clear, cold winter day: pale sky, low warm sun, hazy distance.
  day: {
    zenith: 0x5f8bbd, horizon: 0xc8d2db, ground: 0x6b6450, fog: 0xc3ccd5, fogDensity: 0.0105,
    sunDir: [0.62, 0.42, 0.66], sunColor: 0xffe3bf, sun: 2.5, sunDisc: 1, hemiSky: 0xc4d6ea, hemiGround: 0x4d4a3a, hemi: 0.45,
    env: 0.75, exposure: 1.0, clouds: 0.55, cloudColor: 0xf3f4f6, stars: 0, moon: 0, fill: 0.25,
  },
  // Late afternoon: the sun low and orange, a warm horizon, blue shadows.
  dusk: {
    zenith: 0x34507c, horizon: 0xe2a77a, ground: 0x4a3c30, fog: 0xb59a88, fogDensity: 0.0125,
    sunDir: [0.75, 0.12, 0.65], sunColor: 0xff9a52, sun: 1.9, sunDisc: 1, hemiSky: 0x8c9cc0, hemiGround: 0x3a3028, hemi: 0.35,
    env: 0.6, exposure: 1.05, clouds: 0.5, cloudColor: 0xf2b893, stars: 0.15, moon: 0, fill: 0.2,
  },
  // Night: moonlight from one side, cool and dim, a starry sky, thick dark-blue fog.
  night: {
    zenith: 0x070c1c, horizon: 0x1b2638, ground: 0x0b0d10, fog: 0x141c2a, fogDensity: 0.018,
    sunDir: [-0.55, 0.38, 0.74], sunColor: 0x9db4e8, sun: 0.55, sunDisc: 0, hemiSky: 0x5a6f9e, hemiGround: 0x111318, hemi: 0.22,
    env: 0.35, exposure: 1.15, clouds: 0.3, cloudColor: 0x2a3346, stars: 1, moon: 1, fill: 0.08,
  },
};

const VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww; // always at the far plane
}`;

const FRAG = /* glsl */`
uniform vec3 zenith, horizon, ground, sunDir, sunColor, cloudColor;
uniform float sunDisc, clouds, stars, moon, time, envMode;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // The gradient: horizon to zenith above; below the horizon the haze (seen) or the ground (for the light).
  vec3 c = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55));
  if (h < 0.0) c = envMode > 0.5 ? mix(horizon, ground, clamp(-h * 4.0, 0.0, 1.0)) : horizon;
  // Clouds: soft drifting patches, thinning towards the horizon.
  if (clouds > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.18) * 1.6 + vec2(time * 0.004, time * 0.0015);
    float n = noise(vec3(uv, 0.0)) * 0.55 + noise(vec3(uv * 2.3, 1.7)) * 0.3 + noise(vec3(uv * 5.1, 3.1)) * 0.15;
    float k = smoothstep(0.48, 0.78, n) * clouds * smoothstep(0.0, 0.25, h);
    c = mix(c, cloudColor, k);
  }
  // Stars: tiny points, twinkling, only well above the haze.
  if (stars > 0.0 && h > 0.05) {
    vec3 p = d * 260.0;
    float s = hash(floor(p));
    float tw = 0.7 + 0.3 * sin(time * 2.0 + s * 40.0);
    c += vec3(0.85, 0.9, 1.0) * step(0.9965, s) * stars * tw * smoothstep(0.05, 0.3, h) * (1.0 - envMode);
  }
  // The sun (or the moon): a disc and a glow round it.
  float a = max(dot(d, normalize(sunDir)), 0.0);
  c += sunColor * (pow(a, 900.0) * 6.0 * sunDisc + pow(a, 12.0) * 0.25 * sunDisc + pow(a, 3.0) * 0.08);
  if (moon > 0.0) {
    float m = smoothstep(0.99955, 0.99975, a);
    c = mix(c, vec3(0.86, 0.9, 1.0) * (1.0 - envMode * 0.6), m * moon);
    c += vec3(0.25, 0.3, 0.45) * pow(a, 60.0) * moon;
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// scene, renderer; field: from createField (its sun and sky light).
export function createSky(scene, renderer, field, time = 'day') {
  const uniforms = {
    zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, cloudColor: { value: new THREE.Color() },
    sunDisc: { value: 1 }, clouds: { value: 0 }, stars: { value: 0 }, moon: { value: 0 }, time: { value: 0 }, envMode: { value: 0 },
  };
  const geo = new THREE.SphereGeometry(900, 48, 24);
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, fog: false });
  const dome = new THREE.Mesh(geo, mat);
  dome.name = 'sky';
  dome.frustumCulled = false;
  dome.renderOrder = -1000;
  dome.userData.noAO = true;
  scene.add(dome);
  scene.background = null;
  scene.fog = new THREE.FogExp2(0xffffff, 0.01);

  // The light from the sky: the dome (with the ground below the horizon) rendered into an environment map.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envMat = mat.clone();
  envMat.uniforms = THREE.UniformsUtils.clone(uniforms);
  const envDome = new THREE.Mesh(geo, envMat);
  envScene.add(envDome);
  let envRT = null;

  const sky = {
    dome, preset: null, name: null,
    // Switches the time of day: sky, fog, sun, sky light and the light from the sky.
    setTime(name) {
      const p = PRESETS[name] ?? PRESETS.day;
      sky.preset = p; sky.name = name;
      uniforms.zenith.value.set(p.zenith); uniforms.horizon.value.set(p.horizon); uniforms.ground.value.set(p.ground);
      uniforms.sunDir.value.set(...p.sunDir).normalize();
      uniforms.sunColor.value.set(p.sunColor);
      uniforms.cloudColor.value.set(p.cloudColor);
      uniforms.sunDisc.value = p.sunDisc; uniforms.clouds.value = p.clouds; uniforms.stars.value = p.stars; uniforms.moon.value = p.moon;
      scene.fog.color.set(p.fog);
      scene.fog.density = p.fogDensity;
      field.setSun(uniforms.sunDir.value, p.sunColor, p.sun);
      field.setSkyLight(p.hemiSky, p.hemiGround, p.hemi);
      renderer.toneMappingExposure = p.exposure;
      for (const k in uniforms) envMat.uniforms[k].value = uniforms[k].value?.clone ? uniforms[k].value.clone() : uniforms[k].value;
      envMat.uniforms.envMode.value = 1;
      envMat.uniforms.time.value = 0;
      envRT?.dispose();
      envRT = pmrem.fromScene(envScene, 0.02, 0.1, 2000);
      scene.environment = envRT.texture;
      scene.environmentIntensity = p.env;
    },
    // Each frame: keep the dome round the camera; the clouds drift.
    update(dt, camera) {
      dome.position.copy(camera.position);
      uniforms.time.value += dt;
    },
  };
  sky.setTime(time);
  return sky;
}
