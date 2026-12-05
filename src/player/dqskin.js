// Dual-quaternion skinning for the characters' meshes, in place of three.js's linear blend.
//
// Linear blending averages the bones' matrices, so wherever a corner follows two bones that are
// turned apart (an elbow or knee bent far, a wrist twisted) the average shrinks: the joint pinches
// thin and the limb bends like a rubber hose, and a twisted wrist collapses like a sweet wrapper.
// Blending each bone's move as a rotation and a shift instead (a unit dual quaternion) keeps the
// skin's volume through the bend, so limbs fold at the joint like an arm with a bone in it.
// A bone scaled to nothing (the game hides parts by scaling) still works: each bone's uniform
// scale is blended apart, linearly, and applied first.
const DQ_PARS = /* glsl */ `
vec4 dqQuat(mat3 m) {
  float t = m[0][0] + m[1][1] + m[2][2];
  if (t > 0.0) { float s = 0.5 / sqrt(t + 1.0); return vec4((m[1][2] - m[2][1]) * s, (m[2][0] - m[0][2]) * s, (m[0][1] - m[1][0]) * s, 0.25 / s); }
  if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { float s = 2.0 * sqrt(1.0 + m[0][0] - m[1][1] - m[2][2]); return vec4(0.25 * s, (m[1][0] + m[0][1]) / s, (m[2][0] + m[0][2]) / s, (m[1][2] - m[2][1]) / s); }
  if (m[1][1] > m[2][2]) { float s = 2.0 * sqrt(1.0 + m[1][1] - m[0][0] - m[2][2]); return vec4((m[1][0] + m[0][1]) / s, 0.25 * s, (m[2][1] + m[1][2]) / s, (m[2][0] - m[0][2]) / s); }
  float s = 2.0 * sqrt(1.0 + m[2][2] - m[0][0] - m[1][1]);
  return vec4((m[2][0] + m[0][2]) / s, (m[2][1] + m[1][2]) / s, 0.25 * s, (m[0][1] - m[1][0]) / s);
}
// Adds one bone (its matrix in the mesh's own space) to the blend: real part, dual part, scale.
void dqAdd(mat4 m, float w, inout vec4 qr, inout vec4 qd, inout float sc) {
  if (w <= 0.0) return;
  float s = length(m[0].xyz);
  sc += s * w;
  vec4 q = s > 1e-6 ? dqQuat(mat3(m[0].xyz / s, m[1].xyz / s, m[2].xyz / s)) : vec4(0.0, 0.0, 0.0, 1.0);
  vec3 t = m[3].xyz;
  vec4 d = 0.5 * vec4(q.w * t + cross(t, q.xyz), -dot(t, q.xyz));
  // The shorter way round from the first bone (q and -q are the same turn).
  if (dot(q, qr) < 0.0) { q = -q; d = -d; }
  qr += q * w;
  qd += d * w;
}
vec3 dqRotate(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 dqMove(vec4 q, vec4 d, vec3 v) { return dqRotate(q, v) + 2.0 * (q.w * d.xyz - d.w * q.xyz + cross(q.xyz, d.xyz)); }
`;

const DQ_BLEND = /* glsl */ `
#ifdef USE_SKINNING
  vec4 dqR = vec4(0.0), dqD = vec4(0.0);
  float dqS = 0.0;
  {
    mat4 m0 = bindMatrixInverse * boneMatX * bindMatrix;
    dqR = vec4(0.0, 0.0, 0.0, 1e-6); // the first bone sets the sign
    dqAdd(m0, skinWeight.x, dqR, dqD, dqS);
    dqAdd(bindMatrixInverse * boneMatY * bindMatrix, skinWeight.y, dqR, dqD, dqS);
    dqAdd(bindMatrixInverse * boneMatZ * bindMatrix, skinWeight.z, dqR, dqD, dqS);
    dqAdd(bindMatrixInverse * boneMatW * bindMatrix, skinWeight.w, dqR, dqD, dqS);
    float len = length(dqR);
    dqR /= len;
    dqD /= len;
  }
  objectNormal = dqRotate(dqR, objectNormal);
  #ifdef USE_TANGENT
    objectTangent = dqRotate(dqR, objectTangent);
  #endif
#endif
`;

const DQ_SKIN = /* glsl */ `
#ifdef USE_SKINNING
  transformed = dqMove(dqR, dqD, transformed * dqS);
#endif
`;

// Patches a material (keeps any onBeforeCompile it already has).
export function useDualQuatSkinning(material) {
  if (material.userData.dq) return;
  material.userData.dq = true;
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (sh, r) => {
    before?.call(material, sh, r);
    if (!sh.vertexShader.includes('#include <skinnormal_vertex>')) return;
    sh.vertexShader = sh.vertexShader
      .replace('#include <skinning_pars_vertex>', `#include <skinning_pars_vertex>\n#ifdef USE_SKINNING\n${DQ_PARS}\n#endif`)
      .replace('#include <skinnormal_vertex>', DQ_BLEND)
      .replace('#include <skinning_vertex>', DQ_SKIN);
  };
  const key = material.customProgramCacheKey;
  material.customProgramCacheKey = () => `${key.call(material)}|dq`;
  material.needsUpdate = true;
}

// Every skinned mesh under `root`. (Their shadows are still cast with the linear blend: the
// difference is too small to see in a shadow.)
export function dualQuatSkinning(root) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    for (const m of [].concat(o.material)) useDualQuatSkinning(m);
  });
}
