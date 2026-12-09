// Dessert, Phase 8 step 4: mud and wet ground. Nothing moves or changes shape; this changes how the ground, the
// lanes and the things standing on them are drawn, from one wetness map of the village:
//   - round each well, where water is drawn and spilled: dark wet sand beyond the paving, its edge ragged, with
//     tongues of spilled water running out further in a few directions; shallow puddles in the wettest ground
//     (flat, smooth, dark: they mirror the sky and catch the sun), the wet sand round them darker and with a
//     soft sheen (less rough), no ripples and no glints;
//   - mud tracks: where a lane reaches a well, two worn, wet tracks run along it from the well, fading over
//     several metres, and the lane is damp between them;
//   - damp at the foot of things: a darker band up the foot of every wall, well, crate and post, uneven, with a
//     pale tide mark of salts at its top; higher and darker near the wells, strongest on the mud-brick (which
//     wicks), lightest on the stone; the wells' paving and stones wet-dark.
// The values are design choices (estimated, not measured from the drawings).
import * as THREE from 'three';
import * as P from './masterplan.js';
import { WELL_DESIGN } from './publicplan.js';

export const MUD = {
  well: { wet: 2.7, spill: 4.6, tongues: 5, puddles: 0.7 }, // from each well's centre (m); puddles: how wet before water stands
  tracks: { length: 10, reach: 3.5, offset: 0.42, width: 0.32, damp: 0.35 }, // along a lane from a well (m)
  wet: { tint: [0.5, 0.44, 0.38], puddle: 0.35, rough: 0.68, puddleRough: 0.12 }, // albedo factors, roughness
  damp: { height: 0.42, walls: 0.3, mudbrick: 0.6, stone: 0.15, darken: 0.7, salt: 0.12 }, // m; amounts; factors
  texture: 512,
};

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The wells in plan metres: [{ id, x, y, r (stone ring), pave (paving's outer radius) }].
export function wells(scaleName = P.SITE.use) {
  return P.WELLS.map((w) => { const [x, y] = P.toWorld(w.px, P.SCALES[scaleName]); return { id: w.id, x, y, r: w.dia / 2, pave: WELL_DESIGN.paveOut }; });
}

// How wet the ground is at a plan point (0 dry .. 1 standing water), before the shaders' fine noise.
export function wetAt(x, y, W = wells(), M = MUD) {
  let w = 0;
  for (const [k, q] of W.entries()) {
    const dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    if (d > M.well.spill + 1) continue;
    // the wet patch's ragged edge, and tongues of spilled water out to `spill`
    let rag = 0;
    for (let i = 1; i <= 3; i++) rag += Math.sin(a * (i * 2 + 1) + k * 1.7 + i * 2.3) / (i + 1);
    let tongue = 0;
    for (let i = 0; i < M.well.tongues; i++) {
      const at = k * 2.1 + i * ((Math.PI * 2) / M.well.tongues) + Math.sin(i * 7.3 + k) * 0.5, da = Math.atan2(Math.sin(a - at), Math.cos(a - at));
      tongue = Math.max(tongue, Math.exp(-(da * da) / 0.02) * (0.5 + 0.5 * Math.sin(i * 3.1 + k * 5)));
    }
    const edge = M.well.wet * (1 + 0.12 * rag) + (M.well.spill - M.well.wet) * tongue;
    w = Math.max(w, smooth(edge + 0.6, edge - 0.5, d));
  }
  return Math.min(1, w + tracksAt(x, y, W, M));
}

// The mud tracks: along every lane that comes within `reach` of a well.
let _lanes = null;
function lanesNearWells(W, M) {
  if (_lanes) return _lanes;
  _lanes = [];
  for (const lane of P.LANES) for (const path of P.lanePaths(lane)) {
    // the path's length to each point, and where along it it passes closest to each well
    const s = [0];
    for (let i = 1; i < path.length; i++) s.push(s[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    for (const q of W) {
      const c = closest(path, s, q.x, q.y);
      if (c.d < M.tracks.reach) _lanes.push({ path, s, at: c.s, width: Math.max(...lane.width) });
    }
  }
  return _lanes;
}
function closest(path, s, x, y) {
  let best = { d: Infinity, s: 0, side: 0 };
  for (let i = 1; i < path.length; i++) {
    const [ax, ay] = path[i - 1], [bx, by] = path[i], ex = bx - ax, ey = by - ay, L2 = ex * ex + ey * ey || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / L2)), px = ax + ex * t, py = ay + ey * t, d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { d, s: s[i - 1] + t * Math.sqrt(L2), side: Math.sign(ex * (y - ay) - ey * (x - ax)) * d };
  }
  return best;
}
function tracksAt(x, y, W, M) {
  let w = 0;
  for (const L of lanesNearWells(W, M)) {
    const c = closest(L.path, L.s, x, y);
    if (c.d > L.width / 2 + 0.3) continue;
    const along = Math.abs(c.s - L.at), fade = Math.max(0, 1 - along / M.tracks.length) ** 0.8;
    if (fade <= 0) continue;
    const off = Math.abs(Math.abs(c.side) - M.tracks.offset), track = smooth(M.tracks.width, M.tracks.width * 0.3, off);
    w = Math.max(w, fade * (M.tracks.damp + (0.85 - M.tracks.damp) * track) * smooth(L.width / 2 + 0.3, L.width / 2 - 0.2, c.d));
  }
  return w;
}

// The wetness map: a texture over the site, box [x0, z0, 1/size] (three.js x, z).
export function wetTexture(terrain, W = wells(), M = MUD) {
  const R = Math.ceil(Math.max(...terrain.outline.map(([x, y]) => Math.hypot(x, y)))) + 1, S = M.texture, data = new Uint8Array(S * S);
  const near = M.tracks.length + M.tracks.reach + 3;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = -R + ((i + 0.5) / S) * 2 * R, y = -(-R + ((j + 0.5) / S) * 2 * R);
    if (W.every((q) => Math.hypot(x - q.x, y - q.y) > near)) continue;
    data[j * S + i] = Math.round(wetAt(x, y, W, M) * 255);
  }
  const t = new THREE.DataTexture(data, S, S, THREE.RedFormat, THREE.UnsignedByteType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  t.userData.box = [-R, -R, 1 / (2 * R)];
  return t;
}

// ---- The shaders (added to sand.js's: they use its noise, and set its sandWetK) ----------------------------------

const PARS = /* glsl */ `
uniform sampler2D uWet;
uniform vec3 uWetBox;
uniform vec4 uWetLook; // puddle albedo, wet roughness, puddle roughness, puddles from
uniform vec3 uWetTint;
`;

// The ground and the lanes (sandMaterial): wet, puddles, sheen.
export function mudGround(mat, wet, M = MUD) {
  const u = {
    uWet: { value: wet }, uWetBox: { value: new THREE.Vector3(...wet.userData.box) },
    uWetLook: { value: new THREE.Vector4(M.wet.puddle, M.wet.rough, M.wet.puddleRough, M.well.puddles) },
    uWetTint: { value: new THREE.Vector3(...M.wet.tint) },
  };
  mat.userData.mud = u;
  const sand = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    sand(sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('// (mud)', /* glsl */ `
float mudRaw = texture2D( uWet, ( vSandW.xz - uWetBox.xy ) * uWetBox.z ).r;
float mudN = sandNoise( vSandW.xz * 1.7 + 4.0 ) * 0.6 + sandNoise( vSandW.xz * 5.3 ) * 0.4;
sandWetK = smoothstep( 0.2, 0.7, mudRaw + ( mudN - 0.5 ) * 0.5 ) * step( 0.004, mudRaw );
float mudPuddle = smoothstep( 0.64, 0.7, sandNoise( vSandW.xz * 0.9 + 2.0 ) * 0.75 + sandNoise( vSandW.xz * 2.6 - 1.0 ) * 0.25 ) * smoothstep( uWetLook.w, 1.0, mudRaw );
diffuseColor.rgb *= mix( vec3( 1.0 ), uWetTint, sandWetK ) * mix( 1.0, uWetLook.x, mudPuddle );`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix( mix( roughnessFactor, uWetLook.y, sandWetK ), uWetLook.z, mudPuddle );`)
      .replace('#include <lights_fragment_begin>', `{ vec3 up = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz ); normal = normalize( mix( normal, up, max( mudPuddle, sandWetK * 0.3 ) ) ); }\n#include <lights_fragment_begin>`);
  };
  mat.customProgramCacheKey = () => `${key}-mud`;
  mat.needsUpdate = true;
  return mat;
}

// Everything standing on the ground (dustMaterial): the damp band and its tide mark. amount: how readily it wicks.
export function mudDamp(mat, wet, amount, M = MUD) {
  const u = {
    uWet: { value: wet }, uWetBox: { value: new THREE.Vector3(...wet.userData.box) },
    uDamp: { value: new THREE.Vector4(M.damp.height, amount, M.damp.darken, M.damp.salt) },
  };
  mat.userData.damp = u;
  const dust = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    dust(sh, r);
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform sampler2D uWet;\nuniform vec3 uWetBox;\nuniform vec4 uDamp;`)
      .replace('// (damp)', /* glsl */ `
float dampK = 0.0;
{
  float wetHere = texture2D( uWet, ( vDustW.xz - uWetBox.xy ) * uWetBox.z ).r;
  float hG = texture2D( uDustHeight, ( vDustW.xz - uDustBox.xy ) * uDustBox.z ).r * uDustBox.w, above = vDustW.y - hG;
  float n = sandNoise( vDustW.xz * 1.3 + vDustW.y * 0.4 + 7.0 ) * 0.7 + sandNoise( vDustW.xz * 4.1 ) * 0.3;
  float top = uDamp.x * ( 0.45 + 0.9 * n ) * ( 0.7 + 1.1 * wetHere );
  float band = ( 1.0 - smoothstep( top * 0.75, top, above ) ) * step( -0.04, above );
  dampK = band * clamp( max( uDamp.y, wetHere * 1.2 ), 0.0, 1.0 );
  diffuseColor.rgb *= mix( 1.0, uDamp.z * ( 1.0 - 0.25 * wetHere ), dampK ); // (darker still where it is wet)
  // the tide mark: salts dried pale along the top of the band
  float mark = smoothstep( top * 0.8, top * 0.97, above ) * ( 1.0 - smoothstep( top * 0.97, top * 1.12, above ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.9, 0.84 ), mark * uDamp.w * clamp( max( uDamp.y, wetHere ) * 1.5, 0.0, 1.0 ) );
}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor *= mix( 1.0, 0.72, dampK );`);
  };
  mat.customProgramCacheKey = () => `${key}-damp`;
  mat.needsUpdate = true;
  return mat;
}

// The ground marks laid over the sand (the wells' beds of packed earth, worn patches and tracks: public.js's
// transparent 'mark' material): wet and darker where the ground under them is.
export function mudMark(mat, wet, M = MUD) {
  const u = { uWet: { value: wet }, uWetBox: { value: new THREE.Vector3(...wet.userData.box) }, uWetTint: { value: new THREE.Vector3(...M.wet.tint) }, uWetRough: { value: M.wet.rough } };
  mat.userData.mud = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMudW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvMudW = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uWet;\nuniform vec3 uWetBox;\nuniform vec3 uWetTint;\nuniform float uWetRough;\nvarying vec2 vMudW;\nfloat mudK = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float raw = texture2D( uWet, ( vMudW - uWetBox.xy ) * uWetBox.z ).r;
  float n = fract( sin( dot( floor( vMudW * 3.0 ), vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
  mudK = smoothstep( 0.2, 0.7, raw + ( n - 0.5 ) * 0.15 ) * step( 0.004, raw );
  diffuseColor.rgb *= mix( vec3( 1.0 ), uWetTint * 0.85, mudK ); // (the beds by the wells: the wettest, most trodden ground)
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, uWetRough, mudK );');
  };
  mat.customProgramCacheKey = () => 'dessert-mark-mud';
  mat.needsUpdate = true;
  return mat;
}

// Wets the village (index.js calls it after the sand). parts: { root, terrain, roads, sand (sandVillage's result),
// finishes: { mudbrick, sandstone, roof } (look.js's materials) }. Returns { wet (the texture), wells }.
export function mudVillage({ root, terrain, roads, sand, finishes = {} }, M = MUD) {
  const W = wells(), wet = wetTexture(terrain, W, M);
  mudGround(terrain.ground.material, wet, M);
  const lane = Object.values(roads?.meshes ?? {}).flat()[0]?.material;
  if (lane?.userData.sand) mudGround(lane, wet, M);
  for (const mat of sand.dusted) {
    const amount = mat === finishes.roof ? 0 : mat === finishes.mudbrick ? M.damp.mudbrick : mat === finishes.sandstone || !mat.vertexColors ? M.damp.stone : M.damp.walls;
    mudDamp(mat, wet, amount, M);
  }
  // the ground marks (transparent, laid flat on the sand) in the market, courts and wells
  const marks = new Set();
  for (const name of ['MARKET', 'COURTYARDS', 'WELLS']) root?.getObjectByName(name)?.traverse((m) => { if (m.isMesh && m.material?.transparent && m.material.isMeshStandardMaterial && !m.material.userData.mud) marks.add(m.material); });
  for (const mat of marks) mudMark(mat, wet, M);
  return { wet, wells: W, marks: [...marks] };
}
