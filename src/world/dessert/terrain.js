// Dessert, PHASE 1: the terrain, the site's edge and the base it stands on.
//
// The ground is one continuous mesh inside the site's outline (masterplan.js SITE_OUTLINE_PX, smoothed, with
// small bites taken out of the edge for erosion): rings from the middle out to the edge, so the edge is
// followed exactly and nothing is a rectangle. Where buildings, lanes, the open spaces and the wells will
// stand it is level at Z = 0. In between it rises into low sandy humps (a few centimetres to about 0.2 m),
// and along most of the edge it lifts into a low worn berm. Below the edge the base drops 2.8 m (the sheets'
// "base thickness") as a layered sandstone cliff, to the desert floor round the village.
//
// Plan coordinates are metres, X east, Y north (masterplan.js); three.js is Y-up, so a plan point (x, y) at
// height h is the vector (x, h, -y).
import * as THREE from 'three';
import * as P from './masterplan.js';
import { cutWellHoles } from './holes.js';
import { townOn } from './town.js';

export const BASE = 2.8; // the base's thickness under the ground (m): sheets 04-07
const RINGS_VILLAGE = 64; // ground rings from the middle to the edge (the town: 1.5x, its rings 1.33x as far apart)
const SPOKES = 400; // round the edge (about 0.45 m apart)
const EDGE_IN = 0.6; // how far inside the edge you are kept (m)

// Deterministic value noise and fbm, so the terrain is the same on every load.
function hash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y, seed = 1) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed), c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const fbm = (x, y, seed = 1, oct = 4) => { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * noise(x * f, y * f, seed + i * 17); n += a; a *= 0.5; f *= 2; } return s / n; };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

// The site's edge: the traced outline in metres, smoothed (Catmull-Rom), then read as a distance from the
// middle for each direction (it is star-shaped round the middle), with erosion: small irregular bites.
function edgeRadii(scaleName) {
  const pts = P.SITE_OUTLINE_PX.map((p) => new THREE.Vector2(...P.toWorld(p, P.SCALES[scaleName])));
  // (a closed Catmull-Rom: SplineCurve is open, so it runs through two points past each end, sampled between)
  const loop = new THREE.SplineCurve([pts.at(-2), pts.at(-1), ...pts, pts[0], pts[1]]);
  const n = pts.length, poly = [];
  for (let i = 0; i <= n * 24; i++) poly.push(loop.getPoint((2 + (i / (n * 24)) * n) / (n + 3)));
  const R = new Float32Array(SPOKES);
  for (let s = 0; s < SPOKES; s++) {
    const a = (s / SPOKES) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let best = 0;
    for (let i = 0; i + 1 < poly.length; i++) {
      const p = poly[i], q = poly[i + 1], ex = q.x - p.x, ey = q.y - p.y, den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (p.x * ey - p.y * ex) / den, u = (p.x * dy - p.y * dx) / den;
      if (t > 0 && u >= 0 && u <= 1) best = Math.max(best, t);
    }
    // Erosion: a gentle wobble and the odd deeper bite (up to about 0.7 m), seen best from above.
    const bite = Math.max(0, fbm(s * 0.09, 3.1, 7, 3) - 0.58) * 2.4 + (fbm(s * 0.35, 9.7, 11, 2) - 0.5) * 0.35;
    R[s] = best - bite;
  }
  // Every building stands at least CLEAR metres inside the edge (and the edge only bulges out where one would
  // otherwise come too close, eased over the neighbouring spokes so it stays smooth).
  const CLEAR = 1.4, need = new Float32Array(SPOKES);
  for (const b of P.BUILDINGS) {
    const c = P.placed(b, scaleName), a = (b.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
      if (i > 0 && i < 20 && j > 0 && j < 20) continue; // (the outline of the footprint is enough)
      const u = i / 20 - 0.5, v = j / 20 - 0.5;
      const x = c[0] + u * b.w * ca - v * b.d * sa, y = c[1] + u * b.w * sa + v * b.d * ca;
      const k = Math.round(((Math.atan2(y, x) / (Math.PI * 2)) % 1 + 1) % 1 * SPOKES) % SPOKES;
      need[k] = Math.max(need[k], Math.hypot(x, y) + CLEAR);
    }
  }
  // (and every open space stands at least SPACE_CLEAR inside it: phase 4, for the Central Courtyard)
  const SPACE_CLEAR = 0.9;
  for (const sp of P.SPACES) {
    if (sp.id === 'COURT_B05') continue; // (inside its house)
    const c = P.placed(sp, scaleName), a = (sp.rot * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let i = 0; i <= 20; i++) for (let j = 0; j <= 20; j++) {
      if (i > 0 && i < 20 && j > 0 && j < 20) continue;
      const u = i / 20 - 0.5, v = j / 20 - 0.5;
      const x = c[0] + u * sp.w * ca - v * sp.d * sa, y = c[1] + u * sp.w * sa + v * sp.d * ca;
      const k = Math.round(((Math.atan2(y, x) / (Math.PI * 2)) % 1 + 1) % 1 * SPOKES) % SPOKES;
      need[k] = Math.max(need[k], Math.hypot(x, y) + SPACE_CLEAR);
    }
  }
  const SPREAD = 14;
  const out = Float32Array.from(R);
  for (let k = 0; k < SPOKES; k++) {
    if (!need[k]) continue;
    for (let o = -SPREAD; o <= SPREAD; o++) {
      const j = (k + o + SPOKES) % SPOKES, f = 0.5 + 0.5 * Math.cos((o / (SPREAD + 1)) * Math.PI);
      out[j] = Math.max(out[j], R[j] + (need[k] - R[k]) * f);
    }
  }
  return out;
}
const radiusAt = (R, a) => {
  const f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * SPOKES, i = Math.floor(f), t = f - i;
  return R[i % SPOKES] * (1 - t) + R[(i + 1) % SPOKES] * t;
};

