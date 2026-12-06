// Verdant Ridge's ground: a height field from plan.heightAt in 2 m cells, cut into 48 m chunks (each drawn
// only when in view), with a hole where the forest's own ground is (forest.glb). Its colours come from a
// mask painted over the whole map (roads, road lines, gravel), plus the slope and the height (terrainMaterial).
// Also the river's water (animated, reflective) and far mountains on the horizon.
import * as THREE from 'three';
import { heightAt, WORLD, ROADS, RIVER, riverX, PIT, BASE_FENCE, districtById, rrect } from './plan.js';
import { terrainMaterial } from '../ground.js';
import { FOREST } from '../layout.js';

const CELL = 2, CHUNK = 48;

// The mask: R asphalt, G dirt, B gravel, A road paint. res: metres per pixel.
function paintMask(res) {
  const w = Math.ceil((WORLD.x1 - WORLD.x0) / res), d = Math.ceil((WORLD.z1 - WORLD.z0) / res);
  const layer = () => { const c = document.createElement('canvas'); c.width = w; c.height = d; const g = c.getContext('2d'); g.setTransform(1 / res, 0, 0, 1 / res, -WORLD.x0 / res, -WORLD.z0 / res); return [c, g]; };
  const path = (g, pts) => { g.beginPath(); pts.forEach(([x, z], i) => (i ? g.lineTo(x, z) : g.moveTo(x, z))); };
  const [cR, gR] = layer(), [cG, gG] = layer(), [cB, gB] = layer(), [cA, gA] = layer();
  for (const g of [gR, gG, gB, gA]) { g.lineCap = 'round'; g.lineJoin = 'round'; g.fillStyle = g.strokeStyle = '#fff'; }
  // Gravel: the quarry (pit and rim) and the base's yard.
  gB.filter = `blur(${2 / res}px)`;
  const q = districtById.quarry, b = BASE_FENCE;
  gB.beginPath(); gB.roundRect(PIT.cx - PIT.hx - 7, PIT.cz - PIT.hz - 7, (PIT.hx + 7) * 2, (PIT.hz + 7) * 2, PIT.r + 7); gB.fill();
  gB.globalAlpha = 0.85; gB.beginPath(); gB.roundRect(b.x0 + 1, b.z0 + 1, b.x1 - b.x0 - 2, b.z1 - b.z0 - 2, 6); gB.fill();
  gB.globalAlpha = 0.6; gB.beginPath(); gB.roundRect(q.cx - q.hx + 10, q.cz - q.hz + 10, (q.hx - 10) * 2, (q.hz - 10) * 2, 18); gB.fill();
  gB.globalAlpha = 1;
  // River banks: sand and mud along both sides of the water (drawn as dirt).
  { const pts = []; for (let z = WORLD.z0; z <= WORLD.z1; z += 4) pts.push([riverX(z), z]);
    gG.lineWidth = (RIVER.half + 4.5) * 2; gG.filter = `blur(${2.5 / res}px)`; path(gG, pts); gG.stroke(); gG.filter = 'none'; }
  // The market's plaza and the base's apron are paved (asphalt layer).
  gR.fillRect(96, -64, 82, 32);
  gR.fillRect(60, -230, 40, 24); gR.fillRect(105, -232, 50, 12);
  for (const r of ROADS) {
    const g = r.kind === 'asphalt' ? gR : gG;
    g.lineWidth = r.w + (r.kind === 'asphalt' ? 0 : 0.8);
    g.filter = r.kind === 'asphalt' ? 'none' : `blur(${0.6 / res}px)`;
    path(g, r.pts); g.stroke();
    if (r.kind === 'asphalt') {
      // Centre line (dashed) and edge lines.
      gA.lineWidth = 0.18; gA.setLineDash([3, 3]); path(gA, r.pts); gA.stroke();
      gA.setLineDash([]); gA.lineWidth = r.w - 0.5; path(gA, r.pts); gA.stroke();
      gA.globalCompositeOperation = 'destination-out'; gA.lineWidth = r.w - 0.9; path(gA, r.pts); gA.stroke();
      gA.globalCompositeOperation = 'source-over';
      gA.lineWidth = 0.18; gA.setLineDash([3, 3]); path(gA, r.pts); gA.stroke(); gA.setLineDash([]);
    }
  }
  // Parking bays in the market (white lines on the plaza).
  gA.lineWidth = 0.15;
  for (let i = 0; i < 9; i++) { gA.beginPath(); gA.moveTo(98 + i * 2.8, -63); gA.lineTo(98 + i * 2.8, -58); gA.stroke(); }
  // Combine the four into one RGBA texture (raw bytes: a canvas would premultiply by the paint's alpha).
  const read = (c) => c.getContext('2d').getImageData(0, 0, w, d).data;
  const R = read(cR), G = read(cG), B = read(cB), A = read(cA), D = new Uint8Array(w * d * 4);
  for (let i = 0; i < w * d; i++) {
    const r = R[i * 4 + 3], g = Math.max(0, G[i * 4 + 3] - r), bb = Math.max(0, B[i * 4 + 3] - Math.max(r, G[i * 4 + 3]));
    D[i * 4] = r; D[i * 4 + 1] = g; D[i * 4 + 2] = bb; D[i * 4 + 3] = A[i * 4 + 3];
  }
  const tex = new THREE.DataTexture(D, w, d, THREE.RGBAFormat);
  tex.flipY = false; // (row 0 is the map's north edge, WORLD.z0, as the shader reads it)
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  const out = { width: w, height: d, data: D };
  return { texture: tex, x0: WORLD.x0, z0: WORLD.z0, w: w * res, d: d * res, canvas: out };
}

