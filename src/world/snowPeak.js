// The snow mountains in the middle of the room: a broad snow spire with a lower shoulder peak, a long snowy
// ridge (posts and a rope along one side) that climbs from its foot to a flat ledge high on its side, a zip-line
// from the ledge down to the cliff, a low saddle across the lane between them up onto the cliff's top, a frozen
// pond at the cliff's foot, and beside it a flat-topped rock cliff of tall broken columns with rock steps up to an arena on top.
//
// What they're made of:
//  - the rock: a rounded, lumpy, cracked shape (noise), its own colour streaked and darkened in the cracks, and
//    the picture public/textures/rock.jpg (tools/pack-rock.py) laid on from three sides (it has no seams to hide)
//    as both shade and bumps;
//  - the snow: wherever the surface faces up (and a little past, where the noise lets it cling), thicker on the
//    flats, its shadows cool blue and its sunlit parts glinting as you move;
//  - icicles under the cliff's overhang, snowy pines in clumps, drifts round the feet, snow falling over both
//    and blown off the peak's tip.
// Each kind is one draw (the rock merged into one mesh, the pines into three), and what stops you is a second,
// plainer copy of each shape (never drawn), added to world/solids.js: slopes steeper than about 53° are walls
// (solids.js kind), so the peak is climbed by its ridge and the cliff by its steps.
//
//   const snow = await buildSnowPeaks({ scene, solids, at: (x, z) => [gameX, gameZ], floorAt, quality });
//   snow.update(dt);             (the falling and blown snow)
//   snow.boxes                   (their feet, kept clear of: main.js roomFree)
//   snow.spots                   (loot box spots on top: [x, z, y])
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { breathe } from '../breathe.js';
import { lodMaterial } from './cull.js';

// Where and how big (positions in the room's own metres, sizes in game metres: the characters' size).
export const SNOW_PEAKS = {
  pineTemplates: 6, // the live pines drawn from this many template pines (instanced)
  pineLod: [35, 45], // m: handed over to their impostors between
  // A broad spire with a lower shoulder peak beside it (`shoulder`: its middle from the spire's, its radius and
  // height), the rock in layers (`strata`: a layer's height) and a walkable ridge up to a ledge on its side.
  peak: { room: [-0.448, 0.041], R: 12.4, H: 26, profile: [2.4, 1.5], cap: 0.85, ledge: 2.6, strata: 2.4, shoulder: { at: [-9, -2.5], R: 9, H: 18 },
    ridge: { dir: 2.04, L: 22, H: 11, W: 6.5, flat: 8.5 } },
  // The cliff, off towards the right-hand corner (an open lane between the two), and the saddle: a low snowy
  // hump from the peak's foot across the lane that rises onto the cliff's top from its left side (`saddle`:
  // where it starts, from the cliff's middle, its lowest crest and its half width).
  cliff: { room: [0.448, 0.204], H: 5, top: 5.3, saddle: { from: [-14, -2], low: 1.8, W: 5 } },
  // A zip-line from the peak's ledge down onto the cliff's top (its end there from the cliff's middle).
  zip: { end: [-3.0, -0.6], tower: 3.0, post: 2.2 },
};

// --- noise (the same everywhere: the drawn shapes and the collision ones come out alike) ---
const hs = (x, y, z) => { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); };
function vn(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = (t) => t * t * (3 - 2 * t);
  const u = f(x - xi), v = f(y - yi), w = f(z - zi);
  let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) r += hs(xi + a, yi + b, zi + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return r;
}
const fbm = (x, y, z, o = 5) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += vn(x * f, y * f, z * f) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; };
function ridged(x, y, z, o = 5) { let s = 0, a = 0.5, f = 1, n = 0, w = 1; for (let i = 0; i < o; i++) { let v = 1 - Math.abs(vn(x * f, y * f, z * f) * 2 - 1); v *= v * w; w = Math.min(1, v * 2); s += v * a; n += a; a *= 0.5; f *= 2.1; } return s / n; }
const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const rnd = (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();

// An indexed copy (shared corners), so the normals come out smooth and the bumps don't split the faces apart.
function weld(geo) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const p = geo.attributes.position, map = new Map(), pos = [], idx = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
    let j = map.get(k);
    if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); }
    idx.push(j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

const SNOW_C = new THREE.Color(0xf4f7fb), SNOW_B = new THREE.Color(0xd3deee);
// Snow settles where the surface faces up: those corners are pushed up (its depth) and whitened (attribute
// `snow`, 0 to 1, for the shader); the rest is rock, streaked and dark in its cracks. `o`: the shape's place, so
// the noise follows the world. (Without `deep` the snow isn't heaped: the collision copies.)
function snowAndRock(geo, o, { snowT = 0.42, deep = 0.18, rock = 0x8a93a3, rockD = 0x262b34, streak = 1, crackK = 1, strata = 0, base = 0 } = {}) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, snow = new Float32Array(p.count), col = new Float32Array(p.count * 3);
  const c = new THREE.Color(), R1 = new THREE.Color(rock), R2 = new THREE.Color(rockD), s0 = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + o.x, y = p.getY(i) + o.y, z = p.getZ(i) + o.z, ny = n.getY(i);
    const k = fbm(x * 1.7, y * 1.7, z * 1.7, 4);
    const s = sst(snowT, snowT + 0.22, ny + (k - 0.5) * 0.5);
    const crack = Math.pow(ridged(x * 1.1, y * (0.35 * streak + 1 - streak), z * 1.1, 4), 2.2) * 1.3 * crackK;
    const st = fbm(x * 4, y * 0.5, z * 4, 3);
    // Layers of rock (strata): bands across the face, a little wavy, alternately pale and dark.
    const band = strata ? Math.sin(((y - base) / strata + (fbm(x * 0.2, 5, z * 0.2) - 0.5) * 0.8) * Math.PI * 2) : 0;
    c.copy(R1).lerp(R2, Math.min(1, Math.max(0, crack * 0.9 + (st - 0.45) * 0.9 * crackK + (1 - Math.max(ny, 0)) * 0.15 + band * 0.16)));
    c.lerp(SNOW_B, sst(0.2, 0.5, ny) * 0.15);
    c.lerp(s0.copy(SNOW_C).lerp(SNOW_B, (1 - ny) * 0.6 + k * 0.2), s);
    col.set([c.r, c.g, c.b], i * 3); snow[i] = s;
    if (s > 0 && deep) p.setXYZ(i, p.getX(i) + n.getX(i) * s * deep * 0.4, p.getY(i) + s * deep * (0.6 + k), p.getZ(i) + n.getZ(i) * s * deep * 0.4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('snow', new THREE.BufferAttribute(snow, 1));
  geo.computeVertexNormals();
  return geo;
}

// A block of rock: a box with its edges rounded `box` of its smallest half-size, its faces lumped (in steps, like
// broken stone) and cracked. Half-sizes sx, sy, sz; `at` its middle (in the group); turned `yaw`. Returned in the
// group's own coordinates. `per`: corners per metre (the collision copies use few).
function rockBlock(sx, sy, sz, at, yaw, seed, opt = {}, per = 5) {
  const rr = Math.min(sx, sy, sz) * (opt.box ?? 0.3) + 0.05;
  const seg = (s) => Math.max(2, Math.round(s * 2 * per));
  const geo = weld(new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2, seg(sx), seg(sy), seg(sz)));
  const p = geo.attributes.position, lim = new THREE.Vector3(sx - rr, sy - rr, sz - rr), nlim = lim.clone().negate();
  const v = new THREE.Vector3(), inn = new THREE.Vector3(), dir = new THREE.Vector3(), w = new THREE.Vector3();
  const lump = opt.lump ?? 0.5, crack = opt.crack ?? 0.25, fine = per > 1.5 ? 0.16 : 0;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inn.copy(v).clamp(nlim, lim); dir.subVectors(v, inn);
    if (dir.lengthSq() < 1e-8) dir.set(0, 1, 0);
    dir.normalize();
    const q = inn.addScaledVector(dir, rr);
    w.copy(q).add(at);
    const t1 = fbm(w.x * 0.8 + seed, w.y * 0.8, w.z * 0.8);
    const d = (Math.round(t1 * 6) / 6 * 0.6 + t1 * 0.4 - 0.5) * lump + (fine ? (fbm(w.x * 3.2, w.y * 3.2, w.z * 3.2, 3) - 0.5) * fine * (opt.fine ?? 1) : 0)
      - Math.pow(ridged(w.x * 1.1, w.y * 0.35, w.z * 1.1, 4), 3) * crack * 1.4;
    q.addScaledVector(dir, d);
    p.setXYZ(i, q.x, q.y, q.z);
  }
  if (opt.tilt) { geo.rotateX(opt.tilt[0]); geo.rotateZ(opt.tilt[1]); } // (leaning: about its own middle)
  geo.rotateY(yaw); geo.translate(at.x, at.y, at.z);
  return geo;
}

