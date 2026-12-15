// The snow mountains in the middle of the room: a tall snow spire with a long snowy ridge (posts and a rope
// along one side) that climbs from its foot to a flat ledge high on its side, and beside it a flat-topped rock cliff of tall broken columns with rock steps up to an arena on top.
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
//   const snow = buildSnowPeaks({ scene, solids, at: (x, z) => [gameX, gameZ], floorAt, quality });
//   snow.update(dt);             (the falling and blown snow)
//   snow.boxes                   (their feet, kept clear of: main.js roomFree)
//   snow.spots                   (loot box spots on top: [x, z, y])
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Where and how big (positions in the room's own metres, sizes in game metres: the characters' size).
export const SNOW_PEAKS = {
  peak: { room: [-0.448, 0.041], R: 9.5, H: 28, ledge: 2.6, ridge: { dir: 2.04, L: 22, H: 11, W: 6.5, flat: 8.5 } },
  cliff: { room: [0.204, 0.204], H: 5, top: 5.3 },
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
function snowAndRock(geo, o, { snowT = 0.42, deep = 0.18, rock = 0x8a93a3, rockD = 0x262b34, streak = 1 } = {}) {
  geo.computeVertexNormals();
  const p = geo.attributes.position, n = geo.attributes.normal, snow = new Float32Array(p.count), col = new Float32Array(p.count * 3);
  const c = new THREE.Color(), R1 = new THREE.Color(rock), R2 = new THREE.Color(rockD), s0 = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + o.x, y = p.getY(i) + o.y, z = p.getZ(i) + o.z, ny = n.getY(i);
    const k = fbm(x * 1.7, y * 1.7, z * 1.7, 4);
    const s = sst(snowT, snowT + 0.22, ny + (k - 0.5) * 0.5);
    const crack = Math.pow(ridged(x * 1.1, y * (0.35 * streak + 1 - streak), z * 1.1, 4), 2.2) * 1.3;
    const st = fbm(x * 4, y * 0.5, z * 4, 3);
    c.copy(R1).lerp(R2, Math.min(1, crack * 0.9 + (st - 0.45) * 0.9 + (1 - Math.max(ny, 0)) * 0.15));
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
  const lump = opt.lump ?? 0.5, crack = opt.crack ?? 0.25, fine = per > 2 ? 0.16 : 0;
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
float triH(vec3 p, vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); w /= (w.x + w.y + w.z);
  return texture2D(rockTex, p.zy * 0.32).r * w.x + texture2D(rockTex, p.xz * 0.32).r * w.y + texture2D(rockTex, p.xy * 0.32).r * w.z; }
float h31(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }`)
      // the rock's picture on its own colour; the snow where `snow` (and the picture's high spots) say
      .replace('#include <color_fragment>', `#include <color_fragment>
float rh = triH(vWP, vWN); float sn = smoothstep(0.25, 0.75, vSnow + (rh - 0.4) * 0.6);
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
  const { R, H, ridge: S, ledge } = P, dx = Math.cos(S.dir), dz = Math.sin(S.dir);
  const crest = (u) => (u < S.flat ? S.H : S.H * Math.pow(Math.max(0, 1 - (u - S.flat) / (S.L - S.flat)), 1.1));
  function spire(x, z) {
    const a = Math.atan2(z, x), Reff = R * (0.8 + 0.3 * fbm(Math.cos(a) * 1.5 + 4, 0, Math.sin(a) * 1.5));
    const r = Math.hypot(x, z) / Reff, base = Math.pow(Math.max(0, 1 - r), 1.25);
    if (base <= 0) return -1;
    return H * base * (0.72 + 0.45 * ridged(x * 0.2 + 3, 0, z * 0.2, 4)) + (fbm(x * 0.6, 3, z * 0.6) - 0.5) * 0.8 * base;
  }
  function ridgeAt(x, z) {
    const u = x * dx + z * dz, v = -x * dz + z * dx;
    if (u < 0 || u > S.L) return -1;
    const t = u / S.L, W = S.W * (0.75 + 0.6 * t) * (0.85 + 0.3 * fbm(u * 0.15, 7, 1));
    const c = 1 - (Math.abs(v) / W) ** 2;
    if (c <= 0) return -1;
    const top = crest(u), rough = (fbm(x * 0.5 + 9, 1, z * 0.5) - 0.5) * 2.2 * (1 - c) + (fbm(x * 1.3, 2, z * 1.3) - 0.5) * 0.35;
    return top * Math.pow(c, 0.55) + rough * Math.min(1, top / 3);
  }
  const lu = S.flat - ledge - 1.2, lx = dx * lu, lz = dz * lu;
  function height(x, z) {
    let y = smax(spire(x, z), ridgeAt(x, z), 1.6);
    const dl = Math.hypot(x - lx, z - lz);
    if (dl < ledge + 1.6) y = THREE.MathUtils.lerp(S.H, y, sst(ledge, ledge + 1.6, dl));
    return y < 0 ? -0.2 : y;
  }
  // the way up: along the crest, foot to ledge (for the posts, the rope and tests)
  const pts = [];
  for (let u = S.L - 0.5; u >= lu; u -= 0.5) pts.push({ x: dx * u, z: dz * u, y: height(dx * u, dz * u), u });
  return { height, pts, end: { x: lx, z: lz }, ledgeY: S.H, reach: Math.max(R * 1.2, S.L + 1), dx, dz };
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

// The snow lying round a foot: a low drift whose edge breaks up into the floor (drawn only: too low to trip on).
function drift(R, H, seed, at) {
  const geo = new THREE.PlaneGeometry(R * 2, R * 2, 110, 110);
  geo.rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), r = Math.hypot(x, z) / R;
    const edge = 0.72 + 0.35 * fbm(Math.cos(a) * 2 + seed, seed, Math.sin(a) * 2) + (fbm(x * 0.9, 0, z * 0.9) - 0.5) * 0.25;
    let y = H * sst(edge, edge - 0.25, r) * (0.6 + 0.6 * fbm(x * 0.5 + seed, 1, z * 0.5)) + (fbm(x * 3, 2, z * 3) - 0.5) * 0.02;
    if (r > edge) y = -0.08;
    p.setY(i, y);
  }
  const idx = geo.index.array, keep = [];
  for (let i = 0; i < idx.length; i += 3) if (Math.max(p.getY(idx[i]), p.getY(idx[i + 1]), p.getY(idx[i + 2])) > -0.05) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  geo.setIndex(keep);
  geo.computeVertexNormals();
  const col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(SNOW_C).lerp(SNOW_B, (1 - geo.attributes.normal.getY(i)) * 3 + fbm(p.getX(i) * 2, 0, p.getZ(i) * 2) * 0.15); col.set([c.r, c.g, c.b], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('snow', new THREE.BufferAttribute(new Float32Array(p.count).fill(1), 1));
  geo.translate(at.x, at.y + 0.01, at.z);
  return geo;
}