// The forest model's ground covers this (world); the terrain leaves a hole under it.
export const HOLE = { x0: FOREST.x - FOREST.hx + 1.2, x1: FOREST.x + FOREST.hx - 1.2, z0: FOREST.z - FOREST.hz + 1.2, z1: FOREST.z + FOREST.hz - 1.2 };

// Over the hole: the forest's flat field (y = 0) is the floor there, not a mesh in solids.
export const onField = (x, z) => x > HOLE.x0 && x < HOLE.x1 && z > HOLE.z0 && z < HOLE.z1;

export function buildTerrain({ lite = false, single = false, renderer }) {
  const mask = paintMask(lite ? 1 : 0.5);
  const mat = terrainMaterial({ lite, single, renderer, mask, water: RIVER.level });
  const nx = Math.round((WORLD.x1 - WORLD.x0) / CELL), nz = Math.round((WORLD.z1 - WORLD.z0) / CELL);
  // Heights once for the whole grid.
  const H = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) H[j * (nx + 1) + i] = heightAt(WORLD.x0 + i * CELL, WORLD.z0 + j * CELL);
  const h = (i, j) => H[j * (nx + 1) + i];
  // Normals from the grid (central differences).
  const N = (i, j, out) => {
    const l = h(Math.max(0, i - 1), j), r = h(Math.min(nx, i + 1), j), u = h(i, Math.max(0, j - 1)), dn = h(i, Math.min(nz, j + 1));
    return out.set(l - r, 2 * CELL, u - dn).normalize();
  };
  const group = new THREE.Group();
  group.name = 'ridge terrain';
  const per = CHUNK / CELL, n = new THREE.Vector3();
  for (let cj = 0; cj < nz; cj += per) for (let ci = 0; ci < nx; ci += per) {
    const i1 = Math.min(nx, ci + per), j1 = Math.min(nz, cj + per);
    const pos = [], nor = [], idx = [];
    const vid = new Map();
    const v = (i, j) => {
      const k = j * (nx + 1) + i;
      if (vid.has(k)) return vid.get(k);
      vid.set(k, pos.length / 3);
      pos.push(WORLD.x0 + i * CELL, h(i, j), WORLD.z0 + j * CELL);
      N(i, j, n); nor.push(n.x, n.y, n.z);
      return vid.get(k);
    };
    for (let j = cj; j < j1; j++) for (let i = ci; i < i1; i++) {
      const x = WORLD.x0 + i * CELL, z = WORLD.z0 + j * CELL;
      if (x >= HOLE.x0 && x + CELL <= HOLE.x1 && z >= HOLE.z0 && z + CELL <= HOLE.z1) continue; // the forest's own ground
      const a = v(i, j), b = v(i + 1, j), c = v(i + 1, j + 1), d = v(i, j + 1);
      // Split along the shorter diagonal (follows ridges and the pit's steps better).
      if (Math.abs(h(i, j) - h(i + 1, j + 1)) < Math.abs(h(i + 1, j) - h(i, j + 1))) idx.push(a, d, c, a, c, b);
      else idx.push(a, d, b, b, d, c);
    }
    if (!idx.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    const m = new THREE.Mesh(g, mat);
    m.receiveShadow = true;
    m.name = 'terrain chunk';
    group.add(m);
  }
  return { group, mask, heights: { H, nx, nz, x0: WORLD.x0, z0: WORLD.z0, cell: CELL } };
}

