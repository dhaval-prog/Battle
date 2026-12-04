// Wind in the plants: every vertex of a leaf card or bush moves a little with the wind, more the higher it is
// above its plant's foot (an attribute, aSway: metres above the foot), in slow gusts with a quick flutter on
// top. Done in the vertex shader (the plants' own materials, patched), so it costs nothing on the CPU.
// Leaf edges: where the screen has multisampling, the cut-out edges of the cards are smoothed
// (alpha to coverage) instead of the hard stair-steps of a plain alpha test.
import * as THREE from 'three';

export const wind = { time: { value: 0 }, strength: { value: 1 } };

// How strong the gust is now at x (0..1), as the plants feel it.
export const gustAt = (x) => 0.5 + 0.5 * Math.sin(wind.time.value * 0.23 + x * 0.013);

// Patch a plant material (once): sway by aSway; smooth edges if msaa.
export function windMaterial(mat, { msaa = false, bend = 0.0011, flutter = 0.012 } = {}) {
  if (mat.userData.wind) return mat;
  mat.userData.wind = true;
  if (msaa && mat.alphaTest > 0) mat.alphaToCoverage = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.windTime = wind.time;
    sh.uniforms.windStrength = wind.strength;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
uniform float windTime, windStrength;
attribute float aSway;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec4 wp0 = modelMatrix * vec4(position, 1.0);
  #ifdef USE_INSTANCING
    wp0 = modelMatrix * instanceMatrix * vec4(position, 1.0);
  #endif
  float ph = wp0.x * 0.11 + wp0.z * 0.07;
  float h = max(aSway, 0.0);
  float gust = 0.55 + 0.45 * sin(windTime * 0.23 + wp0.x * 0.013);
  float s = (sin(windTime * 1.1 + ph) * 0.65 + sin(windTime * 2.3 + ph * 1.7) * 0.25) * gust;
  float k = h * h * ${bend.toFixed(5)} * windStrength;
  float f = sin(windTime * 7.0 + wp0.y * 3.0 + ph * 5.0) * ${flutter.toFixed(4)} * min(h, 2.0) * 0.5 * windStrength * gust;
  transformed.x += s * k + f;
  transformed.z += s * k * 0.55 - f * 0.6;
}`);
  };
  mat.customProgramCacheKey = () => 'wind' + (prev ? mat.uuid : '');
  mat.needsUpdate = true;
  return mat;
}

// Gives a geometry its aSway attribute from a function of each vertex's position (in the geometry's space).
export function swayFrom(geometry, fn) {
  const P = geometry.attributes.position, a = new Float32Array(P.count), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) a[i] = fn(v.fromBufferAttribute(P, i), i);
  geometry.setAttribute('aSway', new THREE.BufferAttribute(a, 1));
}
