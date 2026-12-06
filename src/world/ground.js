// Stylized (cartoon) ground: clean, saturated colours in big soft patches rather than photos. The photo
// textures (CC0, Poly Haven) are only used, blurred and faint, for a painted grain and for the slow variation.
//  - The field: bright grass, lighter and darker in wide soft patches.
//  - The forest floor: the same grass where the old aerial photo is green and at its edges, an olive floor of
//    needles under the trees (deeper green in their shade), a warm sandy path (wheel ruts, paler verges) and
//    soft grey-violet rock on steep banks; the same grass as the field over its last metres, so no seam.
// Low graphics (lite): 512 colour maps, no bump maps, one sample per texture. Medium (single): full maps and
// bump maps, one sample per texture. High: two scales mixed. All of them KTX2 (tools/ktx2.mjs).
import * as THREE from 'three';
import { foliageTime } from './foliage.js';
import { loadTexture } from '../textures.js';

const DIR = '/textures/ground/';
// Real size of each photo (metres) and its average colour (linear), for tinting by the aerial photo.
const SETS = {
  needles: { tile: 2.0, avg: [0.338, 0.216, 0.131] },
  sand: { tile: 2.0, avg: [0.214, 0.148, 0.096] },
  stony: { tile: 3.15, avg: [0.145, 0.102, 0.057] },
  grass: { tile: 2.0, avg: [0.31, 0.228, 0.1] },
};