// The river's water: a strip along its middle line, at its level; ripples (a scrolling normal map), the sky
// reflected (the scene's environment), pale foam where it meets the banks.
export function buildWater({ lite = false } = {}) {
  const pos = [], uv = [], edge = [], idx = [];
  const half = RIVER.half + 2.2, step = 3;
  let row = 0;
  for (let z = WORLD.z0; z <= WORLD.z1; z += step, row++) {
    const x = riverX(z);
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, xx = x - half + t * half * 2;
      pos.push(xx, RIVER.level, z);
      uv.push(xx / 9, z / 9);
      edge.push(Math.abs(t - 0.5) * 2);
    }
    if (row) for (let k = 0; k < 6; k++) { const a = (row - 1) * 7 + k, b = a + 1, c = row * 7 + k, d = c + 1; idx.push(a, c, b, b, c, d); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Ripple normal map: soft tiling noise.
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
  const ctx = c.getContext('2d'), img = ctx.createImageData(n, n);
  const wave = (x, y) => Math.sin(x * 0.098 + Math.sin(y * 0.049) * 2) + Math.sin(y * 0.147 + Math.sin(x * 0.0736) * 1.5) * 0.7 + Math.sin((x + y) * 0.196) * 0.35;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = wave(x + 1, y) - wave(x - 1, y), dy = wave(x, y + 1) - wave(x, y - 1), l = Math.hypot(dx, dy, 1.2), i = (y * n + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1.2 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const nm = new THREE.CanvasTexture(c);
  nm.wrapS = nm.wrapT = THREE.RepeatWrapping;
  const mat = new THREE.MeshStandardMaterial({ color: 0x1f7fa6, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.84, normalMap: nm, envMapIntensity: 1.4, depthWrite: false });
  mat.normalScale.setScalar(0.35);
  const time = { value: 0 };
  mat.onBeforeCompile = (s) => {
    s.uniforms.wTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float edge;\nvarying float vEdge;\nvarying vec2 vWuv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvEdge = edge;\nvWuv = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float wTime;\nvarying float vEdge;\nvarying vec2 vWuv;')
      // Two layers of ripples drifting downstream (+z) at different speeds and scales.
      .replace('#include <normal_fragment_maps>', /* glsl */`
        vec3 wn1 = texture2D(normalMap, vWuv + vec2(0.013, 0.09) * wTime).xyz * 2.0 - 1.0;
        vec3 wn2 = texture2D(normalMap, vWuv * 2.3 + vec2(-0.02, 0.16) * wTime).xyz * 2.0 - 1.0;
        vec3 wn = normalize(vec3((wn1.xy + wn2.xy * 0.6) * normalScale, 1.0));
        normal = normalize((viewMatrix * vec4(normalize(vec3(wn.x, wn.z, wn.y)), 0.0)).xyz);
      `)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        float foam = smoothstep(0.72, 0.98, vEdge) * (0.6 + 0.4 * sin(vWuv.y * 40.0 + wTime * 3.0 + vWuv.x * 20.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.55, 0.62), smoothstep(0.3, 0.9, vEdge) * 0.6);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.97, 1.0), foam * 0.55);
        diffuseColor.a = mix(diffuseColor.a, 0.55, smoothstep(0.6, 1.0, vEdge));
      `);
  };
  mat.customProgramCacheKey = () => 'ridge-water';
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'river';
  mesh.renderOrder = 2;
  mesh.userData.ghost = true;
  return { mesh, update(dt) { time.value += dt; } };
}

// Far mountains on the horizon: a ring of jagged low-poly peaks 700-900 m away, hazy blue-green, not fogged.
export function buildHorizon() {
  const pos = [], col = [], idx = [];
  const n = 96, cx = -10, cz = -55;
  const peak = (a) => 70 + 55 * Math.abs(Math.sin(a * 3.1 + 0.4)) + 40 * Math.abs(Math.sin(a * 7.3 + 1.1)) + 18 * Math.sin(a * 17.0);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, r = 760 + 90 * Math.sin(a * 5 + 2);
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    pos.push(x, -20, z, x, peak(a), z, cx + Math.cos(a) * (r + 160), peak(a) * 0.6 + 30, cz + Math.sin(a) * (r + 160));
    const fog = new THREE.Color(0x9cc0d8), base = new THREE.Color(0x6f9aa0), top = new THREE.Color(0xb9d3e0);
    for (const c of [base.clone().lerp(fog, 0.55), top.clone().lerp(fog, 0.25), top.clone().lerp(fog, 0.5)]) col.push(c.r, c.g, c.b);
    if (i < n) { const b = i * 3, c = (i + 1) * 3; idx.push(b, b + 1, c, c, b + 1, c + 1, b + 1, b + 2, c + 1, c + 1, b + 2, c + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
  m.name = 'horizon';
  m.userData.ghost = true;
  m.frustumCulled = false;
  return m;
}
export { rrect };