// How level the ground must be at a plan point: 0 where something will stand or be walked (buildings with a
// metre round them, lanes, open spaces, wells), easing to 1 a couple of metres away.
function levelMask(scaleName) {
  const rects = [
    ...P.BUILDINGS.map((b) => ({ at: P.placed(b, scaleName), rot: b.rot, w: b.w, d: b.d, pad: 1.0, ease: 2.5 })),
    ...P.SPACES.filter((s) => s.id !== 'COURT_B05').map((s) => ({ at: P.placed(s, scaleName), rot: s.rot, w: s.w, d: s.d, pad: 0.3, ease: 2.0 })),
  ].map((r) => ({ ...r, c: Math.cos((-r.rot * Math.PI) / 180), s: Math.sin((-r.rot * Math.PI) / 180) }));
  const lanes = [...P.LANES, ...P.ALLEYS].flatMap((l) => P.lanePaths(l, scaleName).map((p) => ({ pts: p, half: l.width[1] / 2 + 0.3 })));
  const wells = P.WELLS.map((w) => ({ at: P.toWorld(w.px, P.SCALES[scaleName]), r: w.dia / 2 + 1.2 }));
  return (x, y) => {
    let m = 1;
    for (const r of rects) {
      const dx = x - r.at[0], dy = y - r.at[1], u = Math.abs(dx * r.c - dy * r.s) - r.w / 2, v = Math.abs(dx * r.s + dy * r.c) - r.d / 2;
      const d = Math.hypot(Math.max(u, 0), Math.max(v, 0)) - r.pad;
      if (d < r.ease) m = Math.min(m, smooth(0, r.ease, d));
      if (m === 0) return 0;
    }
    for (const L of lanes) for (let k = 0; k + 1 < L.pts.length; k++) {
      const [ax, ay] = L.pts[k], [bx, by] = L.pts[k + 1], ex = bx - ax, ey = by - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey || 1)));
      const d = Math.hypot(x - ax - t * ex, y - ay - t * ey) - L.half;
      if (d < 2) m = Math.min(m, smooth(0, 2, d));
      if (m === 0) return 0;
    }
    for (const w of wells) { const d = Math.hypot(x - w.at[0], y - w.at[1]) - w.r; if (d < 1.5) m = Math.min(m, smooth(0, 1.5, d)); }
    return m;
  };
}

