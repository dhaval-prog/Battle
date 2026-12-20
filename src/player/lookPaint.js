// What's painted on the cyborg's own body, in its shader (player/look.js dressUp): no new textures, so a change is a
// few numbers (uniforms) and every soldier shares one compiled shader. The cyborg is otherwise as it is: only the
// robot parts' metal finish (by the model's own metalness map) and, in a team, an armband round each upper arm.
// The armband is placed by where a point is on the model's rest pose (a T-pose, in cm: x to its left, y up from
// the soles, z forward), so it stays put as the body moves.
import * as THREE from 'three';

export function lookUniforms() {
  const v = (x = 0) => ({ value: x }), c = () => ({ value: new THREE.Color() });
  return { lkTeam: c(), lkTeamOn: v(), lkFinish: c(), lkFinishOn: v(), lkFinishRough: v(1) };
}

const COMMON = `
varying vec3 vLookPos;
uniform float lkTeamOn, lkFinishOn, lkFinishRough;
uniform vec3 lkTeam, lkFinish;
float lookCloth = 0.0, lkMetal = 0.0;`;

const FRAG = `
  {
    vec3 P = vLookPos;
    float ax = abs(P.x);
    #ifdef USE_METALNESSMAP
      lkMetal = smoothstep(0.25, 0.6, texture2D(metalnessMap, vMetalnessMapUv).b);
    #endif
    // The team's armband, round each upper arm.
    if (lkTeamOn > 0.5 && P.y > 128.0) {
      float grain = 0.93 + 0.07 * sin(P.x * 3.1 + sin(P.y * 2.3) * 2.0) * sin(P.y * 2.7 + P.z * 1.9);
      float k = smoothstep(23.0, 23.6, ax) * (1.0 - smoothstep(28.4, 29.0, ax));
      diffuseColor.rgb = mix(diffuseColor.rgb, lkTeam * (0.85 + 0.15 * grain), k); lookCloth = k;
    }
  }`;

// The robot parts' finish: the metal (by its own map) in another colour, chrome smoother; the armband is cloth.
const FINISH = `
metalnessFactor *= 1.0 - lookCloth;
if (lkFinishOn > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, lkFinish * (0.45 + 1.6 * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), lkMetal * (1.0 - lookCloth));`;
const ROUGH = `
roughnessFactor = mix(roughnessFactor, 0.88, lookCloth);
roughnessFactor *= mix(1.0, lkFinishRough, lkMetal * (1.0 - lookCloth));`;

// Patch one of the body's materials.
export function patchLook(m, U) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLookPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <map_fragment>', '#include <map_fragment>' + FRAG)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + FINISH)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + ROUGH);
  };
  m.customProgramCacheKey = () => (key?.call(m) ?? '') + 'look4';
  m.needsUpdate = true;
}
