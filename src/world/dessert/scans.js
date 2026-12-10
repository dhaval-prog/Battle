// Dessert: photo-scanned materials. The painted (canvas) textures of the walls, the roofs, the doors, the sand and
// the lanes give way to photographed ones (CC0, from ambientCG: see SCANS.credit), each with its own relief
// (normal map) and roughness, at 1024 px on Balanced and High and 512 px on Low (public/textures/dessert/hi, lo).
// On top of them, worked out where each point is on the building or the ground (no extra draws):
//   - the plaster falls away in patches and the mud brick under it shows (most low down, where the rain splashes
//     and the hands and carts rub; on the weathered mud-brick houses all over), with a darker broken edge;
//   - rain streaks: darker runs down from the parapets and the tops of the walls, of uneven lengths;
//   - footprints pressed into the ground: thick on the lanes and in front of the doors, a few elsewhere.
// (The grime by the doors, the sand line along the foot of the walls and the damp band are the earlier phases'.)
// The values are design choices (estimated, not measured from the drawings).
import * as THREE from 'three';

const SCANS_LANE_TILE = 3; // m: one copy of the lanes' photograph
export const SCANS = {
  path: '/textures/dessert',
  // which photographed set each material takes, and how many metres one copy of it covers
  sets: {
    plaster: { file: 'plaster', tile: 2.5, tint: [1.08, 0.97, 0.8] },
    roof: { file: 'plaster', tile: 3, tint: [1.04, 0.93, 0.77] },
    mudbrick: { file: 'plaster', tile: 2.5, tint: [1.05, 0.92, 0.74] },
    sandstone: { file: 'sandstone', tile: 2.5, tint: [1.22, 1.12, 0.98] },
    wood: { file: 'wood', tile: 1.1, tint: [0.9, 0.86, 0.8] },
    sand: { file: 'sand', tint: [1.04, 1.02, 1.0] },
    earth: { file: 'earth', tint: [1.66, 1.46, 1.18] },
  },
  // the mud brick under the plaster: its own set, a copy every `scale` of the plaster's (courses about 0.13 m)
  brick: { file: 'mudbrick', scale: 1.7, tint: [0.92, 0.8, 0.64] },
  // how much plaster is gone: [threshold (lower: more gone), extra low down (within `low` m of the floor)];
  // the edge: how wide (in noise units) and how much darker
  fallen: { plaster: [0.74, 0.34], mudbrick: [0.56, 0.3], low: 1.4, edge: 0.06, edgeDark: 0.32 },
  // rain streaks: how dark, how long at most (m), how many runs a metre of wall
  streaks: { dark: 0.3, long: 2.4, perMetre: 2.2 },
  // footprints: one in each cell (m), this share of cells with one, how deep (relief strength), and how many
  // more on the lanes (all over) than on the open ground (only where it is worn, at the doors)
  steps: { cell: 0.42, share: 0.55, depth: 0.9, lane: 0.5, far: 18 },
  credit: 'Photo-scanned materials from ambientCG.com (CC0): Plaster007, Bricks044, Bricks091, Ground093A, Ground104, Planks039.',
};

// One photographed set: { map, normalMap, roughnessMap } (sRGB colour, linear relief and roughness) and `ready`, a
// promise kept once all three are in (they load in the background; until then the material keeps what it had: an
// empty relief map would turn the lighting black). quality: 'hi' | 'lo'.
const _sets = {};
export function scanSet(file, quality = 'hi', S = SCANS) {
  const key = `${quality}/${file}`;
  if (_sets[key]) return _sets[key];
  const loader = new THREE.TextureLoader();
  const tex = (kind, srgb) => new Promise((ok, fail) => loader.load(`${S.path}/${quality}/${file}_${kind}.jpg`, (t) => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    ok(t);
  }, undefined, fail));
  const set = (_sets[key] = {});
  set.ready = Promise.all([tex('color', true), tex('normal', false), tex('rough', false)]).then(([map, normalMap, roughnessMap]) => Object.assign(set, { map, normalMap, roughnessMap }));
  return set;
}

// Puts a set on a material: its colour, relief and roughness (the painted texture and the bump taken from it go).
function wear(mat, set, tint) {
  mat.map = set.map;
  mat.normalMap = set.normalMap;
  mat.normalScale = new THREE.Vector2(1, 1);
  mat.roughnessMap = set.roughnessMap;
  mat.roughness = 1;
  mat.bumpMap = null;
  if (tint) mat.color.setRGB(...tint);
  mat.needsUpdate = true;
}

const NOISE3 = /* glsl */ `
float scanHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float scanNoise( vec3 x ) {
  vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( scanHash( i ), scanHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( scanHash( i + vec3( 0, 1, 0 ) ), scanHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( scanHash( i + vec3( 0, 0, 1 ) ), scanHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( scanHash( i + vec3( 0, 1, 1 ) ), scanHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
float scanHash2( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
`;