// Painted textures (canvas, tiling): sand with grains and pebbles, and the cliff's sandstone strata.
function canvasTex(size, draw) {
  if (typeof document === 'undefined') return null; // (built outside a browser, for the tests: no textures)
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  draw(cv.getContext('2d'), size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function sandTexture() {
  return canvasTex(512, (x, S) => {
    x.fillStyle = '#dcc394'; x.fillRect(0, 0, S, S);
    const img = x.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const p = i / 4, px = p % S, py = (p / S) | 0;
      const g = (hash(px, py, 3) - 0.5) * 26; // fine grains
      const m = (fbm(px / 64, py / 64, 5, 3) - 0.5) * 30; // soft patches (wrapping is close enough at this size)
      const r = (fbm(px / 9, py / 22, 9, 2) - 0.5) * 10; // dry soil streaks
      d[i] += g + m + r; d[i + 1] += g + m * 0.9 + r; d[i + 2] += g * 0.8 + m * 0.7 + r * 0.8;
    }
    x.putImageData(img, 0, 0);
    // Pebbles and small stones (drawn wrapping round so the texture tiles).
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 260; k++) {
      const cx = rnd() * S, cy = rnd() * S, r = 1 + rnd() * rnd() * 5, tone = 120 + rnd() * 80;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        x.fillStyle = `rgba(60,45,30,0.25)`; x.beginPath(); x.ellipse(cx + ox + 1, cy + oy + 1.2, r, r * 0.75, 0, 0, Math.PI * 2); x.fill();
        x.fillStyle = `rgb(${tone + 30},${tone + 14},${tone - 10})`; x.beginPath(); x.ellipse(cx + ox, cy + oy, r, r * 0.75, rnd() * 3, 0, Math.PI * 2); x.fill();
      }
    }
  });
}
function cliffTexture() {
  return canvasTex(512, (x, S) => {
    // Horizontal strata of sandstone and packed soil, each a little different, wavy and cracked.
    let y = 0, seed = 21;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tones = ['#c9a873', '#b08a5a', '#d9bd8e', '#9f7a50', '#c4a070', '#8d6a45', '#e0c79c'];
    while (y < S) {
      const h = 14 + rnd() * 46, c = tones[Math.floor(rnd() * tones.length)];
      x.fillStyle = c;
      x.beginPath(); x.moveTo(0, y);
      for (let px = 0; px <= S; px += 16) x.lineTo(px, y + Math.sin((px / S) * Math.PI * 2 * (1 + Math.floor(rnd() * 2))) * 3);
      x.lineTo(S, y + h + 4); x.lineTo(0, y + h + 4); x.closePath(); x.fill();
      x.strokeStyle = 'rgba(70,50,30,0.35)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(0, y + h); x.lineTo(S, y + h); x.stroke();
      y += h;
    }
    const img = x.getImageData(0, 0, S, S), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const p = i / 4, n = (hash(p % S, (p / S) | 0, 8) - 0.5) * 30; d[i] += n; d[i + 1] += n; d[i + 2] += n * 0.8; }
    x.putImageData(img, 0, 0);
    x.strokeStyle = 'rgba(60,40,25,0.4)'; x.lineWidth = 1;
    for (let k = 0; k < 60; k++) { const cx = rnd() * S, cy = rnd() * S; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + (rnd() - 0.5) * 8, cy + 6 + rnd() * 20); x.stroke(); }
  });
}

