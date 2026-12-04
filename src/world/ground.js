// Realistic ground: sharp, repeating photo textures (CC0, Poly Haven) laid over the land in metres.
//  - The field: grass, with a slow light/dark variation so the repeat doesn't show.
//  - The forest floor: pine needles, sandy road (with wheel ruts down it), stony earth on steep banks and
//    grass where the old aerial photo is green; the photo itself tints them, so its patches stay. Darker under
//    the trees, and the same grass as the field over its last metres, so the two meet without a seam.
// Low graphics (lite): 512 colour maps, no bump maps, one sample per texture. Medium (single): full maps and
// bump maps, one sample per texture. High: two scales mixed. All of them KTX2 (tools/ktx2.mjs).
import * as THREE from 'three';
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
  const aniso = renderer ? Math.min(lite ? 8 : 16, renderer.capabilities.getMaxAnisotropy()) : 4;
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
  vec3 gDet(sampler2D t, vec2 uv) {
    ${!two ? 'return texture2D(t, uv).rgb;' : 'return mix(texture2D(t, uv).rgb, texture2D(t, uv * 0.29 + vec2(0.37, 0.71)).rgb, 0.3);'}
  }
  // The field's grass at a ground point: the photo with a slow, wide variation in brightness and hue.
  vec3 gField(vec2 p) {
    vec3 c = gDet(gGrass, p / ${SETS.grass.tile.toFixed(1)});
    float v = dot(texture2D(gGrass, p / 41.0 + 0.13).rgb, vec3(0.33));
    float w = dot(texture2D(gGrass, p / 97.0 + 0.61).rgb, vec3(0.33));
    return c * vec3(0.45, 0.85, 0.5) * (0.7 + v * 1.2) * mix(vec3(1.06, 0.97, 1.1), vec3(0.94, 1.03, 0.9), clamp(w * 4.0 - 0.5, 0.0, 1.0));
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
    gN.xy *= 0.9;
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
    bind(shader, t, { gSplat: { value: t.splat }, gHalf: { value: new THREE.Vector2(...half) }, gMid: { value: new THREE.Vector2(...mid) } });
    shader.vertexShader = VERT(shader.vertexShader);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + COMMON(lite, t.two) + '\nuniform sampler2D gSplat;\nuniform vec2 gHalf;\nuniform vec2 gMid;')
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
        vec3 gD = gDet(gNeedles, gWPos.xz / ${SETS.needles.tile.toFixed(2)});
        vec3 gA = ${v3(SETS.needles.avg)};
        gD = mix(gD, gDet(gGrass, gWPos.xz / ${SETS.grass.tile.toFixed(2)}), wGrass); gA = mix(gA, ${v3(SETS.grass.avg)}, wGrass);
        gD = mix(gD, gDet(gStony, gWPos.xz / ${SETS.stony.tile.toFixed(2)}), wRock); gA = mix(gA, ${v3(SETS.stony.avg)}, wRock);
        gD = mix(gD, gDet(gSand, gWPos.xz / ${SETS.sand.tile.toFixed(2)}), wRoad); gA = mix(gA, ${v3(SETS.sand.avg)}, wRoad);
        // The aerial photo's colour with the detail's grain, plus some of the detail's own colour.
        vec3 gC = mix(gMacro * gD / gA, gD * mix(1.0, 1.25, wRoad), 0.18 + 0.5 * wRoad);
        gC = mix(gC, vec3(dot(gC, vec3(0.3, 0.55, 0.15))), 0.22 * (1.0 - wRoad)) * 0.88; // less warm, a touch darker
        // Wheel ruts down the road: darker, packed lines either side of the middle; dry, paler verges.
        float rut = exp(-pow((gRoad - 0.75) / 0.28, 2.0));
        gC *= 1.0 - 0.22 * rut * wRoad;
        gC *= 1.0 + 0.12 * smoothstep(1.4, 2.2, gRoad) * (1.0 - smoothstep(2.2, 3.2, gRoad));
        // Shade under the canopy.
        gC *= 1.0 - 0.32 * clamp(gShade, 0.0, 1.0);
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
  if (map) { map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = Math.min(lite ? 8 : 16, renderer ? renderer.capabilities.getMaxAnisotropy() : 4); map.needsUpdate = true; }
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
