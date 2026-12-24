// The sun, shared by the effects that light themselves (fx/godRays.js, the smoke, the haze), and two of them here:
//  - The haze lit by the sun (three's own fog, changed for every material that has it): warmer, brighter towards
//    the sun, a little cooler and bluer away from it, and thicker low down than high up (SUN.fog). Off where a
//    material has none of it (the values read 0: plain fog, as before).
//  - Smoke lit by the sun (smokeLight, in the smoke's own shaders: fx/particles.js, fx/pop.js): each billow lit as
//    a ball, bright and warm on the sun's side, dark and cool on the other, glowing when you look through it
//    towards the sun; and softened where it meets a wall or the floor (softWall: from the scene's depth, only
//    where there is one, the High picture's: fx/ao.js).
// sunTick(scene, camera, aoPass) every frame: the sun's direction from the scene's key light, and the depth.
import * as THREE from 'three';

// dir: towards the sun (unit). warm: the haze's colour towards the sun, cool: its tint away. fog: how much of it
// (k, 0..1), and its height (thickest below `base` m, half as thick `h` m above that).
export const SUN = {
  dir: { x: -0.6, y: 0.69, z: -0.46 }, warm: { r: 1.0, g: 0.8, b: 0.55 }, cool: { r: 0.86, g: 0.93, b: 1.08 },
  fog: { x: 1, y: 2, z: 16 }, // (x: k, y: base, z: h: one vec3, shared by every material)
  smoke: { k: 1, dark: [0.5, 0.53, 0.6], lit: 1.15, glow: 0.5, soft: 0.6 },
};

// ---- the haze ----
const C = THREE.ShaderChunk;
if (!C.fog_vertex.includes('vFogRay')) {
  C.fog_pars_vertex += '\n#ifdef USE_FOG\n  varying vec3 vFogRay;\n#endif\n';
  C.fog_vertex += '\n#ifdef USE_FOG\n  vFogRay = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif\n';
  C.fog_pars_fragment += '\n#ifdef USE_FOG\n  varying vec3 vFogRay;\n  uniform vec3 fogSunDir;\n  uniform vec3 fogSunWarm;\n  uniform vec3 fogSunCool;\n  uniform vec3 fogSunP;\n#endif\n';
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  vec3 fogTint = fogColor;
  if ( fogSunP.x > 0.0 ) {
    vec3 fogRd = normalize( vFogRay );
    float fogY = cameraPosition.y + vFogRay.y;
    float fogH = exp2( - max( 0.0, fogY - fogSunP.y ) / fogSunP.z );
    fogFactor *= mix( 1.0, clamp( 0.45 + 0.75 * fogH, 0.0, 1.0 ), fogSunP.x );
    float fogS = max( dot( fogRd, fogSunDir ), 0.0 );
    fogTint *= mix( vec3( 1.0 ), fogSunCool, fogSunP.x * 0.6 * ( 1.0 - fogS ) );
    fogTint = mix( fogTint, fogColor * 0.4 + fogSunWarm * 0.75, fogSunP.x * pow( fogS, 5.0 ) * 0.7 );
  }
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogTint, fogFactor );
#endif
`;
  // The values, shared by every material (plain objects: three copies Vectors and Colors into each material,
  // but passes these on as they are, so changing SUN changes them all).
  const extra = { fogSunDir: { value: SUN.dir }, fogSunWarm: { value: SUN.warm }, fogSunCool: { value: SUN.cool }, fogSunP: { value: SUN.fog } };
  Object.assign(THREE.UniformsLib.fog, extra);
  for (const k of Object.keys(THREE.ShaderLib)) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) Object.assign(u, extra); }
}

// ---- the smoke ----
// The same uniform objects in every smoke material (Object.assign them into its uniforms, after any merge).
export const SMOKE_UNIFORMS = {
  sunDir: { value: SUN.dir }, sunWarm: { value: SUN.warm },
  smokeK: { value: new THREE.Vector4(1, SUN.smoke.lit, SUN.smoke.glow, 0) }, // (k, lit, glow, -)
  smokeDark: { value: new THREE.Vector3(...SUN.smoke.dark) },
  tSceneDepth: { value: null }, sceneDepth: { value: new THREE.Vector4(0.1, 1500, 0, SUN.smoke.soft) }, // (near, far, on, soft m)
  sceneDepthSize: { value: new THREE.Vector2(1, 1) },
};
// GLSL: smokeLight(colour, q: where in the billow (-1..1, turned with it), right, up: the camera's) and
// softWall(depth of this point from the camera, m): 0..1.
export const SMOKE_GLSL = /* glsl */ `
uniform vec3 sunDir;
uniform vec3 sunWarm;
uniform vec4 smokeK;
uniform vec3 smokeDark;
uniform sampler2D tSceneDepth;
uniform vec4 sceneDepth;
uniform vec2 sceneDepthSize;
vec3 smokeLight(vec3 c, vec2 q, vec3 right, vec3 up) {
  if (smokeK.x <= 0.0) return c;
  vec3 back = normalize(cross(right, up));
  vec3 n = normalize(right * q.x + up * q.y + back * sqrt(max(0.0, 1.0 - dot(q, q))));
  float l = dot(n, sunDir) * 0.5 + 0.5;
  float glow = pow(max(dot(-back, sunDir), 0.0), 4.0);
  vec3 lit = c * mix(smokeDark, sunWarm * smokeK.y, l) + sunWarm * glow * smokeK.z * c;
  return mix(c, lit, smokeK.x);
}
float softWall(float myDepth) {
  if (sceneDepth.z < 0.5) return 1.0;
  float d = texture2D(tSceneDepth, gl_FragCoord.xy / sceneDepthSize).x;
  float n = sceneDepth.x, f = sceneDepth.y;
  float z = n * f / (f - d * (f - n));
  return clamp((z - myDepth) / sceneDepth.w, 0.0, 1.0);
}
`;

// ---- every frame ----
let key = null;
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
export function sunTick(scene, camera, aoPass = null, renderer = null) {
  if (!key || !key.parent) { key = null; scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow && (!key || o.intensity > key.intensity)) key = o; }); }
  if (key) {
    _a.setFromMatrixPosition(key.matrixWorld).sub(_b.setFromMatrixPosition(key.target.matrixWorld));
    if (_a.lengthSq() > 1e-6) { _a.normalize(); SUN.dir.x = _a.x; SUN.dir.y = _a.y; SUN.dir.z = _a.z; }
  }
  const u = SMOKE_UNIFORMS, on = !!(aoPass && aoPass.enabled !== false && aoPass.aoOn && aoPass.quality !== 'off' && aoPass.sceneRT);
  u.sceneDepth.value.set(camera.near, camera.far, on ? 1 : 0, SUN.smoke.soft);
  if (on) { u.tSceneDepth.value = aoPass.sceneRT.depthTexture; u.sceneDepthSize.value.set(aoPass.sceneRT.width, aoPass.sceneRT.height); }
  u.smokeK.value.x = SUN.smoke.k;
}
