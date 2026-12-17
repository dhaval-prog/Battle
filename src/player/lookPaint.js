// The look painted on the cyborg's own body and face, in their shaders (player/look.js dressUp): no new textures,
// so a change of look is a few numbers (uniforms) and every look shares one compiled shader.
//
// Everything is placed by where a point is on the model's rest pose (a T-pose, in cm: x to its left, y up from the
// soles, z forward), so it stays put as the body moves:
//  - skin tone (the texture's skin, its shading kept), tattoos taken off either arm, the beard (shaved, stubble,
//    full or a goatee, in the hair's colour), the eyes' colour, the hair's colour (shaved under the short styles);
//  - the top (T-shirt, shirt, rolled sleeves or a tank top, untucked over the belt) and the bottoms (cargo shorts,
//    cargo pants, joggers, jeans), each in a colour and a pattern (camo, stripes, check), the footwear (boots,
//    trainers, high-tops), gloves, a team armband, and the robot parts' metal finish;
//  - in the vertex shader: the build (slim or bulky: the body pushed in or out along its normals) and the clothes'
//    own thickness (loose trousers, the shirt's hem standing off the belt).
import * as THREE from 'three';

export function lookUniforms() {
  const v = (x = 0) => ({ value: x }), c = () => ({ value: new THREE.Color() });
  return {
    lkTop: v(), lkTopPat: v(), lkTopColor: c(), lkBottom: v(), lkBottomPat: v(), lkBottomColor: c(),
    lkHairColor: c(), lkShave: v(), lkSkin: c(), lkSkinOn: v(), lkEye: c(), lkEyeOn: v(), lkBeard: v(), lkTattoo: v(3),
    lkShoes: v(), lkShoeColor: c(), lkGloves: v(), lkGearColor: c(), lkTeam: c(), lkTeamOn: v(),
    lkFinish: c(), lkFinishOn: v(), lkFinishRough: v(1), lkBuild: v(), lkMask: v(),
  };
}

// The model's own skin (linear colour, about its average) and where the eyes are.
const OWN_SKIN = 'vec3(0.651, 0.328, 0.188)'; // (lookData's 'own' skin, #d39b78, in linear)
const HEAD_X = '-1.4'; // (the head's middle across: the model isn't quite centred)

const COMMON = `
varying vec3 vLookPos;
varying vec3 vLookN;
uniform float lkTop, lkTopPat, lkBottom, lkBottomPat, lkShave, lkSkinOn, lkEyeOn, lkBeard, lkTattoo, lkShoes, lkGloves, lkTeamOn, lkFinishOn, lkFinishRough, lkBuild, lkMask;
uniform vec3 lkTopColor, lkBottomColor, lkHairColor, lkSkin, lkEye, lkShoeColor, lkGearColor, lkTeam, lkFinish;
float lookCloth = 0.0, lkMetal = 0.0;
float lkHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float lkNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(lkHash(i), lkHash(i + vec3(1, 0, 0)), f.x), mix(lkHash(i + vec3(0, 1, 0)), lkHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(lkHash(i + vec3(0, 0, 1)), lkHash(i + vec3(1, 0, 1)), f.x), mix(lkHash(i + vec3(0, 1, 1)), lkHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// A cloth colour in a pattern: 0 plain, 1 camo, 2 stripes (across a top, down the legs), 3 check.
vec3 lkPattern(vec3 col, float pat, vec3 P, float legs) {
  if (pat < 0.5) return col;
  if (pat < 1.5) {
    float n = lkNoise(P * 0.085) * 0.65 + lkNoise(P * 0.23 + 7.0) * 0.35;
    vec3 dark = col * 0.45, khaki = mix(col, vec3(0.32, 0.27, 0.16), 0.45), light = mix(col, vec3(0.9), 0.18);
    return n < 0.4 ? dark : n < 0.56 ? col : n < 0.68 ? khaki : light;
  }
  if (pat < 2.5) {
    if (legs > 0.5) { float s = fract((P.x + P.z * 0.6) / 3.2); return col * (1.0 + 0.55 * (1.0 - smoothstep(0.0, 0.12, s))); }
    float s = fract(P.y / 5.0);
    return mix(col, mix(col * 0.35, vec3(0.92), step(0.5, dot(col, vec3(0.333)))), step(0.55, s) * (1.0 - step(0.85, s)) * 0.9);
  }
  float a = step(0.5, fract(P.y / 6.0)), b = step(0.5, fract((P.x + P.z * 0.8) / 6.0));
  float line = (1.0 - smoothstep(0.0, 0.08, abs(fract(P.y / 6.0) - 0.25))) + (1.0 - smoothstep(0.0, 0.08, abs(fract((P.x + P.z * 0.8) / 6.0) - 0.25)));
  return col * (0.55 + 0.22 * a + 0.22 * b) + vec3(0.12) * min(line, 1.0);
}
`;