// The walls (plaster, mud brick, sandstone): the fallen plaster with the brick under it, and the rain streaks.
// Their geometry carries scanWall (m above the floor, m below the top of the wall: buildings.js); where it is
// missing (0, 0) only the photograph is drawn. fallen: the material's [threshold, low] (null: no brick shows).
function weatherWalls(mat, brick, fallen, S = SCANS) {
  const F = S.fallen, R = S.streaks;
  const u = {
    uBrick: { value: brick.map ?? null }, uBrickN: { value: brick.normalMap ?? null },
    uFallen: { value: new THREE.Vector4(fallen ? fallen[0] : 9, fallen ? fallen[1] : 0, F.low, F.edge) },
    uBrickLook: { value: new THREE.Vector4(S.brick.scale, ...S.brick.tint) },
    uStreak: { value: new THREE.Vector4(R.dark, R.long, R.perMetre, F.edgeDark) },
  };
  mat.userData.scan = u;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 scanWall;\nvarying vec2 vScanWall;\nvarying vec3 vScanW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvScanWall = scanWall;\nvScanW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uBrick, uBrickN;\nuniform vec4 uFallen, uBrickLook, uStreak;\nvarying vec2 vScanWall;\nvarying vec3 vScanW;\n${NOISE3}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
float scanBrick = 0.0;
#ifdef USE_MAP
{
  float known = step( 0.001, vScanWall.x + vScanWall.y );
  vec3 wq = vScanW;
  // fallen plaster: patches (two scales of noise over the wall), many more low down
  float f = scanNoise( wq * 1.15 ) * 0.62 + scanNoise( wq * 3.4 + 7.0 ) * 0.28 + scanNoise( wq * 9.0 - 3.0 ) * 0.1;
  float low = 1.0 - smoothstep( 0.0, uFallen.z, vScanWall.x );
  float g = f + low * uFallen.y;
  scanBrick = smoothstep( uFallen.x, uFallen.x + 0.015, g ) * known;
  float edge = smoothstep( uFallen.x - uFallen.w, uFallen.x, g ) * ( 1.0 - scanBrick ) * known;
  vec3 brick = texture2D( uBrick, vMapUv * uBrickLook.x ).rgb * uBrickLook.yzw;
  diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - uStreak.w * edge ), brick, scanBrick );
  // rain streaks down from the top: a run in some columns along the wall, each its own length
  float col = vMapUv.x * 2.5 * uStreak.z, ci = floor( col ), cf = fract( col );
  float has = step( 0.45, scanHash2( vec2( ci, 3.0 ) ) );
  float len = uStreak.y * ( 0.25 + 0.75 * scanHash2( vec2( ci, 7.0 ) ) );
  float width = 1.0 - smoothstep( 0.18, 0.5, abs( cf - 0.5 + 0.12 * sin( vScanWall.y * 3.0 + ci ) ) );
  float run = ( 1.0 - smoothstep( len * 0.4, len, vScanWall.y ) ) * smoothstep( 0.0, 0.08, vScanWall.y );
  float streak = has * width * run * known * ( 0.6 + 0.4 * scanNoise( vec3( col * 3.0, vScanWall.y * 4.0, 1.0 ) ) );
  diffuseColor.rgb *= 1.0 - uStreak.x * streak;
}
#endif`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
#ifdef USE_NORMALMAP_TANGENTSPACE
if ( scanBrick > 0.001 ) {
  vec3 bN = texture2D( uBrickN, vMapUv * uBrickLook.x ).xyz * 2.0 - 1.0;
  bN.xy *= normalScale;
  normal = normalize( mix( normal, normalize( tbn * bN ), scanBrick ) );
}
#endif`);
  };
  mat.customProgramCacheKey = () => `${key}-scan`;
  mat.needsUpdate = true;
}

// The lanes' own UVs run across the whole width and along in 4 m steps (for the painted worn tracks): a photograph
// would stretch, so it is laid square on the ground instead, a copy every SCANS.laneTile metres.
const LANE_UV = `
#ifdef USE_MAP
vMapUv = vStepW.xz / ${SCANS_LANE_TILE.toFixed(1)};
#endif
#ifdef USE_NORMALMAP
vNormalMapUv = vStepW.xz / ${SCANS_LANE_TILE.toFixed(1)};
#endif
#ifdef USE_ROUGHNESSMAP
vRoughnessMapUv = vStepW.xz / ${SCANS_LANE_TILE.toFixed(1)};
#endif`;

