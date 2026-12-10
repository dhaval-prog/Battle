// Dessert, PHASE 2: the road network, alleys and paths.
//
// One mesh per lane (and per piece, for a lane drawn in pieces), named by its id under ROAD_NETWORK, built
// from the masterplan's fitted centre lines (masterplan.js LANES, lanePaths): to move, widen or reroute a
// lane, change it there (and refit: tools/dessert/plan-fit.mjs); the terrain levels itself under it.
//
// Each lane is compacted desert earth laid on the ground: its fitted line with the corners rounded (so it
// keeps its bends and still meets the lanes it joins at their shared points), its width
// wandering within the range the blueprint gives (never narrower than the narrow end, and never wider than
// the room between the buildings either side allows), its edges irregular and fading into the sand. Its
// texture: packed earth with a worn walking track down the middle, footprints, and small stones. No kerbs,
// paving or markings. The lanes are solid (walked on, 2 cm above the ground).
import * as THREE from 'three';
import * as P from './masterplan.js';
import { cutWellHoles } from './holes.js';

const STEP = 0.25; // metres between cross-sections along a lane
const ROUND = 1.2; // corners rounded over at most this far either side (m)
const FADE = 0.35; // the soft edge outside a lane's width (m), where it fades into the sand
const LIFT = 0.02; // laid this far above the ground (m)
const TILE = 4; // the texture repeats every TILE metres along a lane

function hash(ix, iy, seed) {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
const noise1 = (x, seed) => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return hash(i, 0, seed) * (1 - s) + hash(i + 1, 0, seed) * s; };

// Room to either side of a point: the distance from (x, y) to the nearest building footprint (plan metres).
function clearance(scaleName) {
  const rects = P.BUILDINGS.map((b) => {
    const [cx, cy] = P.placed(b, scaleName), a = (-b.rot * Math.PI) / 180;
    return { cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2 };
  });
  return (x, y) => {
    let best = Infinity;
    for (const r of rects) {
      const dx = x - r.cx, dy = y - r.cy;
      const u = Math.abs(dx * r.c - dy * r.s) - r.hw, v = Math.abs(dx * r.s + dy * r.c) - r.hd;
      best = Math.min(best, u > 0 || v > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v));
    }
    return best;
  };
}