const FRAG = `
  {
    vec3 c = diffuseColor.rgb, P = vLookPos, N = normalize(vLookN);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b)), sat = (mx - mn) / max(mx, 1e-4);
    float ax = abs(P.x), hx = P.x - ${HEAD_X};
    #ifdef USE_METALNESSMAP
      lkMetal = smoothstep(0.25, 0.6, texture2D(metalnessMap, vMetalnessMapUv).b);
    #endif
    float grain = 0.93 + 0.07 * sin(P.x * 3.1 + sin(P.y * 2.3) * 2.0) * sin(P.y * 2.7 + P.z * 1.9);
    bool head = P.y > 157.5 && ax < 14.0;
    bool arms = ax > 17.5 && P.y > 128.0;
    // Tattoos off (lkTattoo: 1 the left arm's kept, 2 the right's): the dark ink on the arms (and on the chest,
    // with the right arm's) becomes skin.
    float ink = (1.0 - smoothstep(0.05, 0.12, lum)) * (1.0 - smoothstep(0.3, 0.5, sat)) * (1.0 - lkMetal);
    float keepL = mod(lkTattoo, 2.0), keepR = step(1.5, lkTattoo);
    float chest = (1.0 - step(17.5, ax)) * step(110.0, P.y) * step(P.y, 152.0) * step(2.0, P.z);
    float off = arms && ax < 73.0 ? (P.x > 0.0 ? 1.0 - keepL : 1.0 - keepR) : chest * (1.0 - keepR);
    c = mix(c, ${OWN_SKIN} * (0.9 + 0.1 * lkNoise(P * 0.8)), ink * off);
    lum = dot(c, vec3(0.2126, 0.7152, 0.0722)); mx = max(c.r, max(c.g, c.b)); mn = min(c.r, min(c.g, c.b)); sat = (mx - mn) / max(mx, 1e-4);
    // The hair and the beard (dark, on the head): the hair's colour; under the short styles the scalp is shaved.
    float dark = (1.0 - smoothstep(0.08, 0.12, lum)) * (1.0 - smoothstep(0.05, 0.08, sat));
    float hairy = head ? dark : 0.0;
    float brow = step(8.0, P.z) * step(172.4, P.y) * step(P.y, 175.5);
    float scalp = step(170.0, P.y) * (1.0 - brow);
    float beardZone = step(154.5, P.y) * step(P.y, 170.0) * step(-1.5, P.z) * (head ? 1.0 : 0.0);
    float beard = hairy * beardZone * (1.0 - scalp);
    vec3 skinC = ${OWN_SKIN} * (0.85 + 0.15 * lkNoise(P * 1.3));
    vec3 hc = lkHairColor * clamp(lum / 0.04, 0.5, 1.6) + lkHairColor * 0.15;
    c = mix(c, hc, hairy * (1.0 - beardZone * step(0.5, lkBeard) * (1.0 - scalp)));
    if (lkShave > 0.5) c = mix(c, mix(skinC, lkHairColor * 0.5, 0.3), hairy * scalp);
    // The beard (lkBeard: 0 the model's own, 1 none, 2 stubble, 3 full, 4 goatee).
    if (lkBeard > 0.5 && head) {
      float mouth = (1.0 - step(2.6, abs(hx))) * step(163.4, P.y) * step(P.y, 165.6) * step(9.5, P.z);
      float jaw = step(155.5, P.y) * step(P.y, 168.5 + 3.5 * smoothstep(5.0, 8.0, abs(hx)) * (1.0 - step(5.0, P.z))) * step(-1.0, P.z) * (1.0 - mouth);
      jaw *= 1.0 - step(9.0, P.z) * step(166.8, P.y) * (1.0 - step(2.2, abs(hx))); // (not the nose's underside)
      float speck = step(0.55, lkHash(floor(P * 9.0)));
      vec3 fur = lkHairColor * (0.55 + 0.7 * lkNoise(P * vec3(6.0, 2.0, 6.0))) + lkHairColor * 0.1;
      c = mix(c, skinC, beard); // (shaved, then grown back as wanted)
      if (lkBeard > 1.5 && lkBeard < 2.5) c = mix(c, c * 0.62, jaw * speck * 0.8);
      else if (lkBeard > 2.5 && lkBeard < 3.5) c = mix(c, fur, jaw * (0.75 + 0.25 * lkNoise(P * 3.0)));
      else if (lkBeard > 3.5) { float g = jaw * (1.0 - step(3.2, abs(hx))) * step(P.y, 166.6) * step(7.5, P.z); c = mix(c, fur, g); }
    }
    // The eyes' colour: the iris (darker than the white) in a little circle round each eye's middle.
    if (lkEyeOn > 0.5 && head && P.z > 8.0) {
      float d = min(length(vec2(hx + 3.3, P.y - 172.3)), length(vec2(hx - 3.3, P.y - 172.3)));
      float iris = (1.0 - smoothstep(0.55, 0.75, d)) * smoothstep(0.015, 0.03, lum) * (1.0 - smoothstep(0.25, 0.4, lum));
      c = mix(c, lkEye * clamp(lum / 0.08, 0.4, 1.6), iris);
    }
    lum = dot(c, vec3(0.2126, 0.7152, 0.0722)); mx = max(c.r, max(c.g, c.b)); mn = min(c.r, min(c.g, c.b)); sat = (mx - mn) / max(mx, 1e-4);
    // Skin tone: the texture's skin (warm, not grey, not metal) scaled to the new tone, its shading kept.
    if (lkSkinOn > 0.5) {
      float skin = step(c.b, c.g) * step(c.g, c.r) * smoothstep(0.12, 0.22, sat) * (1.0 - smoothstep(0.8, 0.92, sat)) * smoothstep(0.02, 0.06, lum) * (1.0 - lkMetal);
      c = mix(c, c * lkSkin / ${OWN_SKIN}, skin);
    }
    // The bottoms: shorts tint the model's own (dark cloth only, its pockets and seams kept); long ones cover the
    // leg down to the boots, whatever's there (skin, the robot shin), keeping the cloth's own shading.
    vec3 bcol = lkPattern(lkBottomColor, lkBottomPat, P, 1.0);
    if (lkBottom < 0.5) {
      float band = smoothstep(49.0, 51.0, P.y) * (1.0 - smoothstep(102.0, 104.0, P.y));
      float cloth = (1.0 - smoothstep(0.05, 0.09, lum)) * (1.0 - smoothstep(0.012, 0.03, sat));
      float k = band * cloth;
      c = mix(c, bcol * clamp(lum / 0.03, 0.35, 1.8), k); lookCloth = max(lookCloth, k);
    } else {
      float band = smoothstep(15.0, 16.5, P.y) * (1.0 - smoothstep(102.0, 104.0, P.y));
      float cloth = (1.0 - smoothstep(0.05, 0.09, lum)) * (1.0 - smoothstep(0.012, 0.03, sat));
      vec3 col = bcol * grain;
      if (lkBottom > 2.5) { // jeans: a denim weave, lighter down the front of the thighs, the outer seams
        float tw = 0.9 + 0.1 * sin((P.x + P.y) * 9.0) * sin((P.x - P.y) * 8.0);
        col *= tw * (1.0 + 0.18 * smoothstep(0.3, 0.9, N.z) * smoothstep(60.0, 85.0, P.y));
        col = mix(col, vec3(0.75, 0.55, 0.2), (1.0 - smoothstep(0.03, 0.05, abs(abs(N.x) - 0.98))) * 0.4);
      } else if (lkBottom > 1.5) { // joggers: cuffed at the ankles, a stripe down the outside of each leg
        col *= 1.0 - 0.3 * (1.0 - smoothstep(19.0, 20.0, P.y));
        col = mix(col, vec3(0.92), smoothstep(0.82, 0.9, N.x * sign(P.x)) * step(P.y, 100.0) * 0.85);
      } else col *= mix(1.0, clamp(lum / 0.03, 0.6, 1.5), cloth); // cargo pants: the shorts' pockets on the thighs
      c = mix(c, col, band); lookCloth = max(lookCloth, band);
    }
    // The top: over the chest and back from the hem (untucked, over the belt) to the neck, and down the arms: a
    // T-shirt to half way to the elbows, a shirt to the wrists (cuffs, a collar, buttons), rolled sleeves to the
    // forearms, a tank top none (straps).
    if (lkTop > 0.5) {
      bool shirt = lkTop > 1.5 && lkTop < 3.5;
      float neck = P.z > 0.0 ? (shirt ? 150.0 - 9.0 * (1.0 - smoothstep(0.0, 8.0, ax)) : 151.0 - 5.0 * exp(-ax * ax / 50.0)) : 154.0;
      float hem = lkTop > 3.5 ? 96.0 : 91.0;
      float body = smoothstep(hem, hem + 1.2, P.y) * (1.0 - smoothstep(neck - 0.8, neck, P.y));
      float reach = lkTop < 1.5 ? 33.0 : lkTop < 2.5 ? 71.0 : lkTop < 3.5 ? 55.0 : 0.0;
      float torso = 1.0 - smoothstep(19.0, 20.5, ax);
      if (lkTop > 3.5) torso *= 1.0 - smoothstep(137.0, 139.0, P.y) * (1.0 - smoothstep(4.0, 5.0, ax) * (1.0 - smoothstep(12.0, 13.0, ax))); // (over the shoulders only its straps)
      float arm = smoothstep(16.0, 19.0, ax) * (1.0 - smoothstep(reach - 1.0, reach, ax)) * step(128.0, P.y);
      float k = clamp(body * max(torso, arm), 0.0, 1.0);
      vec3 col = lkPattern(lkTopColor, lkTopPat, P, 0.0) * grain;
      if (shirt) { // the shirt: its placket and buttons, the cuffs
        float front = step(0.0, P.z) * (1.0 - smoothstep(0.6, 1.0, ax));
        col *= 1.0 - 0.18 * front;
        col = mix(col, vec3(0.92), front * step(0.75, fract(P.y / 6.0)) * step(fract(P.y / 6.0), 0.95) * 0.8);
        col *= 1.0 - 0.2 * smoothstep(reach - 5.0, reach - 4.0, ax) * step(20.0, ax);
      } else col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 1.2, abs(ax - reach + 1.2))) * step(20.0, ax); // (a hem at the sleeve)
      col *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 1.0, P.y - hem)); // (the hem)
      c = mix(c, col, k); lookCloth = max(lookCloth, k);
    }
    // Footwear (lkShoes: 0 boots in a colour, 1 trainers, 2 high-tops) below the trousers.
    if (P.y < 15.8 && lkMetal < 0.5) {
      float shade = clamp(lum / 0.05, 0.45, 1.6);
      vec3 sole = vec3(0.82) * grain, sock = vec3(0.86) * clamp(lum / 0.06, 0.7, 1.2);
      vec3 s = c;
      if (lkShoes < 0.5) s = mix(c, lkShoeColor * clamp(lum / 0.05, 0.3, 2.2), 1.0 - smoothstep(0.1, 0.2, lum));
      else if (lkShoes < 1.5) {
        s = P.y < 2.4 ? sole : P.y < 8.5 ? lkShoeColor * shade : sock;
        s = mix(s, vec3(0.9), step(2.4, P.y) * step(P.y, 8.5) * smoothstep(0.55, 0.7, abs(N.x)) * step(4.2, P.y) * step(P.y, 5.6));
      } else {
        s = P.y < 2.4 ? sole : P.y < 14.0 ? lkShoeColor * shade : lkShoeColor * shade * 0.6;
        s = mix(s, vec3(0.9), step(2.4, P.y) * step(P.y, 5.0) * step(9.0, P.z)); // (the toe cap)
      }
      c = s; lookCloth = max(lookCloth, step(0.5, lkShoes));
    }
    // Gloves (1 full, 2 fingerless) on the hands.
    if (lkGloves > 0.5 && arms && ax > 72.0 && lkMetal < 0.5) {
      float k = lkGloves > 1.5 ? 1.0 - smoothstep(78.5, 79.5, ax) : 1.0;
      c = mix(c, lkGearColor * (0.6 + 0.6 * clamp(lum / 0.2, 0.3, 1.4)) * grain, k); lookCloth = max(lookCloth, k);
    }
    // The team's armband, round each upper arm.
    if (lkTeamOn > 0.5 && arms) {
      float k = smoothstep(23.0, 23.6, ax) * (1.0 - smoothstep(28.4, 29.0, ax));
      c = mix(c, lkTeam * (0.85 + 0.15 * grain), k); lookCloth = max(lookCloth, k);
    }
    diffuseColor.rgb = c;
  }`;