let cache = null;
function textures(lite, renderer, single = false) {
  if (cache) return cache;
  const L = new THREE.TextureLoader();
  const aniso = renderer ? Math.min(lite ? 4 : 8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const load = (file, srgb) => {
    const t = loadTexture(DIR + file, renderer);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  cache = { lite, two: !lite && !single, color: {}, normal: {} };
  for (const k of Object.keys(SETS)) {
    cache.color[k] = load(`${k}${lite ? '-512' : ''}.ktx2`, true); // KTX2 (tools/ktx2.mjs), from the .jpg beside it
    if (!lite) cache.normal[k] = load(`${k}-n.ktx2`, false);
  }
  // The forest's mask, laid over its ground with the aerial photo's UVs: R road distance, G tree shade.
  cache.splat = L.load(DIR + 'forest-splat.png');
  cache.splat.flipY = false; // like the glTF photo it lines up with
  return cache;
}

const v3 = (a) => `vec3(${a.map((x) => x.toFixed(3)).join(', ')})`;
// Shared GLSL: a detail sample (two scales mixed on High, so the repeat is hard to see) and the field's grass.
const COMMON = (lite, two = !lite) => /* glsl */`
  uniform sampler2D gNeedles, gSand, gStony, gGrass;
  ${lite ? '' : 'uniform sampler2D gNeedlesN, gSandN, gStonyN, gGrassN;'}
  varying vec3 gWPos;
  varying vec3 gWNor;
  // Palette (linear colours).
  const vec3 G_GRASS = vec3(0.075, 0.30, 0.025), G_GRASS_LIGHT = vec3(0.17, 0.46, 0.035), G_GRASS_DARK = vec3(0.03, 0.15, 0.02);
  const vec3 G_SAND = vec3(0.66, 0.45, 0.20), G_RUT = vec3(0.45, 0.26, 0.11), G_FLOOR = vec3(0.07, 0.20, 0.025), G_ROCK = vec3(0.11, 0.09, 0.075);
  // Slow, wide patches (0..1) and a faint painted grain (about 1), from blurred photo textures.
  float gPatch(vec2 p) {
    float v = dot(texture2D(gGrass, p / 41.0 + 0.13, 4.0).rgb, vec3(1.2)) - 0.15;
    float w = dot(texture2D(gNeedles, p / 97.0 + 0.61, 4.0).rgb, vec3(1.0)) - 0.2;
    return clamp(0.5 + (v - 0.35) * 1.6 + (w - 0.45) * 1.0, 0.0, 1.0);
  }
  float gGrain(sampler2D t, vec2 uv, vec3 avg) { return mix(1.0, dot(texture2D(t, uv, 1.5).rgb, vec3(1.0)) / dot(avg, vec3(1.0)), 0.22); }
  vec3 gDet(sampler2D t, vec2 uv) {
    ${!two ? 'return texture2D(t, uv).rgb;' : 'return mix(texture2D(t, uv).rgb, texture2D(t, uv * 0.29 + vec2(0.37, 0.71)).rgb, 0.3);'}
  }
  // The field's grass at a ground point: bright green, lighter and darker in wide soft patches, a faint grain.
  vec3 gField(vec2 p) {
    float k = gPatch(p);
    vec3 c = mix(G_GRASS * 0.85, G_GRASS_LIGHT, smoothstep(0.25, 0.85, k));
    return c * gGrain(gGrass, p / ${SETS.grass.tile.toFixed(1)}, ${v3(SETS.grass.avg)});
  }
`;
const VERT = (s) => s
  .replace('#include <common>', '#include <common>\nvarying vec3 gWPos;\nvarying vec3 gWNor;')
  .replace('#include <project_vertex>', '#include <project_vertex>\n  gWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\n  gWNor = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);');

function bind(shader, t, extra = {}) {
  for (const k of Object.keys(SETS)) {
    const K = k[0].toUpperCase() + k.slice(1);
    shader.uniforms['g' + K] = { value: t.color[k] };
    if (!t.lite) shader.uniforms['g' + K + 'N'] = { value: t.normal[k] };
  }
  Object.assign(shader.uniforms, extra);
}

// Normal map chunk: the detail bump maps mixed with the same weights as the colours.
const NORMALS = (mix) => /* glsl */`
  {
    mat3 gTbn = getTangentFrame(-vViewPosition, normal, gUv);
    ${mix}
    gN.xy *= 0.3; // (soft: a cartoon ground is smooth)
    normal = normalize(gTbn * gN);
  }
`;

// The field (a flat plane at y 0).
export function fieldMaterial({ lite, single, renderer } = {}) {
  const t = textures(lite, renderer, single);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, normalMap: lite ? null : t.normal.grass });
  m.onBeforeCompile = (shader) => {
    bind(shader, t);
    shader.vertexShader = VERT(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON(lite, t.two))
      .replace('#include <map_fragment>', 'vec2 gUv = gWPos.xz / 2.0;\ndiffuseColor.rgb *= gField(gWPos.xz);')
      .replace('#include <normal_fragment_maps>', lite ? '' : NORMALS('vec3 gN = texture2D(gGrassN, gUv).xyz * 2.0 - 1.0;'));
  };
  m.customProgramCacheKey = () => 'field' + (lite ? '-lite' : t.two ? '' : '-single');
  return m;
}

