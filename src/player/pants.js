// Recolours a character's dark cloth trousers. The model's texture is a scrambled atlas, so the pants are
// found in the shader instead: dark, grey (unsaturated) texels on the body between the waist and the knees,
// measured on the model's rest pose (y up, in its own units) so the tint stays put while it moves. Skin,
// chrome and the head are left alone (too bright, too colourful, or another mesh).
import * as THREE from 'three';

// opts: color (sRGB hex), y0 / y1: the band on the rest pose (the model's units), body: which meshes.
export function tintPants(root, { color = 0x2456b8, y0, y1, body = /body/i } = {}) {
  const blue = new THREE.Color(color); // (THREE.Color holds linear values)
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData.outline || !body.test(o.name)) return;
    for (const m of [].concat(o.material)) {
      const before = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => {
        before?.call(m, sh, r);
        sh.uniforms.pantsColor = { value: blue };
        sh.uniforms.pantsBand = { value: new THREE.Vector2(y0, y1) };
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vRestY;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRestY = position.y;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform vec3 pantsColor;\nuniform vec2 pantsBand;\nvarying float vRestY;')
          .replace('#include <map_fragment>', `#include <map_fragment>
  {
    vec3 c = diffuseColor.rgb;
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float inBand = smoothstep(pantsBand.x, pantsBand.x + 2.0, vRestY) * (1.0 - smoothstep(pantsBand.y - 2.0, pantsBand.y, vRestY));
    float cloth = (1.0 - smoothstep(0.05, 0.09, lum)) * (1.0 - smoothstep(0.012, 0.03, sat));
    diffuseColor.rgb = mix(c, pantsColor * clamp(lum / 0.03, 0.35, 1.8), inBand * cloth);
  }`);
      };
      m.customProgramCacheKey = () => key.call(m) + 'pants';
      m.needsUpdate = true;
    }
  });
}