// --- the materials ---
function rockMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rockTex = { value: tex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float snow;\nvarying float vSnow;\nvarying vec3 vWP;\nvarying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSnow = snow; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D rockTex; varying float vSnow; varying vec3 vWP; varying vec3 vWN;
// (three sides, the weights sharp so a steep face takes its own side's picture whole and never a smear of two;
// and at two sizes, the coarse cracks and a finer grain over them for close up)
float triS(vec3 p, vec3 w, float k) { return texture2D(rockTex, p.zy * k).r * w.x + texture2D(rockTex, p.xz * k).r * w.y + texture2D(rockTex, p.xy * k).r * w.z; }
float triH(vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(8.0)); w /= (w.x + w.y + w.z);
  return mix(triS(p, w, 0.32), triS(p + 7.3, w, 1.15), 0.35); }
float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      // the rock's picture on its own colour; the snow where `snow` (and the picture's high spots) say
      .replace('#include <color_fragment>', `#include <color_fragment>
float rh = triH(vWP, vWN); float sn = smoothstep(0.4, 0.6, vSnow + (rh - 0.45) * 0.9); // (a crisp edge where the snow stops, following the rock's grain)
diffuseColor.rgb = mix(diffuseColor.rgb * (0.35 + 1.35 * rh), diffuseColor.rgb, sn);`)
      // its bumps (the picture's dark is deep), on the rock only: the snow lies smooth
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ float hb = rh * (1.0 - sn) * 0.9; vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1);
  vec3 grad = sign(det) * (dFdx(hb) * R1 + dFdy(hb) * R2); normal = normalize(abs(det) * normal - grad * 0.06); }`)
      // snow in shade goes cool blue; in the sun it glints, a few grains at a time as you move
      .replace('#include <opaque_fragment>', `{
  float dl = max(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114)), 0.05);
  float lit = dot(outgoingLight, vec3(0.299, 0.587, 0.114)) / dl;
  outgoingLight = mix(outgoingLight, outgoingLight * vec3(0.78, 0.89, 1.14), sn * (1.0 - smoothstep(0.3, 0.95, lit)));
  vec3 cell = floor(vWP * 26.0); vec3 gd = normalize(vec3(h31(cell), h31(cell + 1.7), h31(cell + 3.1)) - 0.5);
  float gl = pow(max(dot(gd, normalize(cameraPosition - vWP)), 0.0), 60.0) * step(0.55, h31(cell + 5.3));
  outgoingLight += vec3(1.3, 1.3, 1.4) * gl * sn * smoothstep(0.5, 1.0, lit);
}
#include <opaque_fragment>`);
  };
  return m;
}
function softDot(size = 64) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const x = cv.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(cv);
}

// Snowflakes: soft dots sized by distance, but never more than `max` pixels across, and fading out right in
// front of the camera (a flake on the lens would be a blot).
function flakeMaterial(map, size, opacity, color, max) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, uSize: { value: size }, uScale: { value: 400 }, uMax: { value: max }, uOpacity: { value: opacity }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `uniform float uSize, uScale, uMax; varying float vFade;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
        float d = max(-mv.z, 0.01); gl_PointSize = clamp(uSize * uScale / d, 1.0, uMax); vFade = smoothstep(0.6, 2.5, d); }`,
    fragmentShader: `uniform sampler2D map; uniform float uOpacity; uniform vec3 uColor; varying float vFade;
      void main() { float a = texture2D(map, gl_PointCoord).a * uOpacity * vFade; if (a < 0.01) discard; gl_FragColor = vec4(uColor, a); }`,
    transparent: true, depthWrite: false,
  });
}

// --- the peak: heights over a grid round its middle ---
// A steep spire (too steep to climb: its faces are walls) and, running down from a ledge high on its side, a
// long ridge whose rounded crest is gentle enough to walk up: the way to the ledge.
const smax = (a, b, k) => { const h = Math.max(0, Math.min(1, 0.5 + 0.5 * (a - b) / k)); return b + (a - b) * h + k * h * (1 - h); };
function peakShape(P) {
  const { R, H, ridge: S0, ledge, shoulder: SH, strata = 0, profile = [1, 1.25] } = P, dx = Math.cos(S0.dir), dz = Math.sin(S0.dir);
  let S = S0; // (the ridge: its flat top and length set below, once the spire's shape says where the ledge goes)
  const crest = (u) => (u < S.flat ? S.H : S.H * Math.pow(Math.max(0, 1 - (u - S.flat) / (S.L - S.flat)), 1.1));
  // A rock layer's ledge every `strata` metres up (a soft terrace: flatter treads where the snow lies, steeper
  // risers of bare rock), a little of it, so the shape still reads as one peak.
  const terrace = (y) => { if (!strata || y <= 0) return y; const t = y / strata, f = t - Math.floor(t); return THREE.MathUtils.lerp(y, (Math.floor(t) + sst(0.45, 1, f)) * strata, 0.3); };
  function cone(x, z, R0, H0, seed) {
    const a = Math.atan2(z, x), Reff = R0 * (0.8 + 0.3 * fbm(Math.cos(a) * 1.5 + 4 + seed, seed, Math.sin(a) * 1.5));
    // (the profile: [a, b] in (1 - r^a)^b; a over 1 rounds the top off into a dome, with no tip, and keeps the
    // middle and upper part broad; it falls away steeply lower down)
    const r = Math.hypot(x, z) / Reff, base = Math.pow(Math.max(0, 1 - Math.pow(r, profile[0])), profile[1]);
    if (base <= 0) return -1;
    let y = H0 * base * (0.72 + 0.45 * ridged(x * 0.2 + 3 + seed, 0, z * 0.2, 4)) + (fbm(x * 0.6, 3, z * 0.6) - 0.5) * 0.8 * base;
    // (the crown: no point at the top, the summit rounded off at `cap` of the height, a broad snowy dome)
    if (P.cap) { const c = H0 * P.cap, k = 2.2; y = -smax(-y, -c, k); }
    return terrace(y);
  }
  // the spire, and its shoulder: a second, lower peak beside it, the two joined in a smooth notch
  const spire = (x, z) => (SH ? smax(cone(x, z, R, H, 0), cone(x - SH.at[0], z - SH.at[1], SH.R, SH.H, 13), 2.5) : cone(x, z, R, H, 0));
  function ridgeAt(x, z) {
    const u = x * dx + z * dz, v = -x * dz + z * dx;
    if (u < 0 || u > S.L) return -1;
    const t = u / S.L, W = S.W * (0.75 + 0.6 * t) * (0.85 + 0.3 * fbm(u * 0.15, 7, 1));
    const c = 1 - (Math.abs(v) / W) ** 2;
    if (c <= 0) return -1;
    const top = crest(u), rough = (fbm(x * 0.5 + 9, 1, z * 0.5) - 0.5) * 2.2 * (1 - c) + (fbm(x * 1.3, 2, z * 1.3) - 0.5) * 0.35;
    return top * Math.pow(c, 0.55) + rough * Math.min(1, top / 3);
  }
  // The ledge: cut into the spire's face where, along the ridge's line, it has come down to the ledge's height
  // (a shelf with the rock rising behind it); the ridge's crest runs flat out from it, then down to the floor
  // as steeply as it did (S0: flat to `flat`, down by `L`).
  let lu = 0;
  while (lu < R * 1.5 && spire(dx * lu, dz * lu) > S0.H - 0.8) lu += 0.25;
  lu = Math.max(S0.flat - ledge - 1.2, lu + ledge * 0.35);
  const flat = lu + ledge + 1.2;
  S = { ...S0, flat, L: flat + (S0.L - S0.flat) };
  const lx = dx * lu, lz = dz * lu;
  function height(x, z) {
    let y = smax(spire(x, z), ridgeAt(x, z), 1.6);
    const dl = Math.hypot(x - lx, z - lz);
    if (dl < ledge + 1.6) y = THREE.MathUtils.lerp(S.H, y, sst(ledge, ledge + 1.6, dl));
    return y < 0 ? -0.2 : y;
  }
  // the way up: along the crest, foot to ledge (for the posts, the rope and tests)
  const pts = [];
  for (let u = S.L - 0.5; u >= lu; u -= 0.5) pts.push({ x: dx * u, z: dz * u, y: height(dx * u, dz * u), u });
  // (on the ridge's walked crest: along it from its foot to the ledge, and near its middle line)
  const onPath = (x, z) => { const u = x * dx + z * dz, v = -x * dz + z * dx; return u > lu - ledge && u < S.L && Math.abs(v) < 2.2; };
  const reach = Math.max(R * 1.2, S.L + 1, SH ? Math.hypot(...SH.at) + SH.R * 1.15 : 0);
  return { height, pts, end: { x: lx, z: lz }, ledgeY: S.H, reach, dx, dz, lu, onPath, ridge: S, spire };
}
function heightGrid(height, reach, n) {
  const geo = new THREE.PlaneGeometry(reach * 2, reach * 2, n, n);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  // (what's under the floor isn't kept)
  const idx = geo.index.array, keep = [];
  for (let i = 0; i < idx.length; i += 3) if (Math.max(p.getY(idx[i]), p.getY(idx[i + 1]), p.getY(idx[i + 2])) > 0.02) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  geo.setIndex(keep);
  return geo;
}