// The forest's ground: `old` is its material from the model (its map: the aerial photo); half: [x, z] half size
// and mid: [x, z] middle, in world metres.
export function forestGroundMaterial(old, { lite, single, renderer, half, mid }) {
  const t = textures(lite, renderer, single);
  const m = new THREE.MeshStandardMaterial({ map: old.map, roughness: 1, normalMap: lite ? null : t.normal.needles });
  m.name = 'forest ground';
  if (typeof location !== 'undefined' && location.search.includes('gdebug')) m.defines = { GDEBUG: '' };
  m.onBeforeCompile = (shader) => {
    bind(shader, t, { gSplat: { value: t.splat }, gHalf: { value: new THREE.Vector2(...half) }, gMid: { value: new THREE.Vector2(...mid) }, gTime: foliageTime });
    shader.vertexShader = VERT(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON(lite, t.two) + '\nuniform sampler2D gSplat;\nuniform vec2 gHalf;\nuniform vec2 gMid;\nuniform float gTime;')
      .replace('#include <map_fragment>', /* glsl */`
        vec3 gMacro = texture2D(map, vMapUv).rgb;
        vec4 gSp = texture2D(gSplat, vMapUv);
        float gRoad = gSp.r * 12.0;       // metres from the middle of the road
        float gShade = gSp.g;             // under the trees
        vec2 gUv = gWPos.xz / 2.0;
        // Where each surface goes.
        float wRoad = 1.0 - smoothstep(1.7, 2.8, gRoad);
        float wRock = smoothstep(0.16, 0.36, 1.0 - gWNor.y) * (1.0 - wRoad);
        float wGrass = clamp((gMacro.g - max(gMacro.r * 0.92, gMacro.b * 1.25)) * 40.0, 0.0, 1.0) * (1.0 - wRoad) * (1.0 - 0.6 * gShade);
        vec2 gL = gWPos.xz - gMid;
        float gEdge = min(gHalf.x - abs(gL.x), gHalf.y - abs(gL.y));
        float wEdge = 1.0 - smoothstep(0.5, 7.0, gEdge);
        // Cartoon colours for each surface, in soft patches, with a faint grain from its photo.
        vec2 gP = gWPos.xz;
        float gK = gPatch(gP);
        vec3 gC = mix(G_FLOOR * 0.8, G_FLOOR * 1.2 + vec3(0.03, 0.03, 0.0), gK) * gGrain(gNeedles, gP / ${SETS.needles.tile.toFixed(2)}, ${v3(SETS.needles.avg)});
        gC = mix(gC, mix(G_GRASS * 0.85, G_GRASS_LIGHT, smoothstep(0.25, 0.85, gK)) * gGrain(gGrass, gP / ${SETS.grass.tile.toFixed(2)}, ${v3(SETS.grass.avg)}), wGrass);
        gC = mix(gC, G_ROCK * (0.9 + 0.2 * gK) * gGrain(gStony, gP / ${SETS.stony.tile.toFixed(2)}, ${v3(SETS.stony.avg)}), wRock);
        // The path: warm sand, darker packed ruts either side of the middle, paler verges.
        float rut = exp(-pow((gRoad - 0.75) / 0.28, 2.0));
        vec3 gS = mix(G_SAND, G_RUT, 0.55 * rut) * (1.0 + 0.12 * smoothstep(1.4, 2.2, gRoad) * (1.0 - smoothstep(2.2, 3.2, gRoad)));
        gC = mix(gC, gS * gGrain(gSand, gP / ${SETS.sand.tile.toFixed(2)}, ${v3(SETS.sand.avg)}), wRoad);
        // Shade under the canopy: deeper and greener, not just darker.
        gC = mix(gC, gC * 0.55 + G_GRASS_DARK * 0.25, 0.75 * clamp(gShade, 0.0, 1.0) * (1.0 - wRoad));
        // Dappled sunlight through the canopy: soft warm patches that drift slowly with the leaves.
        float gDap = smoothstep(0.58, 0.82, gPatch(gP * 11.0 + vec2(gTime * 0.5, gTime * 0.3)) * 0.6 + gPatch(gP * 19.0 - vec2(gTime * 0.7, 0.0)) * 0.4);
        gC *= 1.0 + vec3(0.75, 0.62, 0.3) * gDap * clamp(gShade, 0.0, 1.0) * (1.0 - wRoad);
        // Into the field's grass at the border.
        gC = mix(gC, gField(gWPos.xz), wEdge);
        diffuseColor.rgb *= gC;
        #ifdef GDEBUG
        diffuseColor.rgb = vec3(wRoad, clamp(gShade, 0.0, 1.0), rut * wRoad);
        #endif
      `)
      .replace('#include <normal_fragment_maps>', lite ? '' : NORMALS(`
        vec3 gN = texture2D(gNeedlesN, gWPos.xz / ${SETS.needles.tile.toFixed(2)}).xyz;
        gN = mix(gN, texture2D(gGrassN, gWPos.xz / ${SETS.grass.tile.toFixed(2)}).xyz, max(wGrass, wEdge));
        gN = mix(gN, texture2D(gStonyN, gWPos.xz / ${SETS.stony.tile.toFixed(2)}).xyz, wRock * (1.0 - wEdge));
        gN = mix(gN, texture2D(gSandN, gWPos.xz / ${SETS.sand.tile.toFixed(2)}).xyz, wRoad * (1.0 - wEdge));
        gN = gN * 2.0 - 1.0;`))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(1.0, 0.82, rut * wRoad);');
  };
  m.customProgramCacheKey = () => 'forest-ground' + (lite ? '-lite' : t.two ? '' : '-single');
  return m;
}