// The robot parts' finish: the metal (by its own map) in another colour, chrome smoother.
const FINISH = `
metalnessFactor *= 1.0 - lookCloth;
if (lkFinishOn > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, lkFinish * (0.45 + 1.6 * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722))), lkMetal * (1.0 - lookCloth));`;
const ROUGH = `
roughnessFactor = mix(roughnessFactor, 0.88, lookCloth);
roughnessFactor *= mix(1.0, lkFinishRough, lkMetal * (1.0 - lookCloth));`;

// The build and the clothes' thickness: the rest pose pushed out (or in) along its normals, before skinning.
const VERT = `
{
  vec3 P = position; float ax = abs(P.x), inflate = 0.0;
  float torso = (1.0 - smoothstep(19.0, 21.0, ax)) * smoothstep(92.0, 98.0, P.y) * (1.0 - smoothstep(150.0, 154.0, P.y));
  float arm = smoothstep(17.0, 19.0, ax) * step(128.0, P.y) * (1.0 - smoothstep(66.0, 70.0, ax));
  float leg = (1.0 - step(21.5, ax)) * smoothstep(17.0, 20.0, P.y) * (1.0 - smoothstep(96.0, 100.0, P.y));
  float upper = 1.0 - smoothstep(30.0, 55.0, ax); // (the upper arm more than the forearm)
  inflate += lkBuild > 0.0 ? lkBuild * (1.3 * torso + (0.6 + 0.6 * upper) * arm + 0.8 * leg) : lkBuild * (0.5 * torso + 0.35 * arm + 0.45 * leg);
  if (lkTop > 0.5) {
    float reach = lkTop < 1.5 ? 33.0 : lkTop < 2.5 ? 71.0 : lkTop < 3.5 ? 55.0 : 0.0;
    float hem = lkTop > 3.5 ? 96.0 : 91.0;
    inflate += 0.22 * torso + 0.3 * arm * (1.0 - step(reach, ax));
    inflate += lkTop < 3.5 ? 0.85 * smoothstep(hem - 1.0, hem, P.y) * (1.0 - smoothstep(hem + 4.0, hem + 12.0, P.y)) * (1.0 - step(21.0, ax)) : 0.0; // (the hem stands off the belt)
  }
  if (lkBottom > 0.5) inflate += (lkBottom < 1.5 ? 0.85 : lkBottom < 2.5 ? 0.6 : 0.4) * (1.0 - step(21.5, ax)) * smoothstep(15.0, 18.0, P.y) * (1.0 - smoothstep(98.0, 104.0, P.y)) * (1.0 - 0.6 * smoothstep(80.0, 98.0, P.y));
  transformed += normal * inflate;
}`;

// Patch one of the body's or face's materials (paint: false for the outline, which only needs the shape).
export function patchLook(m, U, paint = true) {
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before?.call(m, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLookPos = position; vLookN = normal;' + VERT);
    if (!paint) {
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON);
      return;
    }
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON)
      .replace('#include <map_fragment>', '#include <map_fragment>' + FRAG)
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>' + FINISH)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>' + ROUGH);
  };
  m.customProgramCacheKey = () => (key?.call(m) ?? '') + (paint ? 'look2' : 'look2v');
  m.needsUpdate = true;
}