// The snow lying round a foot: a low drift whose edge thins out into the floor, fading softly (its colour's
// alpha) rather than stopping in a ragged line (drawn only: too low to trip on). `stretch` and `yaw` draw it out
// one way: a drift the wind has blown up against something.
function drift(R, H, seed, at, stretch = 1, yaw = 0) {
  const n = 52, geo = new THREE.PlaneGeometry(R * 2, R * 2, n, n);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position, alpha = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z) / R;
    const edge = 0.68 + 0.3 * fbm(Math.cos(a) * 2 + seed, seed, Math.sin(a) * 2) + (fbm(x * 0.9, 0, z * 0.9) - 0.5) * 0.2;
    const k = sst(edge + 0.04, edge - 0.3, r);
    p.setY(i, H * k * (0.6 + 0.6 * fbm(x * 0.5 + seed, 1, z * 0.5)) + 0.004 + (fbm(x * 3, 2, z * 3) - 0.5) * 0.02 * k);
    alpha[i] = sst(edge + 0.1, edge - 0.12, r) * (0.75 + 0.25 * fbm(x * 1.7, 4, z * 1.7));
  }
  const idx = geo.index.array, keep = [];
  for (let i = 0; i < idx.length; i += 3) if (Math.max(alpha[idx[i]], alpha[idx[i + 1]], alpha[idx[i + 2]]) > 0.002) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  geo.setIndex(keep);
  geo.computeVertexNormals();
  const col = new Float32Array(p.count * 4), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(SNOW_C).lerp(SNOW_B, (1 - geo.attributes.normal.getY(i)) * 3 + fbm(p.getX(i) * 2, 0, p.getZ(i) * 2) * 0.15); col.set([c.r, c.g, c.b, alpha[i]], i * 4); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
  geo.setAttribute('snow', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
  geo.scale(stretch, 1, 1); geo.rotateY(yaw);
  geo.translate(at.x, at.y + 0.01, at.z);
  geo.userData.drift = { x: at.x, z: at.z, R: R * 0.8, stretch, yaw };
  return geo;
}