// A round patch of ground (the pine wood): its own photo laid in metres, darker under the middle of the trees,
// turning into the field's grass over its last metres so no circle shows. mid: [x, z] its middle; radius in metres.
export function patchGroundMaterial(old, { lite, single, renderer, mid, radius }) {
  const t = textures(lite, renderer, single);
  const map = old.map;
  if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = Math.min(lite ? 4 : 8, renderer ? renderer.capabilities.getMaxAnisotropy() : 4); map.needsUpdate = true; }
  const m = new THREE.MeshStandardMaterial({ map, roughness: 1, normalMap: lite ? null : t.normal.grass });
  m.name = 'pine ground';
  m.onBeforeCompile = (shader) => {
    bind(shader, t, { gMid: { value: new THREE.Vector2(...mid) }, gRad: { value: radius } });
    shader.vertexShader = VERT(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON(lite, t.two) + '\nuniform vec2 gMid;\nuniform float gRad;')
      .replace('#include <map_fragment>', /* glsl */`
        vec2 gUv = gWPos.xz / 2.0;
        float gR = length(gWPos.xz - gMid);
        float wEdge = smoothstep(gRad - 9.0, gRad - 0.5, gR);
        // Its own photo every 3.5 m (mixed with a larger copy so the repeat hides), a touch darker and browner
        // in the middle of the wood.
        vec3 gC = mix(texture2D(map, gWPos.xz / 3.5).rgb, texture2D(map, gWPos.xz / 11.0 + 0.3).rgb, 0.35);
        gC *= mix(vec3(0.78, 0.74, 0.7), vec3(1.0), smoothstep(0.0, gRad * 0.8, gR));
        float v = dot(texture2D(gGrass, gWPos.xz / 41.0 + 0.13).rgb, vec3(0.33));
        gC *= 0.75 + v * 0.9;
        diffuseColor.rgb *= mix(gC, gField(gWPos.xz), wEdge);
      `)
      .replace('#include <normal_fragment_maps>', lite ? '' : NORMALS('vec3 gN = texture2D(gGrassN, gUv).xyz * 2.0 - 1.0;'));
  };
  m.customProgramCacheKey = () => 'pine-ground' + (lite ? '-lite' : t.two ? '' : '-single');
  return m;
}

