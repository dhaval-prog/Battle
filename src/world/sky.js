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
    env: 0.75, exposure: 1.0, clouds: 0.5, cloudColor: 0xfdfbf7, cloudShade: 0x7d889c, cirrus: 0.55, stars: 0, moon: 0, fill: 0.25,
  },
  // Late afternoon: the sun low and orange, a warm horizon, blue shadows.
  dusk: {
    zenith: 0x34507c, horizon: 0xe2a77a, ground: 0x4a3c30, fog: 0xb59a88, fogDensity: 0.0125,
    sunDir: [0.75, 0.12, 0.65], sunColor: 0xff9a52, sun: 1.9, sunDisc: 1, hemiSky: 0x8c9cc0, hemiGround: 0x3a3028, hemi: 0.35,
    env: 0.6, exposure: 1.05, clouds: 0.36, cloudColor: 0xffc08c, cloudShade: 0x4b4160, cirrus: 0.7, stars: 0.15, moon: 0, fill: 0.2,
  },
  // Night: moonlight from one side, cool and dim, a starry sky, thick dark-blue fog.
  night: {
    zenith: 0x070c1c, horizon: 0x1b2638, ground: 0x0b0d10, fog: 0x141c2a, fogDensity: 0.018,
    sunDir: [-0.55, 0.38, 0.74], sunColor: 0x9db4e8, sun: 0.55, sunDisc: 0, hemiSky: 0x5a6f9e, hemiGround: 0x111318, hemi: 0.22,
    env: 0.35, exposure: 1.15, clouds: 0.4, cloudColor: 0x36405a, cloudShade: 0x080b16, cirrus: 0.35, stars: 1, moon: 1, fill: 0.08,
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
uniform vec3 zenith, horizon, ground, sunDir, sunColor, cloudColor, cloudShade;
uniform float sunDisc, clouds, cirrus, stars, moon, time, envMode;
varying vec3 vDir;
float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x), f.y);
}
const mat2 ROT = mat2(1.6, 1.2, -1.2, 1.6); // each octave turned and doubled (so no grid shows)
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < OCTAVES; i++) { s += a * noise(p); p = ROT * p + vec2(3.1, 1.7); a *= 0.5; }
  return s;
}
float fbm3(vec2 p) { // (a cheaper one for the warp)
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 3; i++) { s += a * noise(p); p = ROT * p; a *= 0.5; }
  return s;
}
// How thick the cloud is at uv (0 at its edge, rising to 1 in its core): billowy fbm, its shape warped so the
// edges curl like cumulus, the fine detail eating into the edges.
float cloudAt(vec2 uv, float cover) {
  vec2 w = vec2(fbm3(uv * 0.6 + time * 0.003), fbm3(uv * 0.6 + vec2(5.2, 1.3) - time * 0.002));
  float n = fbm(uv + w * 1.4);
  n -= (1.0 - n) * (noise(uv * 9.0 + w * 3.0) - 0.5) * 0.3;
  float lo = mix(0.64, 0.24, cover);
  return clamp((n - lo) / 0.3, 0.0, 1.0);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 sd = normalize(sunDir);
  float a = max(dot(d, sd), 0.0);
  // The gradient: horizon to zenith above, a brighter band along the horizon, warmer towards the sun;
  // below the horizon the haze (seen) or the ground (for the light).
  vec3 c = mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.5));
  c += horizon * 0.12 * exp(-max(h, 0.0) * 14.0);
  c = mix(c, sunColor, pow(a, 6.0) * 0.18 * sunDisc);
  if (h < 0.0) c = envMode > 0.5 ? mix(horizon, ground, clamp(-h * 4.0, 0.0, 1.0)) : horizon;

  // Clouds: a layer overhead, seen in perspective (big overhead, thin and crowded towards the horizon).
  float cov = 0.0;
  vec3 cloud = vec3(0.0);
  if (clouds > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 1.5 + vec2(time * 0.006, time * 0.0025);
    float dens = cloudAt(uv, clouds);
    // Light: how much thinner the cloud is a step towards the sun (or the moon): that side is lit, the far
    // side and the thick middle are in its own shadow; the base is darker still.
    vec2 toSun = normalize(sd.xz + 1e-4) * 0.06;
    float lit = clamp(0.62 + (dens - cloudAt(uv + toSun, clouds)) * 2.6, 0.0, 1.0);
    lit *= exp(-dens * 0.9) * 0.55 + 0.45;
    cloud = mix(cloudShade, cloudColor * 1.3, lit); // (lit tops brighter than white before tone mapping)
    // Thin edges near the sun (or the moon) glow: light coming through them.
    cloud += sunColor * pow(a, 9.0) * (1.0 - dens) * 0.9;
    cov = smoothstep(0.0, 0.35, dens) * smoothstep(0.0, 0.3, h); // (soft edge, solid core)
    // Far clouds fade into the haze.
    cloud = mix(cloud, c, smoothstep(0.4, 0.0, h) * 0.7);
  }
  // High thin cirrus: long faint streaks above the clouds.
  float ci = 0.0;
  if (cirrus > 0.0 && h > 0.0) {
    vec2 uv = d.xz / (h + 0.1) * 0.35 + vec2(time * 0.004, 0.0);
    uv = vec2(uv.x * 0.35 + uv.y * 0.2, uv.y * 2.2);
    ci = smoothstep(0.55, 0.95, fbm3(uv + fbm3(uv * 1.7) * 0.6)) * cirrus * smoothstep(0.02, 0.3, h) * 0.45;
  }

  // Stars: tiny points, twinkling, only well above the haze, hidden by clouds.
  if (stars > 0.0 && h > 0.05) {
    vec3 p = d * 260.0;
    float s = hash(floor(p));
    float tw = 0.7 + 0.3 * sin(time * 2.0 + s * 40.0);
    c += vec3(0.85, 0.9, 1.0) * step(0.9965, s) * stars * tw * smoothstep(0.05, 0.3, h) * (1.0 - envMode) * (1.0 - cov) * (1.0 - ci);
  }
  // The sun (or the moon): a disc and a glow round it; the disc behind the clouds.
  float disc = pow(a, 900.0) * 6.0 * sunDisc;
  c += sunColor * (disc * (1.0 - cov) + pow(a, 12.0) * 0.25 * sunDisc + pow(a, 3.0) * 0.08);
  if (moon > 0.0) {
    float m = smoothstep(0.99955, 0.99975, a);
    c = mix(c, vec3(0.86, 0.9, 1.0) * (1.0 - envMode * 0.6), m * moon * (1.0 - cov * 0.85));
    c += vec3(0.25, 0.3, 0.45) * pow(a, 60.0) * moon;
  }
  c = mix(c, mix(cloudColor, c, 0.35), ci);
  c = mix(c, cloud, cov);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// scene, renderer; field: from createField (its sun and sky light).
export function createSky(scene, renderer, field, time = 'day', { octaves = 5 } = {}) {
  const uniforms = {
    zenith: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, ground: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, cloudColor: { value: new THREE.Color() }, cloudShade: { value: new THREE.Color() }, cirrus: { value: 0 },
    sunDisc: { value: 1 }, clouds: { value: 0 }, stars: { value: 0 }, moon: { value: 0 }, time: { value: 0 }, envMode: { value: 0 },
  };
  const geo = new THREE.SphereGeometry(900, 48, 24);
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader: FRAG, defines: { OCTAVES: octaves }, side: THREE.BackSide, depthWrite: false, fog: false });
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
      uniforms.cloudColor.value.set(p.cloudColor); uniforms.cloudShade.value.set(p.cloudShade); uniforms.cirrus.value = p.cirrus;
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