// A snowy pine: layers of drooping, ragged boughs, a cap of snow on each, a bare trunk at the foot.
// (Its parts go into the merged pine meshes: [boughs, snow, trunk] geometries.)
function pine(H, seed, at, out) {
  const layer = (r, h, s, y, rot) => {
    const g = new THREE.ConeGeometry(r, h, 22, 3, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), yy = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), t = (yy + h / 2) / h;
      const jag = 1 + (fbm(Math.cos(a) * 3 + s, s, Math.sin(a) * 3) - 0.5) * 0.7 + Math.sin(a * 11 + s) * 0.08;
      p.setXYZ(i, x * jag, yy - (1 - t) * h * 0.25 * (jag - 0.7), z * jag);
    }
    g.rotateY(rot); g.translate(at.x, at.y + y, at.z);
    return g;
  };
  const trunk = new THREE.CylinderGeometry(H * 0.025, H * 0.04, H * 0.3, 7);
  trunk.translate(at.x, at.y + H * 0.15, at.z); out[2].push(trunk);
  const L = 8;
  for (let k = 0; k < L; k++) {
    const f = k / L, r = H * (0.27 * (1 - f) + 0.03), y = H * (0.18 + f * 0.78), hh = H * 0.2;
    out[0].push(layer(r, hh, seed + k, y, k * 1.3));
    out[1].push(layer(r * 0.82, hh * 0.45, seed + k + 9, y + hh * 0.22, k * 1.3 + 0.4));
  }
}
const boxGeo = (sx, sy, sz, at, yaw = 0) => { const g = new THREE.BoxGeometry(sx * 2, sy * 2, sz * 2); g.rotateY(yaw); g.translate(at.x, at.y, at.z); return g; };