// Verdant Ridge's terrain (world/ridge/terrain.js): the field's grass everywhere, with what the map's mask
// paints on it (R asphalt, G dirt road, B gravel, A road paint), sand and wet mud along the river, rock on
// steep slopes and high on the mountains. mask: { texture, x0, z0, w, d } (world metres it covers).
export function terrainMaterial({ lite, single, renderer, mask, water = -0.45 }) {
  const t = textures(lite, renderer, single);
  const m = new THREE.MeshStandardMaterial({ roughness: 1, normalMap: lite ? null : t.normal.grass, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
  m.name = 'ridge terrain';
  m.onBeforeCompile = (shader) => {
    bind(shader, t, { gMask: { value: mask.texture }, gMaskBox: { value: new THREE.Vector4(mask.x0, mask.z0, mask.w, mask.d) }, gWater: { value: water } });
    shader.vertexShader = VERT(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON(lite, t.two) + '\nuniform sampler2D gMask;\nuniform vec4 gMaskBox;\nuniform float gWater;')
      .replace('#include <map_fragment>', /* glsl */`
        vec2 gP = gWPos.xz;
        vec2 gUv = gP / 2.0;
        vec4 gM = texture2D(gMask, (gP - gMaskBox.xy) / gMaskBox.zw);
        float gK = gPatch(gP);
        vec3 gC = gField(gP);
        // Meadow variety: warmer, yellower grass on the open hills; flowers' tint in soft spots.
        float gWarm = smoothstep(0.55, 0.9, gPatch(gP * 0.37 + 17.0));
        gC = mix(gC, gC * vec3(1.25, 1.12, 0.6), 0.45 * gWarm);
        // Steep: rock. High on the mountains: rock showing through.
        float wRock = smoothstep(0.2, 0.42, 1.0 - gWNor.y) + smoothstep(14.0, 26.0, gWPos.y) * 0.6 * smoothstep(0.35, 0.7, gK);
        wRock = clamp(wRock, 0.0, 1.0) * (1.0 - gM.r);
        gC = mix(gC, mix(G_ROCK * 1.9, vec3(0.32, 0.29, 0.30), gK) * gGrain(gStony, gP / ${SETS.stony.tile.toFixed(2)}, ${v3(SETS.stony.avg)}), wRock);
        // River banks: sand, darker and wetter towards the water.
        // (The mask paints the banks into G, as dirt; here they get darker and wetter towards the water.)
        float wSand = gM.g * (1.0 - smoothstep(gWater + 0.4, gWater + 1.2, gWPos.y));
        float gWet = 1.0 - smoothstep(gWater - 0.1, gWater + 0.35, gWPos.y);
        // Gravel (quarry, base): pale grey-beige, stony grain.
        gC = mix(gC, mix(vec3(0.12, 0.11, 0.095), vec3(0.2, 0.185, 0.16), gK) * gGrain(gStony, gP / ${SETS.stony.tile.toFixed(2)}, ${v3(SETS.stony.avg)}), gM.b);
        // Dirt roads: warm sand with darker ruts (the forest road's look).
        gC = mix(gC, mix(G_SAND, G_RUT, 0.35 + 0.3 * gK) * gGrain(gSand, gP / ${SETS.sand.tile.toFixed(2)}, ${v3(SETS.sand.avg)}), gM.g);
        gC = mix(gC, gC * vec3(0.55, 0.5, 0.45), gWet * 0.8);
        // Asphalt: dark blue-grey, a fine grain, and its painted lines.
        vec3 gAsph = vec3(0.045, 0.05, 0.058) * (0.85 + 0.3 * gK) * gGrain(gStony, gP / 1.3, ${v3(SETS.stony.avg)});
        gC = mix(gC, gAsph, gM.r);
        gC = mix(gC, vec3(0.85, 0.78, 0.45), gM.a * gM.r);
        diffuseColor.rgb *= gC;
      `)
      .replace('#include <normal_fragment_maps>', lite ? '' : NORMALS(`
        vec3 gN = texture2D(gGrassN, gUv).xyz;
        gN = mix(gN, texture2D(gStonyN, gP / ${SETS.stony.tile.toFixed(2)}).xyz, max(wRock, gM.b));
        gN = mix(gN, texture2D(gSandN, gP / ${SETS.sand.tile.toFixed(2)}).xyz, max(gM.g, wSand));
        gN = mix(gN, vec3(0.5, 0.5, 1.0), gM.r * 0.7);
        gN = gN * 2.0 - 1.0;`))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(1.0, 0.55, gWet * 0.8) * mix(1.0, 0.85, gM.r);');
  };
  m.customProgramCacheKey = () => 'ridge-terrain' + (lite ? '-lite' : t.two ? '' : '-single');
  return m;
}