// The packed-earth texture (a canvas, tiling along the lane): u across the lane (0 to 1, edge to edge), v along.
let _tex = null;
function earthTexture() {
  if (_tex || typeof document === 'undefined') return _tex;
  const S = 512, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const x = cv.getContext('2d');
  x.fillStyle = '#c4a173'; x.fillRect(0, 0, S, S);
  const img = x.getImageData(0, 0, S, S), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const p = i / 4, px = p % S, py = (p / S) | 0, u = px / S;
    const grain = (hash(px, py, 5) - 0.5) * 22;
    // The worn track: darker and smoother down the middle, a second fainter one beside it.
    const track = Math.exp(-(((u - 0.47) / 0.14) ** 2)) * 16 + Math.exp(-(((u - 0.7) / 0.06) ** 2)) * 6;
    const blot = (noise1(px / 40 + Math.floor(py / 60) * 7.3, 3) - 0.5) * 14 + (noise1(py / 25, 9) - 0.5) * 8;
    d[i] += grain + blot - track; d[i + 1] += grain + blot - track * 0.95; d[i + 2] += grain * 0.8 + blot * 0.8 - track * 0.8;
  }
  x.putImageData(img, 0, 0);
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Footprints: pairs of soft prints walking both ways along the track (they wrap round along v).
  for (let k = 0; k < 34; k++) {
    const up = rnd() < 0.5, cu = 0.3 + rnd() * 0.4, cv0 = rnd() * S, a = (rnd() - 0.5) * 0.3 + (up ? 0 : Math.PI);
    for (let st = 0; st < 3; st++) {
      const side = st % 2 ? 1 : -1, px = cu * S + side * 7, py = (cv0 + st * 26 * (up ? 1 : -1) + S) % S;
      for (const oy of [-S, 0, S]) {
        x.save(); x.translate(px, py + oy); x.rotate(a);
        x.fillStyle = 'rgba(95,68,40,0.22)'; x.beginPath(); x.ellipse(0, -4, 3.2, 5.5, 0, 0, Math.PI * 2); x.fill();
        x.beginPath(); x.ellipse(0, 5, 2.6, 3, 0, 0, Math.PI * 2); x.fill();
        x.restore();
      }
    }
  }
  // Small stones, thicker towards the edges (kicked aside), and a few ruts along the track.
  for (let k = 0; k < 300; k++) {
    const u = rnd() < 0.6 ? (rnd() < 0.5 ? rnd() * 0.22 : 1 - rnd() * 0.22) : rnd(), py = rnd() * S, r = 0.8 + rnd() * rnd() * 3.2, t = 110 + rnd() * 90;
    for (const oy of [-S, 0, S]) {
      x.fillStyle = 'rgba(60,40,22,0.3)'; x.beginPath(); x.ellipse(u * S + 0.8, py + oy + 1, r, r * 0.8, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = `rgb(${t + 30},${t + 12},${t - 12})`; x.beginPath(); x.ellipse(u * S, py + oy, r, r * 0.8, rnd() * 3, 0, Math.PI * 2); x.fill();
    }
  }
  x.strokeStyle = 'rgba(80,55,30,0.18)'; x.lineWidth = 2;
  for (const u of [0.4, 0.55]) { x.beginPath(); for (let py = 0; py <= S; py += 8) x.lineTo(u * S + Math.sin(py / 30) * 3, py); x.stroke(); }
  _tex = new THREE.CanvasTexture(cv);
  _tex.wrapS = THREE.ClampToEdgeWrapping; _tex.wrapT = THREE.RepeatWrapping;
  _tex.colorSpace = THREE.SRGBColorSpace;
  _tex.anisotropy = 8;
  return _tex;
}

// A lane piece's cross-sections: [{ x, y, nx, ny, half, l, r, along }] (plan metres): the centre, the unit
// normal to its left, half its width, its left and right edges (jagged, at least `half` out) and the distance
// along. `inside(x, y)` trims it at the site's edge.
export function laneSections(lane, path, { scaleName = P.SITE.use, inside = () => true, room = clearance(scaleName) } = {}) {
  // The fitted polyline with its corners rounded (a short curve across each, at most ROUND m either side), so
  // the lane keeps to the corridor the fitter cleared.
  const curve = new THREE.CurvePath();
  const V = path.map(([x, y]) => new THREE.Vector3(x, y, 0));
  let from = V[0];
  for (let i = 1; i < V.length; i++) {
    if (i === V.length - 1) { curve.add(new THREE.LineCurve3(from, V[i])); break; }
    const a = V[i - 1], b = V[i], c = V[i + 1];
    const d = Math.min(ROUND, a.distanceTo(b) * 0.4, b.distanceTo(c) * 0.4);
    const p0 = b.clone().addScaledVector(a.clone().sub(b).normalize(), d), p1 = b.clone().addScaledVector(c.clone().sub(b).normalize(), d);
    if (from.distanceTo(p0) > 1e-4) curve.add(new THREE.LineCurve3(from, p0));
    curve.add(new THREE.QuadraticBezierCurve3(p0, b, p1));
    from = p1;
  }
  const len = curve.getLength(), n = Math.max(2, Math.ceil(len / STEP));
  const [wMin, wMax] = lane.width, seed = [...lane.id].reduce((s, c) => s + c.charCodeAt(0), 0) + path.length;
  const out = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    curve.getPointAt(s, p); curve.getTangentAt(s, t);
    if (!inside(p.x, p.y)) continue;
    const along = s * len, nx = -t.y, ny = t.x;
    // The width wanders between the given ends, slowly; narrowed only where the buildings either side need it.
    let half = (wMin + (wMax - wMin) * noise1(along / 6, seed)) / 2;
    const fit = room(p.x, p.y) - 0.05;
    if (half > fit) half = Math.max(wMin / 2, fit);
    // Irregular edges: each side wanders outwards a little (never in), less where the room is tight.
    const spare = Math.max(0, fit - half);
    const l = half + Math.min(spare, 0.18 * noise1(along / 1.3, seed + 11) + 0.05 * hash(i, 1, seed));
    const r = half + Math.min(spare, 0.18 * noise1(along / 1.3, seed + 23) + 0.05 * hash(i, 2, seed));
    out.push({ x: p.x, y: p.y, nx, ny, half, l, r, along });
  }
  return out;
}