// Builds the terrain. Returns { group, ground (the walkable mesh), heightAt(x, y) (plan metres), inside(x, y),
// keepIn(pos3) (moves a three.js position back inside the edge), outline [[x, y]] (plan metres) }.
export function buildTerrain({ scaleName = P.SITE.use } = {}) {
  const R = edgeRadii(scaleName), level = levelMask(scaleName);
  // The height of the ground at a plan point (>= 0: the game's floor is never below 0).
  const heightAt = (x, y) => {
    const a = Math.atan2(y, x), r = Math.hypot(x, y), edge = radiusAt(R, a), toEdge = edge - r;
    const hump = Math.max(0, fbm(x / 11 + 3, y / 11 - 2, 2, 4) - 0.42) * 0.55 + fbm(x / 2.5, y / 2.5, 4, 2) * 0.035;
    // The berm: a low worn lip along the edge, broken in places (erosion gullies).
    const lip = smooth(3.2, 0.9, toEdge) * smooth(-0.1, 0.5, toEdge) * (0.06 + 0.2 * smooth(0.35, 0.7, fbm(a * 6, 1.3, 13, 3)));
    return Math.max(0, (hump + lip) * level(x, y));
  };

  // The ground: rings out to the edge.
  const RINGS = townOn() ? Math.round(RINGS_VILLAGE * 1.5) : RINGS_VILLAGE;
  const pos = [], col = [], idx = [];
  const tint = new THREE.Color(), dark = new THREE.Color(0xb59b70), light = new THREE.Color(0xfff6e4);
  const vert = (x, y) => {
    const h = heightAt(x, y);
    pos.push(x, h, -y);
    // Colour: worn darker patches and pale wind-blown sand, kept subtle (the texture carries the grain).
    const w = fbm(x / 7, y / 7, 31, 3), pale = smooth(0.55, 0.75, fbm(x / 5 + 9, y / 5, 37, 3));
    tint.setRGB(1, 1, 1).lerp(dark, smooth(0.5, 0.25, w) * 0.35).lerp(light, pale * 0.25 + Math.min(1, h * 2) * 0.15);
    col.push(tint.r, tint.g, tint.b);
  };
  vert(0, 0);
  for (let j = 1; j <= RINGS; j++) {
    const t = j / RINGS;
    for (let s = 0; s < SPOKES; s++) { const a = (s / SPOKES) * Math.PI * 2, r = radiusAt(R, a) * t; vert(Math.cos(a) * r, Math.sin(a) * r); }
  }
  const at = (j, s) => (j === 0 ? 0 : 1 + (j - 1) * SPOKES + (s % SPOKES));
  // (wound anticlockwise in plan, which is anticlockwise seen from above in three.js: facing up)
  for (let s = 0; s < SPOKES; s++) idx.push(0, at(1, s), at(1, s + 1));
  for (let j = 1; j < RINGS; j++) for (let s = 0; s < SPOKES; s++) {
    const a = at(j, s), b = at(j, s + 1), c = at(j + 1, s), d = at(j + 1, s + 1);
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  cutWellHoles(g, scaleName); // (phase 4: open over the wells' shafts; their stone rings cover the cut)
  // UVs from the plan position (the texture tiles every 4 m, the same whatever the ring spacing).
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < pos.length / 3; i++) { uv[i * 2] = pos[i * 3] / 4; uv[i * 2 + 1] = pos[i * 3 + 2] / 4; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const sandMat = new THREE.MeshStandardMaterial({ map: sandTexture(), vertexColors: true, roughness: 0.97, metalness: 0 });
  const ground = new THREE.Mesh(g, sandMat);
  ground.name = 'TERRAIN_GROUND';
  ground.receiveShadow = true;

  // The base's side: from the edge down BASE metres, in layers that step in and out a little (strata), and a
  // rounded lip at the top. Seen only (you are kept inside the edge).
  const ROWS = 28, cp = [], cuv = [], ci = [];
  let along = 0;
  const edgePt = (s) => { const a = (s / SPOKES) * Math.PI * 2, r = radiusAt(R, a); return [Math.cos(a) * r, Math.sin(a) * r, a, r]; };
  for (let s = 0; s <= SPOKES; s++) {
    const [x, y, a, r] = edgePt(s);
    if (s > 0) { const [px, py] = edgePt(s - 1); along += Math.hypot(x - px, y - py); }
    const top = heightAt(x * 0.9999, y * 0.9999);
    for (let k = 0; k <= ROWS; k++) {
      const t = k / ROWS, yy = top - (top + BASE) * t;
      // Out (+) or in (-) from the edge: a rounded lip, then strata ledges, and a slight flare at the foot.
      // Strata: each band juts out or is cut back by its own amount (steps, not a smooth wave), varying slowly
      // round the edge; gullies cut in here and there from the top; the foot flares into a scree slope.
      const band = Math.floor(t * 7 + fbm(a * 2, 0.5, 47, 2) * 1.5);
      const ledge = (hash(band, Math.floor(a * 3), 41) - 0.5) * 0.9 * (0.6 + 0.8 * fbm(a * 4, band, 43, 2));
      const gully = -Math.max(0, fbm(a * 22, 2.2, 45, 2) - 0.62) * 3.2 * (1 - t * 0.6);
      const out = -0.25 * Math.sin(Math.min(1, t * 5) * Math.PI / 2) * (1 - t) + (ledge + (fbm(a * 30, t * 12, 49, 2) - 0.5) * 0.3) * smooth(0.04, 0.2, t) + gully + 0.6 * t * t * t;
      const rr = r + out;
      cp.push(Math.cos(a) * rr, yy, -Math.sin(a) * rr);
      cuv.push(along / 3, (yy + BASE) / 3);
    }
  }
  for (let s = 0; s < SPOKES; s++) for (let k = 0; k < ROWS; k++) {
    const a = s * (ROWS + 1) + k, b = a + ROWS + 1;
    ci.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
  cg.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  cg.setIndex(ci);
  cg.computeVertexNormals();
  const cliff = new THREE.Mesh(cg, new THREE.MeshStandardMaterial({ map: cliffTexture(), roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
  cliff.name = 'BASE_CLIFF';
  cliff.userData.ghost = true;
  cliff.castShadow = cliff.receiveShadow = true;

  // Fallen rocks round the foot of the base and a few on its ledges (seen only).
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0xb28f62, roughness: 0.95, flatShading: true });
  const ROCKS = 150, rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
  rocks.name = 'BASE_ROCKS';
  rocks.userData.ghost = true;
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), v3 = new THREE.Vector3(), e = new THREE.Euler();
  for (let i = 0; i < ROCKS; i++) {
    const a = hash(i, 1, 51) * Math.PI * 2, r = radiusAt(R, a) + 0.3 + hash(i, 2, 51) * 1.6, sz = 0.15 + hash(i, 3, 51) ** 2 * 0.55;
    v3.set(Math.cos(a) * r, -BASE + sz * 0.4, -Math.sin(a) * r);
    q.setFromEuler(e.set(hash(i, 4, 51) * 3, hash(i, 5, 51) * 3, hash(i, 6, 51) * 3));
    sc.set(sz * (1 + hash(i, 7, 51)), sz * 0.7, sz);
    rocks.setMatrixAt(i, m4.compose(v3, q, sc));
  }
  rocks.castShadow = rocks.receiveShadow = true;

  // Loose pebbles on the ground, kept off where buildings and lanes go (seen only).
  const pebbleGeo = new THREE.DodecahedronGeometry(1, 0);
  const pebbleMat = new THREE.MeshStandardMaterial({ color: 0xa88c66, roughness: 0.95, flatShading: true });
  const PEBBLES = 700, pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, PEBBLES);
  pebbles.name = 'TERRAIN_PEBBLES';
  pebbles.userData.ghost = true;
  let n = 0;
  for (let i = 0; n < PEBBLES && i < PEBBLES * 6; i++) {
    const a = hash(i, 1, 61) * Math.PI * 2, r = Math.sqrt(hash(i, 2, 61)) * (radiusAt(R, a) - 0.4), x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (level(x, y) < 0.3 && hash(i, 9, 61) > 0.15) continue; // (a few stray ones on the open ground near things)
    const sz = 0.025 + hash(i, 3, 61) ** 3 * 0.09;
    v3.set(x, heightAt(x, y) + sz * 0.2, -y);
    q.setFromEuler(e.set(hash(i, 4, 61) * 3, hash(i, 5, 61) * 3, 0));
    sc.set(sz * (1 + hash(i, 7, 61) * 0.6), sz * 0.55, sz);
    pebbles.setMatrixAt(n++, m4.compose(v3, q, sc));
  }
  pebbles.count = n;
  pebbles.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'TERRAIN';
  group.add(ground, cliff, rocks, pebbles);
  const boundary = new THREE.Group();
  boundary.name = 'SITE_BOUNDARY';
  const outline = [];
  for (let s = 0; s < SPOKES; s++) { const [x, y] = edgePt(s); outline.push([x, y]); }
  boundary.userData.outline = outline;

  // Kept inside: a three.js position (x, -y) moved back inside the edge (EDGE_IN m in), along the spoke.
  const keepIn = (p) => {
    const x = p.x, y = -p.z, a = Math.atan2(y, x), r = Math.hypot(x, y), lim = radiusAt(R, a) - EDGE_IN;
    if (r > lim) { const k = lim / r; p.x = x * k; p.z = -y * k; }
  };
  const inside = (x, y, pad = 0) => Math.hypot(x, y) < radiusAt(R, Math.atan2(y, x)) - EDGE_IN - pad;
  return { group, boundary, ground, heightAt, inside, keepIn, outline, radius: (a) => radiusAt(R, a) };
}