export function buildSnowPeaks({ scene, solids, at, floorAt, quality = 'high', texture }) {
  const per = quality === 'low' ? 2.2 : quality === 'medium' ? 3 : 3.5; // (the rock's corners per metre)
  const grid = quality === 'low' ? 140 : quality === 'medium' ? 180 : 230; // (the peak's)
  const tex = texture ?? new THREE.TextureLoader().load('/textures/rock.jpg');
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.colorSpace = THREE.NoColorSpace;
  const rockMat = rockMaterial(tex);
  const pineMats = [
    new THREE.MeshStandardMaterial({ color: 0x1d3a2e, roughness: 0.95, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0xeef3f9, roughness: 0.85, side: THREE.DoubleSide }),
    new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 1 }),
  ];
  const iceMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe8f7, roughness: 0.08, transparent: true, opacity: 0.82, clearcoat: 1, envMapIntensity: 1.3 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.9 });
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0x9c8a66, roughness: 1 });
  const root = new THREE.Group(); root.name = 'snow_peaks';
  scene.add(root);
  const drawn = [], hit = [], pines = [[], [], []], ice = [], posts = [];
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const boxes = [], spots = [];

  // ---- the peak ----
  const P = SNOW_PEAKS.peak, [px, pz] = at(...P.room), py = floorAt(px, pz);
  const shape = peakShape(P), po = V(px, py, pz);
  const peakGeo = snowAndRock(heightGrid(shape.height, shape.reach, grid), po, { snowT: 0.16, deep: 0.14, rock: 0x77706b, rockD: 0x2c2827, streak: 0.3 });
  peakGeo.translate(px, py, pz); drawn.push(peakGeo);
  const peakHit = heightGrid(shape.height, shape.reach, 84); peakHit.translate(px, py, pz); hit.push(peakHit);
  drawn.push(drift(P.R * 1.6, 0.25, 7, po));
  drawn.push(drift(10, 0.22, 9, V(px + shape.dx * 17, py, pz + shape.dz * 17)));
  // Posts and a rope along one side of the ridge's crest, so the way up reads from below.
  const ropePts = [];
  for (let i = 2; i < shape.pts.length - 2; i += 5) {
    const q = shape.pts[i], ox = -shape.dz * 1.7, oz = shape.dx * 1.7;
    const x = q.x + ox, z = q.z + oz, y = shape.height(x, z);
    const g = new THREE.CylinderGeometry(0.05, 0.06, 1.1, 6); g.rotateZ((hs(i, 1, 2) - 0.5) * 0.15); g.translate(px + x, py + y + 0.45, pz + z); posts.push(g);
    ropePts.push(V(px + x, py + y + 0.92, pz + z));
  }
  if (ropePts.length > 2) {
    const sag = [];
    for (let i = 0; i < ropePts.length - 1; i++) { const a = ropePts[i], b = ropePts[i + 1]; for (let k = 0; k < 6; k++) { const t = k / 6; sag.push(a.clone().lerp(b, t).add(V(0, -Math.sin(t * Math.PI) * 0.18, 0))); } }
    sag.push(ropePts[ropePts.length - 1]);
    posts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sag), sag.length * 3, 0.025, 5));
  }
  // the ledge: a loot box, and a lone pine on its back edge
  const lx = px + shape.end.x, lz = pz + shape.end.z, ly = py + shape.ledgeY;
  spots.push([lx, lz, ly + 1]);
  pine(3.2, 31, V(lx + shape.dz * 1.6, ly - 0.05, lz - shape.dx * 1.6), pines);
  // pines in clumps round its foot
  for (const [a, r, h] of [[3.3, 1.02, 3.4], [3.45, 1.1, 2.6], [3.2, 1.12, 2.2], [4.6, 1.0, 3.0], [4.75, 1.08, 2.4], [0.4, 1.06, 2.8], [5.6, 1.04, 2.6]]) {
    const x = Math.cos(a) * P.R * r, z = Math.sin(a) * P.R * r;
    pine(h, a * 10, V(px + x, py + Math.max(0, shape.height(x, z)) - 0.05, pz + z), pines);
  }
  for (const [u, v, h] of [[15, -5.2, 2.6], [16.5, -5.8, 2.0], [17, 6.2, 2.8], [18.6, 5.6, 2.2], [12, 5.2, 2.4]]) {
    const x = shape.dx * u - shape.dz * v, z = shape.dz * u + shape.dx * v;
    pine(h, u * 7 + v, V(px + x, py + Math.max(0, shape.height(x, z)) - 0.1, pz + z), pines);
  }
  boxes.push(new THREE.Box3(V(px - P.R, py, pz - P.R), V(px + P.R, py + P.H, pz + P.R)));
  { const fx = px + shape.dx * P.ridge.L * 0.6, fz = pz + shape.dz * P.ridge.L * 0.6; boxes.push(new THREE.Box3(V(fx - 6, py, fz - 6), V(fx + 6, py + P.ridge.H, fz + 6))); }

  // ---- the cliff ----
  const C = SNOW_PEAKS.cliff, [cx, cz] = at(...C.room), cy = floorAt(cx, cz), co = V(cx, cy, cz), HT = C.H;
  const blocks = []; // [sx, sy, sz, at (in the cliff), yaw, seed, opt]
  blocks.push([5.0, 1.1, 4.3, V(0, HT - 0.8, 0), 0, 3, { box: 0.25, lump: 0.4, crack: 0.3, snowT: 0.3, deep: 0.3 }]); // the top
  blocks.push([5.0, HT * 0.5, 4.2, V(0, HT * 0.45, 0), 0, 5, { box: 0.2, lump: 0.6, crack: 0.4 }]); // its core
  for (let k = 0; k < 26; k++) { // the tall columns round it
    const a = k / 26 * Math.PI * 2 + rnd() * 0.1, hh = HT * (0.32 + rnd() * 0.18), w = 0.9 + rnd() * 0.7;
    blocks.push([w, hh, w * (0.8 + rnd() * 0.4), V(Math.cos(a) * 5.2, hh - 0.05, Math.sin(a) * 4.4), -a, k * 7, { box: 0.1, lump: 0.45, crack: 0.3, deep: 0.22 }]);
  }
  for (let k = 0; k < 14; k++) { // the broken step below them (not where the stairs go)
    const a = rnd() * Math.PI * 2, hh = 0.7 + rnd() * 1.1, w = 1 + rnd() * 1.1, x = Math.cos(a) * 6.4, z = Math.sin(a) * 5.6;
    if (x > 4.5 && z > -5.5) continue;
    blocks.push([w, hh, w, V(x, hh * 0.8, z), rnd() * 3, 50 + k, { box: 0.14, lump: 0.45, snowT: 0.35, deep: 0.22 }]);
  }
  // The steps: rock slabs up the cliff's right side, front to back, onto a landing at the top's height.
  const STEP = { x: 7.8, w: 1.2, z0: 8.2, n: 11, run: 1.0 }, rise = C.top / STEP.n;
  for (let i = 0; i < STEP.n; i++) {
    const top = (i + 1) * rise, z = STEP.z0 - i * STEP.run;
    blocks.push([STEP.w, top / 2, STEP.run / 2 + 0.03, V(STEP.x, top / 2, z), 0, 70 + i, { box: 0.12, lump: 0.06, crack: 0.05, fine: 0.3, snowT: 0.35, deep: 0.08 }, 'step']);
  }
  const landZ = STEP.z0 - STEP.n * STEP.run - 0.6;
  blocks.push([2.4, C.top / 2, 1.2, V(STEP.x - 1.2, C.top / 2, landZ), 0, 90, { box: 0.12, lump: 0.06, crack: 0.05, fine: 0.3, snowT: 0.35, deep: 0.08 }, 'step']);
  // cover up on top: three big boulders
  for (const [x, z, s] of [[-2.2, 1.6, 1.0], [1.8, -1.7, 1.2], [2.6, 2.0, 0.8]]) blocks.push([s * 1.2, s * 0.8, s, V(x, C.top + s * 0.55, z), rnd() * 3, 120 + x, { box: 0.95, lump: 0.45, crack: 0.12, snowT: 0.3, deep: 0.15 }]);
  // boulders round its foot
  for (let k = 0; k < 22; k++) {
    const a = rnd() * Math.PI * 2, r = 7.2 + rnd() * 3.2, s = 0.25 + rnd() * 0.6, x = Math.cos(a) * r, z = Math.sin(a) * r * 0.9;
    if (Math.abs(x - STEP.x) < 2 && z > -4 && z < STEP.z0 + 2) continue;
    blocks.push([s * (1 + rnd() * 0.5), s * 0.75, s, V(x, s * 0.45, z), rnd() * 3, 90 + k, { box: 0.95, lump: 0.35, crack: 0.05, snowT: 0.3, deep: 0.1 }, s < 0.45 ? 'small' : '']);
  }
  for (const [sx, sy, sz, a, yaw, seed, opt, kind] of blocks) {
    const g = rockBlock(sx, sy, sz, a, yaw, seed, opt, per);
    g.translate(cx, cy, cz);
    snowAndRock(g, V(0, 0, 0), opt);
    drawn.push(g);
    if (kind === 'step') hit.push(boxGeo(sx, sy, sz, V(cx + a.x, cy + a.y, cz + a.z), yaw)); // (exact: the treads are what you stand on)
    else if (kind !== 'small') { const h = rockBlock(sx, sy, sz, a, yaw, seed, { ...opt, fine: 0 }, 1); h.translate(cx, cy, cz); hit.push(h); }
  }
  drawn.push(drift(14, 0.25, 2, co));
  spots.push([cx + 0.3, cz - 0.2, cy + C.top + 1]);
  // Icicles under the top's overhanging edge.
  for (let k = 0; k < 70; k++) {
    const a = rnd() * Math.PI * 2, x = Math.cos(a) * 4.9, z = Math.sin(a) * 4.2, l = 0.25 + rnd() * rnd() * 1.2;
    if (x > 5 && z > -5) continue;
    const g = new THREE.ConeGeometry(0.05 + l * 0.05, l, 5); g.rotateX(Math.PI); g.translate(cx + x, cy + HT - 1.75 - l / 2, cz + z); ice.push(g);
  }
  // pines up on top and in clumps round the foot
  for (const [x, z, s, y] of [[-3.6, -2.4, 3.1], [-2.6, -3.1, 2.3], [3.2, -2.6, 3.4], [-4.0, 0.5, 2.0], [0.5, 3.0, 1.7], [-1.0, -3.4, 1.9],
    [7.5, -6.5, 2.4, 0], [8.8, -5.2, 1.8, 0], [-7.6, 5.5, 2.6, 0], [-8.6, 4.2, 2.0, 0], [2.0, 8.6, 2.2, 0]]) {
    pine(s, x * 3 + z, V(cx + x, cy + (y ?? C.top + 0.1), cz + z), pines);
  }
  boxes.push(new THREE.Box3(V(cx - 7.5, cy, cz - 6.5), V(cx + 9.5, cy + C.top, cz + 9.5)));

  // ---- one mesh of each ----
  const mesh = (geos, mat, shadow = true) => {
    const m = new THREE.Mesh(mergeGeometries(geos, false), mat);
    m.castShadow = shadow; m.receiveShadow = true; root.add(m); return m;
  };
  const norm = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'snow'].includes(k)) g.deleteAttribute(k); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
  mesh(drawn.map(norm), rockMat);
  const plain = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal'].includes(k)) g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  pines.forEach((gs, i) => gs.length && mesh(gs.map(plain), pineMats[i]));
  if (ice.length) mesh(ice.map(plain), iceMat, false);
  if (posts.length) { const tube = posts.pop(); mesh(posts.map(plain), woodMat); mesh([plain(tube)], ropeMat); }
  // What stops you: the plain shapes, and each pine's trunk (a thin post: shots pass its boughs).
  for (const t of pines[2]) { t.computeBoundingBox(); const b = t.boundingBox; hit.push(boxGeo(0.12, (b.max.y - b.min.y) / 2 + 0.6, 0.12, V((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2 + 0.6, (b.min.z + b.max.z) / 2))); }
  const bare = (g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k); return g.index ? g.toNonIndexed() : g; };
  const solid = new THREE.Mesh(mergeGeometries(hit.map(bare), false), new THREE.MeshBasicMaterial());
  solid.name = 'snow_peaks_collide'; solid.visible = false;
  root.add(solid);
  root.updateMatrixWorld(true);
  solids.add(solid);

  // ---- the falling snow, and the snow blown off the peak's tip ----
  const dot = softDot();
  const mid = V((px + cx) / 2, py, (pz + cz) / 2), FALL = { n: quality === 'low' ? 500 : 1100, r: 34, h: 44 };
  const fp = new Float32Array(FALL.n * 3), fs = new Float32Array(FALL.n);
  for (let i = 0; i < FALL.n; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * FALL.r; fp.set([mid.x + Math.cos(a) * r, mid.y + rnd() * FALL.h, mid.z + Math.sin(a) * r], i * 3); fs[i] = rnd(); }
  const fallGeo = new THREE.BufferGeometry(); fallGeo.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fallMat = flakeMaterial(dot, 0.16, 0.9, 0xffffff, 14), fall = new THREE.Points(fallGeo, fallMat);
  fall.frustumCulled = false; root.add(fall);
  const tip = V(px, py + P.H * 0.97, pz), BLOW = { n: 160, life: 3.2 };
  const bp = new Float32Array(BLOW.n * 3), bage = new Float32Array(BLOW.n), bv = new Float32Array(BLOW.n * 3);
  const spawnBlow = (i) => { bp.set([tip.x + (rnd() - 0.5) * 1.5, tip.y - rnd() * 3, tip.z + (rnd() - 0.5) * 1.5], i * 3); bv.set([2.2 + rnd() * 1.6, 0.2 + rnd() * 0.5, (rnd() - 0.5) * 0.8], i * 3); bage[i] = 0; };
  for (let i = 0; i < BLOW.n; i++) { spawnBlow(i); bage[i] = rnd() * BLOW.life; }
  const blowGeo = new THREE.BufferGeometry(); blowGeo.setAttribute('position', new THREE.BufferAttribute(bp, 3));
  const blowMat = flakeMaterial(dot, 0.9, 0.35, 0xf2f6ff, 40);
  const blow = new THREE.Points(blowGeo, blowMat); blow.frustumCulled = false; root.add(blow);
  let time = 0;
  function update(dt, renderer) {
    dt = Math.min(dt, 0.1); time += dt;
    if (renderer) { const k = renderer.domElement.height / 2; fallMat.uniforms.uScale.value = blowMat.uniforms.uScale.value = k; }
    for (let i = 0; i < FALL.n; i++) {
      const o = i * 3;
      fp[o + 1] -= dt * (1.1 + fs[i] * 0.8);
      fp[o] += Math.sin(time * 0.9 + fs[i] * 20) * dt * 0.35; fp[o + 2] += Math.cos(time * 0.7 + fs[i] * 13) * dt * 0.3;
      if (fp[o + 1] < mid.y) fp[o + 1] += FALL.h;
    }
    fallGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < BLOW.n; i++) {
      bage[i] += dt;
      if (bage[i] > BLOW.life) spawnBlow(i);
      const o = i * 3; bp[o] += bv[o] * dt; bp[o + 1] += bv[o + 1] * dt; bp[o + 2] += bv[o + 2] * dt;
    }
    blowGeo.attributes.position.needsUpdate = true;
  }
  const api = { root, boxes, spots, update, trail: shape.pts.map((q) => V(px + q.x, py + q.y, pz + q.z)), stairs: V(cx + STEP.x, cy, cz + STEP.z0 + 1.5), ledge: V(lx, ly, lz), top: V(cx, cy + C.top, cz), peak: V(px, py, pz) };
  root.userData.snow = api; // (for tests and tools)
  return api;
}