// The mesh for one lane piece: five columns across (faded outer edge, edge, middle, edge, faded outer edge),
// vertex alpha fading the outer strips into the sand.
function laneMesh(lane, sections, heightAt, material) {
  const pos = [], uv = [], col = [], idx = [];
  for (const s of sections) {
    const cols = [[s.l + FADE, 0], [s.l, 1], [0, 1], [-s.r, 1], [-s.r - FADE, 0]];
    const full = s.l + s.r;
    for (const [off, a] of cols) {
      const x = s.x + s.nx * off, y = s.y + s.ny * off;
      pos.push(x, heightAt(x, y) + LIFT, -y);
      // u: 0 at the left edge, 1 at the right (the fade strips run a little past each end: clamped there).
      uv.push((s.l - off) / full, s.along / TILE);
      col.push(1, 1, 1, a);
    }
  }
  for (let i = 0; i + 1 < sections.length; i++) for (let c = 0; c < 4; c++) {
    const a = i * 5 + c, b = a + 1, d = a + 5, e = a + 6;
    // (plan left is +normal; seen from above the strip runs along, so this winding faces up)
    idx.push(a, b, d, b, e, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Normals straight up (the lane lies flat on level ground; computed ones flip with the winding).
  const N = g.attributes.normal;
  for (let i = 0; i < N.count; i++) N.setXYZ(i, 0, 1, 0);
  cutWellHoles(g); // (phase 4: a lane that reaches a well stops at its stone wall)
  return new THREE.Mesh(g, material);
}

// Builds the road network into `group` (ROAD_NETWORK). terrain: buildTerrain()'s result (heightAt, inside).
// Returns { meshes: { id: [mesh per piece] }, sections: { id: [sections per piece] }, rebuild(id) }.
export function buildRoads(group, terrain, { scaleName = P.SITE.use } = {}) {
  const material = new THREE.MeshStandardMaterial({
    map: earthTexture(), vertexColors: true, transparent: true, depthWrite: false, roughness: 0.98, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const room = clearance(scaleName);
  const inside = (x, y) => terrain.inside(x, y, -0.45); // (up to the edge's walkable limit and a little past)
  const meshes = {}, sections = {};
  const build = (lane) => {
    for (const m of meshes[lane.id] ?? []) { group.remove(m); m.geometry.dispose(); }
    meshes[lane.id] = []; sections[lane.id] = [];
    P.lanePaths(lane, scaleName).forEach((path, n) => {
      const secs = laneSections(lane, path, { scaleName, inside, room });
      if (secs.length < 2) return;
      const m = laneMesh(lane, secs, terrain.heightAt, material);
      m.name = lane.paths.length > 1 ? `${lane.id}_${n + 1}` : lane.id;
      m.userData = { lane: lane.id, name: lane.name, width: lane.width, measured: lane.measured };
      m.receiveShadow = true;
      m.renderOrder = 1; // (over the ground)
      group.add(m);
      meshes[lane.id].push(m); sections[lane.id].push(secs);
    });
  };
  for (const lane of P.LANES) build(lane);
  for (const alley of P.ALLEYS) build(alley); // (the alleys between buildings: the same earth, narrower)
  return { meshes, sections, rebuild: (id) => build([...P.LANES, ...P.ALLEYS].find((l) => l.id === id)) };
}

export { clearance };