// The ground (the sand) and the lanes: footprints pressed in, on the lanes all over, on the sand where it is worn
// in front of the doors (attribute scanWorn, 0..1: look.js), fading out with distance.
function footprints(mat, lane, S = SCANS) {
  const T = S.steps;
  const u = { uSteps: { value: new THREE.Vector4(T.cell, T.share, T.depth, lane ? T.lane : 0) }, uStepsFar: { value: T.far } };
  mat.userData.steps = u;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${lane ? '' : 'attribute float scanWorn;'}\nvarying float vScanWorn;\nvarying vec3 vStepW;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvScanWorn = ${lane ? '0.0' : 'scanWorn'};\nvStepW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;${lane ? LANE_UV : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uSteps;\nuniform float uStepsFar;\nvarying float vScanWorn;\nvarying vec3 vStepW;\n${NOISE3}
// a footprint's depth (0..1) at p: one in each cell, a heel and a ball (two ovals), turned any way
float stepDepth( vec2 p ) {
  vec2 c = floor( p / uSteps.x ), f = p / uSteps.x - c - 0.5;
  if ( scanHash2( c ) > uSteps.y ) return 0.0;
  float a = scanHash2( c + 3.1 ) * 6.2832, cs = cos( a ), sn = sin( a );
  vec2 q = mat2( cs, -sn, sn, cs ) * ( f - ( vec2( scanHash2( c + 1.3 ), scanHash2( c + 2.7 ) ) - 0.5 ) * 0.3 ) * uSteps.x;
  vec2 ball = ( q - vec2( 0.0, 0.055 ) ) / vec2( 0.048, 0.065 ), heel = ( q + vec2( 0.0, 0.085 ) ) / vec2( 0.04, 0.045 );
  return max( 1.0 - smoothstep( 0.55, 1.0, length( ball ) ), 1.0 - smoothstep( 0.55, 1.0, length( heel ) ) );
}`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
{
  float many = max( uSteps.w, vScanWorn );
  float near = 1.0 - smoothstep( uStepsFar * 0.6, uStepsFar, length( vViewPosition ) );
  if ( many * near > 0.01 ) {
    vec2 p = vStepW.xz;
    float e = 0.01, d0 = stepDepth( p );
    vec2 gr = vec2( stepDepth( p + vec2( e, 0.0 ) ) - d0, stepDepth( p + vec2( 0.0, e ) ) - d0 ) / e;
    // (pressed in: the slope the other way round to a bump; only some of them, where the ground is walked)
    float k = uSteps.z * 0.05 * near * smoothstep( 0.0, 0.6, many * ( 0.6 + 0.8 * scanNoise( vec3( p * 0.35, 2.0 ) ) ) - 0.25 );
    normal = normalize( normal + ( viewMatrix * vec4( gr.x * k, 0.0, gr.y * k, 0.0 ) ).xyz );
    diffuseColor.rgb *= 1.0 - 0.07 * d0 * k / max( uSteps.z * 0.05, 1e-4 );
  }
}`);
  };
  mat.customProgramCacheKey = () => `${key}-steps`;
  mat.needsUpdate = true;
}

// Dresses the village in the photographed sets. M: look.js's palette ({ plaster, sandstone, mudbrick, roof,
// agedWood }), base: buildings.js's materials (its wood and shutters), ground and lane: the terrain's and the lanes'
// materials. quality 'hi' | 'lo'. Outside a browser (the tests) nothing is loaded and only the plan is returned.
export function scanVillage({ M, base, ground, lane }, { quality = 'hi', S = SCANS } = {}) {
  const plan = { plaster: M.plaster, roof: M.roof, mudbrick: M.mudbrick, sandstone: M.sandstone, wood: M.agedWood, sand: ground, earth: lane };
  if (typeof document === 'undefined') return { plan, quality, loaded: false, ready: Promise.resolve() };
  const set = (k) => scanSet(S.sets[k].file, quality, S);
  const brick = scanSet(S.brick.file, quality, S);
  // each material changes over once its sets are in (the walls with the brick under them, the ground with its
  // footprints), all at once
  const jobs = [];
  const when = (sets, fn) => jobs.push(Promise.all(sets.map((x) => x.ready)).then(fn));
  for (const [k, mat] of Object.entries(plan)) if (mat) {
    const walls = k === 'plaster' || k === 'mudbrick' || k === 'sandstone';
    when(walls ? [set(k), brick] : [set(k)], () => {
      wear(mat, set(k), S.sets[k].tint);
      if (walls) weatherWalls(mat, brick, k === 'sandstone' ? null : S.fallen[k], S);
      if (k === 'sand' || k === 'earth') footprints(mat, k === 'earth', S);
    });
  }
  for (const m of [base.wood?.mat, base.shutter?.mat]) if (m) when([set('wood')], () => { const w = set('wood'); Object.assign(m, { map: w.map, normalMap: w.normalMap, roughnessMap: w.roughnessMap, roughness: 1, bumpMap: null }); m.needsUpdate = true; });
  const ready = Promise.all(jobs).catch((e) => console.warn('dessert textures', e));
  return { plan, quality, loaded: true, ready };
}