// A snowy pine: many layers of drooping, ragged boughs (each layer cut into tufts), a cap of snow on each, a
// bare trunk at the foot. Each tree a little different in its green (the boughs' vertex colours).
// (Its parts go into the merged pine meshes: [boughs, snow, trunk] geometries.)
const PINE_GREENS = [0x1d3a2e, 0x22412f, 0x183328, 0x27452f, 0x1f3a33];
const pineTint = (seed) => new THREE.Color(PINE_GREENS[Math.floor(hs(seed, 1, 2) * PINE_GREENS.length)]).multiplyScalar(0.85 + hs(seed, 3, 4) * 0.3);
// (white: its green left out of the boughs' colours, for a template drawn many times, each copy's own green
// its instance colour)
function pine(H, seed, at, out, white = false) {
  const tint = white ? new THREE.Color(1, 1, 1) : pineTint(seed);
  const layer = (r, h, s, y, rot, color) => {
    const g = new THREE.ConeGeometry(r, h, 18, 3, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = (yy + h / 2) / h;
      // tufts: the rim scalloped into points, each drooping at its tip
      const tuft = Math.pow(Math.abs(Math.sin(a * (7 + (s % 3)) + s)), 0.6);
      const jag = 1 + (fbm(Math.cos(a) * 3 + s, s, Math.sin(a) * 3) - 0.5) * 0.6 + (tuft - 0.6) * 0.22 * (1 - t);
      p.setXYZ(i, x * jag, yy - (1 - t) * h * 0.28 * (jag - 0.65), z * jag);
    }
    g.rotateY(rot); g.translate(at.x, at.y + y, at.z);
    if (color) { const c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.35 * (p.getY(i) - at.y - y + h / 2) / h; c.set([color.r * k, color.g * k, color.b * k], i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    return g;
  };
  const trunk = new THREE.CylinderGeometry(H * 0.025, H * 0.04, H * 0.3, 7);
  trunk.translate(at.x, at.y + H * 0.15, at.z); out[2].push(trunk);
  const L = 11;
  for (let k = 0; k < L; k++) {
    const f = k / L, r = H * (0.27 * (1 - f) + 0.03), y = H * (0.16 + f * 0.8), hh = H * 0.16;
    out[0].push(layer(r, hh, seed + k, y, k * 1.3, tint));
    if (k % 2 === 0 || k > L - 4) out[1].push(layer(r * 0.8, hh * 0.42, seed + k + 9, y + hh * 0.2, k * 1.3 + 0.4));
  }
}
// A dead pine: a bare grey trunk, snapped off part way up (a jagged top), with a few broken branch stubs and
// snow along them.
function deadPine(H, seed, at, out) {
  const g = new THREE.CylinderGeometry(H * 0.022, H * 0.045, H, 8, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { if (p.getY(i) > H / 2 - 1e-3) p.setY(i, H / 2 + (hs(i, seed, 1) - 0.5) * H * 0.12); } // (the snapped top)
  g.translate(at.x, at.y + H / 2, at.z); out[2].push(g);
  for (let k = 0; k < 5; k++) {
    const a = hs(seed, k, 7) * Math.PI * 2, y = H * (0.35 + k * 0.12), l = H * (0.12 + hs(k, seed, 3) * 0.12);
    const b = new THREE.CylinderGeometry(H * 0.006, H * 0.012, l, 5);
    b.translate(0, l / 2, 0); b.rotateZ(-1.1 - hs(k, 2, seed) * 0.3); b.rotateY(a); b.translate(at.x, at.y + y, at.z); b.userData.stub = true; out[2].push(b);
  }
}
const boxGeo = (sx, sy, sz, at, yaw = 0) => { const g = new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2); g.rotateY(yaw); g.translate(at.x, at.y, at.z); return g; };

// A frozen pond's ice: a pale clear blue, with a few white cracks and frost thick at its edge (a canvas picture,
// its alpha the frost).
function iceTexture(seed = 3) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const x = cv.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, S * 0.15, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#9fc6dc'); g.addColorStop(0.7, '#b9d7e8'); g.addColorStop(0.92, '#e6f1f8'); g.addColorStop(1, '#f6fafd');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  let r = seed; const rn = () => (r = (r * 16807) % 2147483647) / 2147483647;
  x.strokeStyle = 'rgba(255,255,255,0.55)'; x.lineCap = 'round';
  for (let k = 0; k < 9; k++) { // cracks: a few jagged lines from near the middle out
    let px = S / 2 + (rn() - 0.5) * S * 0.3, py = S / 2 + (rn() - 0.5) * S * 0.3, a = rn() * Math.PI * 2;
    x.lineWidth = 0.6 + rn() * 1.2; x.beginPath(); x.moveTo(px, py);
    for (let i = 0; i < 9; i++) { a += (rn() - 0.5) * 0.9; px += Math.cos(a) * 12; py += Math.sin(a) * 12; x.lineTo(px, py); }
    x.stroke();
  }
  for (let k = 0; k < 400; k++) { x.fillStyle = `rgba(255,255,255,${rn() * 0.15})`; x.fillRect(rn() * S, rn() * S, 2, 2); } // (frost grains)
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Built in a few steps with a breath between them (`breathe`): the page (the character screen) keeps moving
// while it's made. Resolves to the mountains' handle.
export async function buildSnowPeaks({ scene, solids, at, floorAt, quality = 'high', texture, scenery = null }) {
  // (Kept low: the mountains are mostly seen from afar, and the noise and the rock picture carry the detail.)
  const per = quality === 'low' ? 1.6 : quality === 'medium' ? 2.1 : 2.4; // (the rock's corners per metre)
  const grid = quality === 'low' ? 100 : quality === 'medium' ? 130 : 160; // (the peak's)
  const tex = texture ?? new THREE.TextureLoader().load('/textures/rock.jpg');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.NoColorSpace;
  const rockMat = rockMaterial(tex);
  // (the drifts: the same snow, their edges fading out: see-through, drawn after the floor)
  const driftMat = rockMaterial(tex); driftMat.transparent = true; driftMat.depthWrite = false; driftMat.polygonOffset = true; driftMat.polygonOffsetFactor = -2; driftMat.polygonOffsetUnits = -2;
  const pineMats = [
    new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0xeef3f9, roughness: 0.85, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x4a3a30, roughness: 1 }),
  ];
  const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe8f7, roughness: 0.08, transparent: true, opacity: 0.82, clearcoat: 1, envMapIntensity: 1.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x9c8a66, roughness: 1 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.45, metalness: 0.8 });
  const root = new THREE.Group(); root.name = 'snow_peaks';
  scene.add(root);
  const drawn = [], drifts = [], hit = [], pines = [[], [], []], posts = [], steel = [];
  // The live pines are drawn from a few template pines, each copy its own size, place, turn and green (one
  // instanced mesh per template and part: each copy culled on its own, and far off drawn as its impostor:
  // world/scenery.js). Their trunks still go into the collision, in the same order as before.
  const livePines = [];
  const livePine = (H, seed, at) => { const n = pines[2].length; pine(H, seed, at, [[], [], pines[2]]); pines[2][n].userData.live = true; livePines.push({ H, seed, at }); };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const boxes = [], spots = [];

  // ---- the peak ----
  const P = SNOW_PEAKS.peak, [px, pz] = at(...P.room), py = floorAt(px, pz);
  const shape = peakShape(P), po = V(px, py, pz);
  const peakGrid = heightGrid(shape.height, shape.reach, grid);
  await breathe();
  const peakGeo = snowAndRock(peakGrid, po, { snowT: 0.16, deep: 0.14, rock: 0x7c7570, rockD: 0x3a3532, streak: 0.3, crackK: 0.45, strata: P.strata, base: 0 });
  peakGeo.translate(px, py, pz); drawn.push(peakGeo);
  const peakHit = heightGrid(shape.height, shape.reach, 96); peakHit.translate(px, py, pz); hit.push(peakHit);
  drifts.push(drift(P.R * 1.55, 0.25, 7, po));
  drifts.push(drift(10, 0.22, 9, V(px + shape.dx * (shape.ridge.L - 5), py, pz + shape.dz * (shape.ridge.L - 5))));
  { const [sx, sz] = P.shoulder.at; drifts.push(drift(P.shoulder.R * 1.3, 0.22, 4, V(px + sx, py, pz + sz))); }
  await breathe();
  // Posts and a rope along one side of the ridge's crest, so the way up reads from below.
  const ropePts = [];
  for (let i = 2; i < shape.pts.length - 2; i += 5) {
    const q = shape.pts[i], ox = -shape.dz * 1.7, oz = shape.dx * 1.7;
    const x = q.x + ox, z = q.z + oz, y = shape.height(x, z);
    const g = new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6); g.rotateZ((hs(i, 1, 2) - 0.5) * 0.15); g.translate(px + x, py + y + 0.45, pz + z); posts.push(g);
    ropePts.push(V(px + x, py + y + 0.92, pz + z));
  }
  const ropes = [];
  if (ropePts.length > 2) {
    const sag = [];
    for (let i = 0; i < ropePts.length - 1; i++) { const a = ropePts[i], b = ropePts[i + 1]; for (let k = 0; k < 6; k++) { const t = k / 6; sag.push(a.clone().lerp(b, t).add(V(0, -Math.sin(t * Math.PI) * 0.18, 0))); } }
    sag.push(ropePts[ropePts.length - 1]);
    ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sag), sag.length * 3, 0.025, 5));
  }
  // the ledge: a loot box, and a lone pine on its back edge
  const lx = px + shape.end.x, lz = pz + shape.end.z, ly = py + shape.ledgeY;
  spots.push([lx, lz, ly + 1]);
  livePine(3.2, 31, V(lx + shape.dz * 1.6, ly - 0.05, lz - shape.dx * 1.6));
  // pines in clumps round its foot (and two dead ones)
  for (const [a, r, h] of [[3.3, 1.02, 3.4], [3.45, 1.1, 2.6], [3.2, 1.12, 2.2], [4.6, 1.0, 3.0], [4.75, 1.08, 2.4], [0.4, 1.06, 2.8], [5.6, 1.04, 2.6], [1.0, 1.0, 2.5]]) {
    const x = Math.cos(a) * P.R * r, z = Math.sin(a) * P.R * r;
    livePine(h, a * 10, V(px + x, py + Math.max(0, shape.height(x, z)) - 0.05, pz + z));
  }
  for (const [u, v, h] of [[15, -5.2, 2.6], [16.5, -5.8, 2.0], [17, 6.2, 2.8], [18.6, 5.6, 2.2], [12, 5.2, 2.4]]) {
    const x = shape.dx * u - shape.dz * v, z = shape.dz * u + shape.dx * v;
    livePine(h, u * 7 + v, V(px + x, py + Math.max(0, shape.height(x, z)) - 0.1, pz + z));
  }
  for (const [a, r, h] of [[3.75, 1.05, 2.8], [5.2, 1.1, 2.2]]) { const x = Math.cos(a) * P.R * r, z = Math.sin(a) * P.R * r; deadPine(h, a * 5, V(px + x, py + Math.max(0, shape.height(x, z)) - 0.05, pz + z), pines); }
  boxes.push(new THREE.Box3(V(px - P.R, py, pz - P.R), V(px + P.R, py + P.H, pz + P.R)));
  { const [sx, sz] = P.shoulder.at, r = P.shoulder.R; boxes.push(new THREE.Box3(V(px + sx - r, py, pz + sz - r), V(px + sx + r, py + P.shoulder.H, pz + sz + r))); }
  { const fx = px + shape.dx * shape.ridge.L * 0.6, fz = pz + shape.dz * shape.ridge.L * 0.6; boxes.push(new THREE.Box3(V(fx - 6, py, fz - 6), V(fx + 6, py + P.ridge.H, fz + 6))); }

  await breathe();
  // ---- the cliff ----
  const C = SNOW_PEAKS.cliff, [cx, cz] = at(...C.room), cy = floorAt(cx, cz), co = V(cx, cy, cz), HT = C.H;
  // The saddle: a low snowy crest from inside the peak's foot (A) across the lane, dipping to `low`, then rising
  // onto the cliff's top at its left edge (B), in the cliff's own metres. Across it the snow falls away softly
  // (a smoothstep: gentle enough to walk over where it's low, a wall where it's high).
  const SD = C.saddle, A = { x: SD.from[0], z: SD.from[1] }, B = { x: -3.6, z: -0.3 };
  const abx = B.x - A.x, abz = B.z - A.z, abL = Math.hypot(abx, abz), ux = abx / abL, uz = abz / abL;
  const saddleCrest = (u) => (u < 0.35 ? THREE.MathUtils.lerp(2.4, SD.low, sst(0, 0.35, u)) : u < 0.88 ? THREE.MathUtils.lerp(SD.low, C.top + 0.05, sst(0.35, 0.88, u)) : C.top + 0.05);
  const SM = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 }, sReach = abL / 2 + SD.W + 0.5;
  function saddleH(x, z) { // (x, z: from the saddle's middle)
    const qx = x + SM.x - A.x, qz = z + SM.z - A.z, u = (qx * ux + qz * uz) / abL, v = -qx * uz + qz * ux;
    if (u < -0.15 || u > 1.08) return -0.2;
    const W = SD.W * (u > 0.7 ? THREE.MathUtils.lerp(1, 0.55, sst(0.7, 1, u)) : 1), h = saddleCrest(Math.min(1, Math.max(0, u))) * sst(W, W * 0.25, Math.abs(v)) * sst(-0.15, 0.05, u) * sst(1.08, 0.98, u);
    return h + (fbm(x * 0.7 + 3, 1, z * 0.7) - 0.5) * 0.25 * Math.min(1, h) - 0.02;
  }
  const sad = snowAndRock(heightGrid(saddleH, sReach, quality === 'low' ? 50 : 70), V(cx + SM.x, cy, cz + SM.z), { snowT: 0.12, deep: 0.1, rock: 0x7c7570, rockD: 0x3a3532, crackK: 0.5 });
  sad.translate(cx + SM.x, cy, cz + SM.z); drawn.push(sad);
  const sadHit = heightGrid(saddleH, sReach, 56); sadHit.translate(cx + SM.x, cy, cz + SM.z); hit.push(sadHit);
  const inSaddle = (x, z) => saddleH(x - SM.x, z - SM.z) > 0.05; // (x, z from the cliff's middle)

  const blocks = []; // [sx, sy, sz, at (in the cliff), yaw, seed, opt, kind]
  const westGap = (x, z) => x < -3.4 && Math.abs(z + 0.3) < 3.4; // (where the saddle comes up onto the top: no columns)
  blocks.push([5.0, 1.1, 4.3, V(0, HT - 0.8, 0), 0, 3, { box: 0.6, lump: 0.5, crack: 0.3, snowT: 0.3, deep: 0.3 }]); // the top, its edge worn round
  blocks.push([5.0, HT * 0.5, 4.2, V(0, HT * 0.45, 0), 0, 5, { box: 0.2, lump: 0.6, crack: 0.4 }]); // its core
  for (let k = 0; k < 30; k++) { // the columns round it: all heights, some leaning out, a few standing over the top
    const a = k / 30 * Math.PI * 2 + rnd() * 0.12, tall = rnd(), hh = HT * (0.2 + tall * tall * 0.38), w = 0.75 + rnd() * 0.85;
    const x = Math.cos(a) * (5.1 + rnd() * 0.4), z = Math.sin(a) * (4.3 + rnd() * 0.4);
    const lean = rnd() < 0.45 ? [(rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.3] : null;
    if (westGap(x, z)) continue;
    blocks.push([w, hh, w * (0.7 + rnd() * 0.5), V(x, hh - 0.05, z), -a, k * 7, { box: 0.08 + rnd() * 0.18, lump: 0.35 + rnd() * 0.3, crack: 0.3, deep: 0.22, tilt: lean }]);
  }
  for (let k = 0; k < 16; k++) { // the broken step below them (not where the stairs, the saddle or the pond go)
    const a = rnd() * Math.PI * 2, hh = 0.5 + rnd() * 1.3, w = 0.8 + rnd() * 1.3, x = Math.cos(a) * 6.4, z = Math.sin(a) * 5.6;
    if ((x > 4.5 && z > -5.5) || westGap(x, z) || inSaddle(x, z) || Math.hypot(x + 3, z - 9.5) < 4.5) continue;
    blocks.push([w, hh, w * (0.7 + rnd() * 0.6), V(x, hh * 0.8, z), rnd() * 3, 50 + k, { box: 0.14, lump: 0.45, snowT: 0.35, deep: 0.22, tilt: rnd() < 0.5 ? [(rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.4] : null }]);
  }
  // A slab come away from the back of the cliff, leaning on it, and a piece broken off it.
  blocks.push([2.6, 0.45, 1.6, V(-1.8, 1.9, -6.0), 0.25, 140, { box: 0.25, lump: 0.35, crack: 0.25, snowT: 0.3, deep: 0.2, tilt: [0.62, 0.12] }]);
  blocks.push([1.1, 0.35, 0.8, V(1.4, 0.4, -7.2), 1.1, 141, { box: 0.3, lump: 0.35, crack: 0.2, snowT: 0.3, deep: 0.15, tilt: [0.15, -0.3] }]);
  // The steps: rock slabs up the cliff's right side, front to back, onto a landing at the top's height.
  // (from the floor where they start: off the play mat it's lower than under the cliff's middle)
  const STEP = { x: 7.8, w: 1.2, z0: 8.2, n: 28, run: 12 / 28 }; // (about 0.2 m high and 0.43 m deep each: a walkable step)
  const f0 = Math.min(0, floorAt(cx + STEP.x, cz + STEP.z0 + 1) - cy), rise = (C.top - f0) / STEP.n;
  for (let i = 0; i < STEP.n; i++) {
    const top = f0 + (i + 1) * rise, z = STEP.z0 - i * STEP.run + 1;
    blocks.push([STEP.w, (top - f0) / 2, STEP.run / 2 + 0.03, V(STEP.x, (top + f0) / 2, z), 0, 70 + i, { box: 0.12, lump: 0.06, crack: 0.05, fine: 0.3, snowT: 0.35, deep: 0.08 }, 'step']);
  }
  const landZ = STEP.z0 - STEP.n * STEP.run + 1 - 0.6;
  blocks.push([2.4, C.top / 2, 1.2, V(STEP.x - 1.2, C.top / 2, landZ), 0, 90, { box: 0.12, lump: 0.06, crack: 0.05, fine: 0.3, snowT: 0.35, deep: 0.08 }, 'step']);
  // cover up on top: three big boulders
  for (const [x, z, s] of [[-1.0, 2.5, 1.0], [1.8, -1.7, 1.2], [2.7, 2.1, 0.8]]) blocks.push([s * 1.2, s * 0.8, s, V(x, C.top + s * 0.55, z), rnd() * 3, 120 + x, { box: 0.95, lump: 0.45, crack: 0.12, snowT: 0.3, deep: 0.15 }]);
  // boulders round its foot, and scree down the saddle's flanks where it climbs onto the top
  for (let k = 0; k < 22; k++) {
    const a = rnd() * Math.PI * 2, r = 7.2 + rnd() * 3.2, s = 0.25 + rnd() * 0.6, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
    if ((Math.abs(x - STEP.x) < 2 && z > -4 && z < STEP.z0 + 2) || inSaddle(x, z) || Math.hypot(x + 3, z - 9.5) < 4.2) continue;
    blocks.push([s * (1 + rnd() * 0.5), s * 0.75, s, V(x, s * 0.45, z), rnd() * 3, 90 + k, { box: 0.95, lump: 0.35, crack: 0.05, snowT: 0.3, deep: 0.1 }, s < 0.45 ? 'small' : '']);
  }
  for (let k = 0; k < 34; k++) {
    const u = 0.5 + rnd() * 0.45, side = rnd() < 0.5 ? -1 : 1, v = side * SD.W * (0.45 + rnd() * 0.5) * (u > 0.7 ? 0.7 : 1);
    const x = A.x + abx * u - uz * v, z = A.z + abz * u + ux * v, gy = Math.max(0, saddleH(x - SM.x, z - SM.z)), s = 0.12 + rnd() * 0.22;
    blocks.push([s * 1.3, s * 0.7, s, V(x, gy + s * 0.2, z), rnd() * 3, 200 + k, { box: 0.9, lump: 0.4, crack: 0.05, snowT: 0.25, deep: 0.05 }, 'small']);
  }
  for (const [sx, sy, sz, a, yaw, seed, opt, kind] of blocks) {
    const g = rockBlock(sx, sy, sz, a, yaw, seed, opt, kind === 'small' ? Math.min(per, 2.5) : per);
    g.translate(cx, cy, cz);
    snowAndRock(g, V(0, 0, 0), opt);
    drawn.push(g);
    if (kind === 'step') hit.push(boxGeo(sx, sy, sz, V(cx + a.x, cy + a.y, cz + a.z), yaw)); // (exact: the treads are what you stand on)
    else if (kind !== 'small') { const h = rockBlock(sx, sy, sz, a, yaw, seed, { ...opt, fine: 0 }, 1); h.translate(cx, cy, cz); hit.push(h); }
  }
  drifts.push(drift(14, 0.25, 2, co));
  drifts.push(drift(4.5, 0.32, 5, V(cx - 2, cy, cz - 7.6), 2.2, 0.1)); // (blown up against the back of the cliff)
  drifts.push(drift(3.5, 0.28, 8, V(cx + SM.x, cy, cz + SM.z + 4.2), 2.4, ux === 0 ? 0 : -Math.atan2(uz, ux))); // (along the saddle's foot)
  spots.push([cx + 0.3, cz - 0.2, cy + C.top + 1]);

  await breathe();
  // A frozen pond at the cliff's foot: clear blue ice, cracked, frost at its rim, a soft drift round it.
  const PD = { x: -3, z: 9.5, rx: 3.0, rz: 2.2 };
  {
    const sh = new THREE.Shape();
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, k = 0.85 + 0.3 * fbm(Math.cos(a) * 1.5 + 9, 2, Math.sin(a) * 1.5); const fx = Math.cos(a) * PD.rx * k, fz = Math.sin(a) * PD.rz * k; i ? sh.lineTo(fx, fz) : sh.moveTo(fx, fz); }
    const g = new THREE.ShapeGeometry(sh, 6); g.rotateX(Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (PD.rx * 2.6) + 0.5, uv.getY(i) / (PD.rx * 2.6) + 0.5);
    g.translate(cx + PD.x, cy + 0.03, cz + PD.z);
    const pond = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map: iceTexture(), roughness: 0.06, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.6, transparent: true, opacity: 0.94, side: THREE.DoubleSide }));
    pond.receiveShadow = true; pond.name = 'snow_pond'; pond.renderOrder = 1; root.add(pond);
    drifts.push(drift(PD.rx * 1.7, 0.14, 12, V(cx + PD.x, cy, cz + PD.z), PD.rx / PD.rz));
  }

  // Icicles under the top's overhanging edge (each its own copy of one cone, so one can be shot down).
  const icicles = [];
  for (let k = 0; k < 80; k++) {
    const a = rnd() * Math.PI * 2, x = Math.cos(a) * 4.9, z = Math.sin(a) * 4.2, l = 0.25 + rnd() * rnd() * 1.2;
    if ((x > 5 && z > -5) || westGap(x * 1.05, z)) continue;
    icicles.push({ at: V(cx + x, cy + HT - 1.75 - l / 2, cz + z), l, r: 0.05 + l * 0.05, down: false });
  }
  const iceGeo = new THREE.ConeGeometry(1, 1, 6); iceGeo.rotateX(Math.PI);
  const iceMesh = new THREE.InstancedMesh(iceGeo, iceMat, icicles.length);
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _s4 = new THREE.Vector3();
  const setIcicle = (i, show) => { const c = icicles[i]; iceMesh.setMatrixAt(i, _m4.compose(c.at, _q4.identity(), show ? _s4.set(c.r, c.l, c.r) : _s4.set(0, 0, 0))); iceMesh.instanceMatrix.needsUpdate = true; };
  icicles.forEach((_, i) => setIcicle(i, true));
  iceMesh.name = 'snow_icicles'; root.add(iceMesh);
  // pines up on top and in clumps round the foot (and a dead one by the pond)
  for (const [x, z, s, y] of [[-3.6, -2.6, 3.1], [-2.6, -3.3, 2.3], [3.2, -2.6, 3.4], [0.5, 3.0, 1.7], [-1.0, -3.4, 1.9],
    [7.5, -6.5, 2.4, 0], [8.8, -5.2, 1.8, 0], [-7.6, 5.5, 2.6, 0], [-8.6, 4.2, 2.0, 0], [2.0, 8.6, 2.2, 0], [3.2, 9.4, 1.6, 0]]) {
    livePine(s, x * 3 + z, V(cx + x, cy + (y ?? C.top + 0.1), cz + z));
  }
  deadPine(2.6, 77, V(cx + PD.x - 3.4, cy, cz + PD.z + 1.2), pines);
  boxes.push(new THREE.Box3(V(cx - 7.5, cy, cz - 8), V(cx + 9.5, cy + C.top, cz + 12.5)));
  { const pts = [A, B].map((q) => V(cx + q.x, 0, cz + q.z)); boxes.push(new THREE.Box3(V(Math.min(pts[0].x, pts[1].x) - 2, cy, Math.min(pts[0].z, pts[1].z) - SD.W), V(Math.max(pts[0].x, pts[1].x) + 2, cy + C.top, Math.max(pts[0].z, pts[1].z) + SD.W))); }

  await breathe();
  // ---- the zip-line: from a tower at the ledge's edge down onto the cliff's top ----
  const Z = SNOW_PEAKS.zip, zEnd = V(cx + Z.end[0], cy + C.top, cz + Z.end[1]);
  const toward = V(zEnd.x - lx, 0, zEnd.z - lz).normalize();
  const tower = V(lx + toward.x * 1.7, ly, lz + toward.z * 1.7);
  const zip = { from: V(tower.x, ly + Z.tower, tower.z), to: V(zEnd.x, zEnd.y + Z.post, zEnd.z), sag: 0.35, board: V(lx + toward.x * 0.6, ly, lz + toward.z * 0.6), dir: toward.clone() };
  zip.length = zip.from.distanceTo(zip.to);
  zip.point = (s, out = new THREE.Vector3()) => out.lerpVectors(zip.from, zip.to, s).setY(THREE.MathUtils.lerp(zip.from.y, zip.to.y, s) - zip.sag * 4 * s * (1 - s));
  { // the tower (an A-frame of two steel legs and a crossbar) and the post at the far end, the cable between
    const side = V(-toward.z, 0, toward.x);
    for (const sd of [-1, 1]) {
      const foot = tower.clone().addScaledVector(side, sd * 0.55).addScaledVector(toward, -0.25), top = zip.from;
      const d = top.clone().sub(foot), g = new THREE.CylinderGeometry(0.06, 0.08, d.length(), 6);
      g.translate(0, d.length() / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())); g.translate(foot.x, foot.y - 0.1, foot.z); steel.push(g);
    }
    const bar = new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6); bar.rotateZ(Math.PI / 2); bar.rotateY(-Math.atan2(side.z, side.x)); bar.translate(tower.x, ly + Z.tower * 0.45, tower.z); steel.push(bar);
    const post = new THREE.CylinderGeometry(0.08, 0.1, Z.post + 0.4, 8); post.translate(zEnd.x, zEnd.y + (Z.post + 0.4) / 2 - 0.3, zEnd.z); steel.push(post);
    const head = new THREE.BoxGeometry(0.3, 0.22, 0.3); head.translate(zEnd.x, zip.to.y + 0.1, zEnd.z); steel.push(head);
    const cable = []; for (let i = 0; i <= 40; i++) cable.push(zip.point(i / 40));
    ropes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cable), 80, 0.03, 5));
    // what holds you: the tower's legs and the post (shots pass the cable)
    hit.push(boxGeo(0.1, Z.post / 2, 0.1, V(zEnd.x, zEnd.y + Z.post / 2, zEnd.z)));
    // the way of the ride, for the multiplayer server (a climb path, like the ascenders'): along under the cable
    solids.ascents?.push({ stand: zip.board, y0: ly, top: ly, via: [0.1, 0.3, 0.5, 0.7, 0.9].map((s) => zip.point(s).sub(V(0, 2.05, 0))), exit: zEnd.clone() });
  }

  await breathe();
  // ---- one mesh of each ----
  const mesh = (geos, mat, shadow = true) => {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m;
  };
  const norm = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'snow'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
  const rockMesh = mesh(drawn.map(norm), rockMat); rockMesh.name = 'snow_rock';
  const driftMesh = mesh(drifts.map(norm), driftMat, false); driftMesh.renderOrder = 1; driftMesh.name = 'snow_drifts';
  const plain = (g, keep = []) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', ...keep].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  pines.forEach((gs, i) => { const draw = gs.filter((g) => !g.userData.live); if (draw.length) mesh(draw.map((g) => plain(g, i === 0 ? ['color'] : [])), pineMats[i]); }); // (the dead pines)
  {
    const T = SNOW_PEAKS.pineTemplates, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V(1, 1, 1), up = V(0, 1, 0);
    const lodMats = pineMats.map((m) => lodMaterial(m));
    for (let t = 0; t < T; t++) {
      const list = livePines.filter((q, i) => i % T === t);
      if (!list.length) continue;
      const out = [[], [], []];
      pine(1, 1000 + t * 37, V(0, 0, 0), out, true);
      const parts = out.map((gs, i) => mergeGeometries(gs.map((g) => plain(g, i === 0 ? ['color'] : [])), false));
      const meshes = parts.map((g, i) => {
        const m = new THREE.InstancedMesh(g, lodMats[i], list.length);
        list.forEach((q, k) => { m.setMatrixAt(k, M.compose(q.at, Q.setFromAxisAngle(up, hs(q.seed, 5, 6) * 6.283), S.setScalar(q.H))); m.setColorAt(k, i === 0 ? pineTint(q.seed) : new THREE.Color(1, 1, 1)); });
        m.castShadow = true; m.receiveShadow = true; m.name = `snow_pine${t}_${i}`; root.add(m); return m;
      });
      scenery?.addKind({ name: `snow_pine${t}`, meshes, root, near: SNOW_PEAKS.pineLod[0], far: SNOW_PEAKS.pineLod[1], tintImpostor: false, bake: [{ parts: parts.map((g, i) => ({ geo: g, mat: i === 0 ? Object.assign(pineMats[0].clone(), { color: new THREE.Color(0x1f3a30) }) : pineMats[i] })), scale: 2.6, small: true, name: `snow_pine${t}` }] });
    }
  }
  if (posts.length) mesh(posts.map((g) => plain(g)), woodMat);
  if (ropes.length) mesh(ropes.map((g) => plain(g)), ropeMat);
  if (steel.length) mesh(steel.map((g) => plain(g)), steelMat);
  // What stops you: the plain shapes, and each pine's trunk (a thin post: shots pass its boughs).
  for (const t of pines[2]) { if (t.userData.stub) continue; t.computeBoundingBox(); const b = t.boundingBox; hit.push(boxGeo(0.12, (b.max.y - b.min.y) / 2 + 0.6, 0.12, V((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2 + 0.6, (b.min.z + b.max.z) / 2))); }
  const bare = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  await breathe();
  const solid = new THREE.Mesh(mergeGeometries(hit.map(bare), false), new THREE.MeshBasicMaterial());
  solid.name = 'snow_peaks_collide'; solid.visible = false;
  root.add(solid);
  root.updateMatrixWorld(true);
  solids.add(solid);

  // ---- the falling snow, the snow blown off the tips, a cold mist round the feet ----
  const dot = softDot();
  const mid = V((px + cx) / 2, py, (pz + cz) / 2), FALL = { n: quality === 'low' ? 500 : 1100, r: 38, h: 40 };
  const fp = new Float32Array(FALL.n * 3), fs = new Float32Array(FALL.n);
  for (let i = 0; i < FALL.n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * FALL.r; fp.set([mid.x + Math.cos(a) * r, mid.y + rnd() * FALL.h, mid.z + Math.sin(a) * r], i * 3); fs[i] = rnd(); }
  const fallGeo = new THREE.BufferGeometry(); fallGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fallMat = flakeMaterial(dot, 0.16, 0.9, 0xffffff, 14), fall = new THREE.Points(fallGeo, fallMat);
  fall.frustumCulled = false; root.add(fall);
  // (blown snow: off the spire's tip and the shoulder's, streaming sideways; and near the summit, the falling
  // snow pushed sideways by the same wind)
  const tips = [V(px, py + P.H * 0.97, pz), V(px + P.shoulder.at[0], py + P.shoulder.H * 0.95, pz + P.shoulder.at[1])];
  const BLOW = { n: quality === 'low' ? 160 : 300, life: 3.4 };
  const bp = new Float32Array(BLOW.n * 3), bage = new Float32Array(BLOW.n), bv = new Float32Array(BLOW.n * 3);
  const spawnBlow = (i) => { const tip = tips[i % 3 === 2 ? 1 : 0]; bp.set([tip.x + (rnd() - 0.5) * 1.8, tip.y - rnd() * 3.5, tip.z + (rnd() - 0.5) * 1.8], i * 3); bv.set([3.2 + rnd() * 2.4, 0.1 + rnd() * 0.5, (rnd() - 0.5) * 1.2], i * 3); bage[i] = 0; };
  for (let i = 0; i < BLOW.n; i++) { spawnBlow(i); bage[i] = rnd() * BLOW.life; }
  const blowGeo = new THREE.BufferGeometry(); blowGeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  const blowMat = flakeMaterial(dot, 0.9, 0.35, 0xf2f6ff, 40);
  const blow = new THREE.Points(blowGeo, blowMat); blow.frustumCulled = false; root.add(blow);
  const MIST = { n: quality === 'low' ? 10 : 22 }, mist = [];
  const mistMat = new THREE.SpriteMaterial({ map: dot, color: 0xdde8f4, transparent: true, opacity: 0.16, depthWrite: false, fog: false });
  for (let i = 0; i < MIST.n; i++) {
    const onPeak = i % 3 !== 0, a = rnd() * Math.PI * 2, r = onPeak ? P.R * (0.9 + rnd() * 0.5) : 7 + rnd() * 5;
    const sp = new THREE.Sprite(mistMat); const s = 7 + rnd() * 6; sp.scale.set(s * 1.8, s * 0.6, 1);
    const base = V((onPeak ? px : cx) + Math.cos(a) * r, (onPeak ? py : cy) + 0.8 + rnd() * 1.4, (onPeak ? pz : cz) + Math.sin(a) * r);
    sp.position.copy(base); sp.renderOrder = 3; root.add(sp); mist.push({ sp, base, ph: rnd() * 6, sp0: 0.15 + rnd() * 0.2 });
  }

  // ---- shooting icicles down: one hit in the ray falls, shatters where it lands ----
  const falling = []; // { i, p, v }
  const fallIce = new THREE.Mesh(iceGeo, iceMat); fallIce.visible = false; // (template)
  const _r = new THREE.Vector3(), _c = new THREE.Vector3();
  function shoot(from, dir, maxT) {
    let best = -1, bt = maxT;
    for (let i = 0; i < icicles.length; i++) {
      const c = icicles[i]; if (c.down) continue;
      const t = _r.subVectors(c.at, from).dot(dir);
      if (t < 0 || t > bt) continue;
      const d = _c.copy(from).addScaledVector(dir, t).distanceTo(c.at);
      if (d < c.r + 0.12 && Math.abs(_c.y - c.at.y) < c.l / 2 + 0.1) { best = i; bt = t; }
    }
    if (best < 0) return null;
    const c = icicles[best]; c.down = true; setIcicle(best, false);
    const m = fallIce.clone(); m.visible = true; m.scale.set(c.r, c.l, c.r); m.position.copy(c.at); root.add(m);
    falling.push({ c, m, v: 0 });
    return c.at.clone();
  }
  const api = { root, boxes, spots, update: null, zip, icicles, onIcicle: null, solid };

  // ---- knocked about: a crater pushed into the snow and rock (shots, grenades: main.js ICE_BREAK) ----
  // c: where (world), dir: the way in, r: how wide, depth: how deep at the middle. The drawn shape and what
  // stops you (Solids.dent) both. restore(): as new (a new match; the collision's put back by solids.uncarve).
  const rockGeo = rockMesh.geometry, rockPos = rockGeo.attributes.position;
  let rockOrig = null;
  api.dent = (c, dir, r, depth) => {
    const range = solids.ranges.get(solid);
    if (!range || !solids.dent(range, c, r, depth, dir)) return false;
    rockOrig ??= rockPos.array.slice();
    const a = rockPos.array, r2 = r * r;
    for (let i = 0; i < a.length; i += 3) {
      const dx = a[i] - c.x, dy = a[i + 1] - c.y, dz = a[i + 2] - c.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r2) continue;
      const f = (1 - d2 / r2) ** 2 * depth;
      a[i] += dir.x * f; a[i + 1] += dir.y * f; a[i + 2] += dir.z * f;
    }
    rockPos.needsUpdate = true;
    rockGeo.computeVertexNormals();
    return true;
  };
  api.isIce = (id) => solids.inRange(id, solids.ranges.get(solid));
  api.restore = () => {
    if (!rockOrig) return;
    rockPos.array.set(rockOrig); rockOrig = null;
    rockPos.needsUpdate = true; rockGeo.computeVertexNormals();
  };

  // ---- what's underfoot (main.js: the footstep's sound, the snow's prints, the slower going on the slopes) ----
  const DR = drifts.map((g) => g.userData.drift);
  function onSnow(p) {
    const x = p.x - px, z = p.z - pz;
    if (Math.abs(x) < shape.reach && Math.abs(z) < shape.reach && shape.height(x, z) > 0.05 && p.y - py > 0.05) return true;
    const qx = p.x - cx, qz = p.z - cz;
    if (inSaddle(qx, qz) || (Math.abs(qx) < 9.5 && Math.abs(qz) < 9.5 && p.y - cy > 0.3)) return true;
    for (const d of DR) { const ex = p.x - d.x, ez = p.z - d.z, c = Math.cos(-d.yaw), s = Math.sin(-d.yaw), lx2 = (ex * c + ez * s) / d.stretch, lz2 = -ex * s + ez * c; if (lx2 * lx2 + lz2 * lz2 < d.R * d.R * 0.75) return true; }
    return false;
  }
  // On the peak's or the saddle's slopes (off the ridge's walked crest), the snow is deep: 15% slower.
  function slowAt(p) {
    const x = p.x - px, z = p.z - pz;
    const onPeak = Math.abs(x) < shape.reach && Math.abs(z) < shape.reach && shape.height(x, z) > 0.4 && Math.abs(p.y - py - shape.height(x, z)) < 0.6 && !shape.onPath(x, z);
    const qx = p.x - cx, qz = p.z - cz, sh = saddleH(qx - SM.x, qz - SM.z);
    const onSad = sh > 0.4 && Math.abs(p.y - cy - sh) < 0.6;
    return onPeak || onSad ? 0.85 : 1;
  }
  // near the ice (for the creaks), 0..1
  const nearIce = (p) => Math.max(0, 1 - Math.hypot(p.x - cx, p.z - cz) / 16);
  // how much it's a mountain's wind here: near them, and more the higher you are
  function windAt(p) {
    const dp = Math.hypot(p.x - px, p.z - pz) / (P.R * 2), dc = Math.hypot(p.x - cx, p.z - cz) / 18;
    const near = Math.max(0, 1 - Math.min(dp, dc));
    return Math.min(1, near * (0.25 + 0.75 * Math.min(1, Math.max(0, p.y - py) / 12)));
  }
  // How deep the drawn snow lies over what you walk on here (it's heaped up over the solid shape): a footprint
  // goes on top of it.
  function snowDepth(p) {
    const qx = p.x - cx, qz = p.z - cz;
    if (Math.abs(qx) < 5.2 && Math.abs(qz) < 4.5 && p.y - cy > C.top - 0.3) return 0.2; // (the cliff's top)
    if (inSaddle(qx, qz) && p.y - cy > 0.3) return 0.1;
    const x = p.x - px, z = p.z - pz;
    if (Math.abs(x) < shape.reach && Math.abs(z) < shape.reach && shape.height(x, z) > 0.3) return 0.13;
    return 0.07; // (a drift on the floor)
  }
  Object.assign(api, { onSnow, slowAt, nearIce, windAt, shoot, snowDepth });

  let time = 0;
  api.update = function update(dt, renderer) {
    dt = Math.min(dt, 0.1); time += dt;
    if (renderer) { const k = renderer.domElement.height / 2; fallMat.uniforms.uScale.value = blowMat.uniforms.uScale.value = k; }
    for (let i = 0; i < FALL.n; i++) {
      const o = i * 3, high = Math.max(0, (fp[o + 1] - mid.y - 14) / 20); // (higher up, the wind takes it sideways)
      fp[o + 1] -= dt * (1.1 + fs[i] * 0.8);
      fp[o] += (Math.sin(time * 0.9 + fs[i] * 20) * 0.35 + high * 2.2) * dt; fp[o + 2] += Math.cos(time * 0.7 + fs[i] * 13) * dt * 0.3;
      if (fp[o] > mid.x + FALL.r) fp[o] -= FALL.r * 2;
      if (fp[o + 1] < mid.y) fp[o + 1] += FALL.h;
    }
    fallGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < BLOW.n; i++) {
      bage[i] += dt;
      if (bage[i] > BLOW.life) spawnBlow(i);
      const o = i * 3; bp[o] += bv[o] * dt; bp[o + 1] += bv[o + 1] * dt; bp[o + 2] += bv[o + 2] * dt;
    }
    blowGeo.attributes.position.needsUpdate = true;
    for (const m of mist) { m.sp.position.set(m.base.x + Math.sin(time * m.sp0 + m.ph) * 1.5, m.base.y + Math.sin(time * 0.3 + m.ph) * 0.2, m.base.z + Math.cos(time * m.sp0 * 0.8 + m.ph) * 1.2); }
    for (let i = falling.length - 1; i >= 0; i--) {
      const f = falling[i]; f.v += 14 * dt; f.m.position.y -= f.v * dt;
      const g = solids.groundAt(f.m.position.x, f.m.position.z, f.m.position.y + f.c.l / 2);
      if (f.m.position.y - f.c.l / 2 <= g) {
        root.remove(f.m); falling.splice(i, 1);
        api.onIcicle?.(V(f.m.position.x, g, f.m.position.z), f.c.l);
      }
    }
  };
  Object.assign(api, { trail: shape.pts.map((q) => V(px + q.x, py + q.y, pz + q.z)), stairs: V(cx + STEP.x, cy, cz + STEP.z0 + 2.5), ledge: V(lx, ly, lz), top: V(cx, cy + C.top, cz), peak: V(px, py, pz), pond: V(cx + PD.x, cy, cz + PD.z), saddle: [V(cx + A.x, cy, cz + A.z), V(cx + B.x, cy + C.top, cz + B.z)], saddleH: (x, z) => cy + Math.max(0, saddleH(x - cx - SM.x, z - cz - SM.z)) });
  root.userData.snow = api; // (for tests and tools)
  return api;
}
