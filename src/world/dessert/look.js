// Dessert, Phase 6: materials, lighting and presentation. Dresses the village the earlier phases built
// without moving or reshaping anything (only materials, textures and vertex colours change), and adds:
//   LIGHTING: the daylight preset (LIGHT); with { rig: true } (the preview, or any viewer without its own
//     lights) a SUN and a SKY light set from it. The game keeps its own lights (they follow the player for
//     its shadows) and sets them from the same preset (applyLight).
//   CAMERAS: the six presentation views, each an orthographic camera fitted so the whole settlement is in
//     frame: CAM_ISO (elevated isometric, from the south-west), CAM_TOP (exactly top-down, north up: the view
//     to compare with the reference plan), CAM_NORTH, CAM_SOUTH, CAM_EAST, CAM_WEST (the elevations: each
//     looks at the village's face on that side, from that side).
//
// Materials (6.1, 6.3): one palette for the whole village, a little different from building to building:
//   - sandy beige plaster (most houses; the tint per building is phase 3's);
//   - weathered mud-brick: plaster fallen away in patches, the brick courses showing (about a third of the
//     houses, chosen by id);
//   - warm sandstone, coursed blocks with mortar joints (the gatehouse, the fort, the bastion, the granary and
//     the walled compound: the fortified buildings);
//   - slightly darker, patchy roofs; aged, sun-bleached wooden doors;
//   - grime round the entrances (darker low on the walls either side of each door, where hands and feet go).
// Ground (6.2): the sand and the lanes get relief (bump), dust drifted pale against the foot of every wall, and
// worn, darker ground in front of every door (the lanes' footprints, worn tracks, stones and the edge's
// erosion are the earlier phases').
import * as THREE from 'three';
import * as P from './masterplan.js';
import { design } from './architecture.js';
import { BASE } from './terrain.js';

// ---- 6.4 Lighting -------------------------------------------------------------------------------------------------

// Natural warm daylight. The sun comes from the north-east, high (the reference draws every shadow falling to
// the south-west); soft shadows; a warm sky fill and sand-coloured bounce light from below; no fog, no bloom.
export const LIGHT = {
  // late afternoon (about 4:30 pm): a low, warm pale-gold sun from the west-south-west, long soft shadows
  sun: { from: 245, elevation: 27, color: 0xffe6c2, intensity: 3.2 }, // from: compass bearing (degrees, clockwise from north)
  sky: { color: 0xf8e9d0, ground: 0xb4905f, intensity: 1.2 },
  background: 0xefe6cf, // pale warm cream haze
  exposure: 1.0,
  shadow: { radius: 4.5, bias: -0.0005, normalBias: 0.025 }, // (softer edges for the long low-sun shadows)
  ao: { radius: 0.5, distanceExponent: 1.5, thickness: 1, scale: 1, blend: 0.85 }, // (ambient occlusion and contact shadows)
};
// Towards the sun, in three.js axes (x east, y up, z south).
export function sunDirection(L = LIGHT) {
  const a = (L.sun.from * Math.PI) / 180, e = (L.sun.elevation * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

// Sets the game's field lights (world/field.js) from the preset.
export function applyLight(field, scene, renderer, L = LIGHT) {
  scene.background = new THREE.Color(L.background);
  if (field.hemi) { field.hemi.color.set(L.sky.color); field.hemi.groundColor.set(L.sky.ground); field.hemi.intensity = L.sky.intensity; }
  field.sun.color.set(L.sun.color); field.sun.intensity = L.sun.intensity;
  Object.assign(field.sun.shadow, { radius: L.shadow.radius, bias: L.shadow.bias, normalBias: L.shadow.normalBias });
  field.setSunOffset?.(sunDirection(L).multiplyScalar(40));
  renderer.toneMappingExposure = L.exposure;
}

function buildLighting(root, rig) {
  const g = new THREE.Group();
  g.name = 'LIGHTING';
  g.userData = { preset: LIGHT, sunDirection: sunDirection().toArray() };
  if (rig) {
    const sky = new THREE.HemisphereLight(LIGHT.sky.color, LIGHT.sky.ground, LIGHT.sky.intensity);
    sky.name = 'SKY';
    const sun = new THREE.DirectionalLight(LIGHT.sun.color, LIGHT.sun.intensity);
    sun.name = 'SUN';
    sun.position.copy(sunDirection().multiplyScalar(80));
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(4096);
    Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 200 });
    Object.assign(sun.shadow, { radius: LIGHT.shadow.radius, bias: LIGHT.shadow.bias, normalBias: LIGHT.shadow.normalBias });
    sun.target.name = 'SUN_TARGET';
    g.add(sky, sun, sun.target);
  }
  root.add(g);
  return g;
}

// ---- 6.5 Cameras --------------------------------------------------------------------------------------------------

// The views: where each camera looks from (a direction, three.js axes) and which way is up on screen.
export const VIEWS = {
  ISO: { from: [-1, Math.SQRT2 * 0.82, 1], up: [0, 1, 0], label: 'elevated isometric, from the south-west' },
  TOP: { from: [0, 1, 0], up: [0, 0, -1], label: 'orthographic top-down, north up' },
  NORTH: { from: [0, 0.06, -1], up: [0, 1, 0], label: 'north elevation (seen from the north)' },
  SOUTH: { from: [0, 0.06, 1], up: [0, 1, 0], label: 'south elevation (seen from the south)' },
  EAST: { from: [1, 0.06, 0], up: [0, 1, 0], label: 'east elevation (seen from the east)' },
  WEST: { from: [-1, 0.06, 0], up: [0, 1, 0], label: 'west elevation (seen from the west)' },
};
const MARGIN = 0.04; // (of the frame, all round)

// Points that hold the whole settlement: the edge's outline at the base's foot and at the tallest height.
function hull(terrain, top) {
  const pts = [];
  for (const [x, y] of terrain.outline) for (const h of [-BASE - 0.3, top]) pts.push(new THREE.Vector3(x, h, -y));
  return pts;
}
// Fits each camera so every hull point is in frame, centred, with a margin, for the given aspect (w / h).
export function fitCameras(cameras, pts, aspect) {
  for (const cam of cameras.children) {
    const v = VIEWS[cam.userData.view], dir = new THREE.Vector3(...v.from).normalize();
    cam.up.set(...v.up);
    cam.position.copy(dir).multiplyScalar(300);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorld.clone().invert(), b = new THREE.Box3();
    for (const p of pts) b.expandByPoint(p.clone().applyMatrix4(inv));
    // re-centre on the settlement, then size the frame to it
    const c = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, 0).applyMatrix4(cam.matrixWorld);
    cam.position.add(c).sub(dir.clone().multiplyScalar(c.dot(dir)));
    let w = (b.max.x - b.min.x) / 2, h = (b.max.y - b.min.y) / 2;
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    w *= 1 + MARGIN * 2; h *= 1 + MARGIN * 2;
    Object.assign(cam, { left: -w, right: w, top: h, bottom: -h, near: 1, far: 300 - b.min.z + 50 });
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }
}
function buildCameras(root, terrain, aspect) {
  const g = new THREE.Group();
  g.name = 'CAMERAS';
  for (const [k, v] of Object.entries(VIEWS)) {
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 400);
    cam.name = `CAM_${k}`;
    cam.userData = { view: k, label: v.label };
    g.add(cam);
  }
  root.add(g);
  // (the tallest thing: the highest point of anything built, above the ground)
  root.updateMatrixWorld(true);
  let top = 0;
  for (const name of ['BUILDINGS', 'LANDSCAPING', 'ELECTRICAL_INFRASTRUCTURE']) { const b = new THREE.Box3().setFromObject(root.getObjectByName(name)); if (!b.isEmpty()) top = Math.max(top, b.max.y); }
  const pts = hull(terrain, top + 0.3);
  fitCameras(g, pts, aspect);
  g.userData.fit = (a) => fitCameras(g, pts, a);
  return g;
}

// ---- 6.1-6.3 Materials -----------------------------------------------------------------------------------------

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
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function speckle(x, S, n, r) { for (let k = 0; k < n; k++) { x.fillStyle = `rgba(${r() > 0.5 ? '70,52,34' : '255,246,228'},${0.05 + r() * 0.1})`; x.fillRect(r() * S, r() * S, 1 + r() * 1.5, 1 + r() * 1.5); } }
// Warm sandstone: coursed blocks of uneven length (one texture tile is 2.5 m: courses 0.31 m, blocks 0.4-0.75
// m), sunk mortar joints, each block its own tone, worn edges, a few chips and cracks.
function sandstoneTexture() {
  return canvasTex(512, (x, S) => {
    const r = seeded(77), rows = 8, h = S / rows;
    x.fillStyle = '#c2ab88'; x.fillRect(0, 0, S, S); // (the mortar)
    for (let j = 0; j < rows; j++) {
      let u = -r() * 60;
      while (u < S) {
        const w = 80 + r() * 75, v = 232 + r() * 18, warm = r() * 8;
        for (const ox of [-S, 0, S]) {
          x.fillStyle = `rgb(${v},${v * 0.92 - warm * 0.3},${v * 0.8 - warm})`;
          x.beginPath(); x.roundRect(u + ox + 1.5, j * h + 1.5, Math.min(w, S + 200) - 3, h - 3, 4); x.fill();
          x.fillStyle = 'rgba(255,250,235,0.12)'; x.fillRect(u + ox + 3, j * h + 2, w - 6, 2); // (the lit top edge)
          x.fillStyle = 'rgba(80,60,40,0.1)'; x.fillRect(u + ox + 3, j * h + h - 5, w - 6, 2); // (the shaded bottom edge)
        }
        u += w;
      }
    }
    speckle(x, S, 9000, r);
    for (let k = 0; k < 40; k++) { const cx = r() * S, cy = r() * S, rr = 15 + r() * 50; const g = x.createRadialGradient(cx, cy, 0, cx, cy, rr); g.addColorStop(0, `rgba(${r() > 0.5 ? '120,95,60' : '255,248,232'},0.06)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); } // (weathering over the blocks)
    x.strokeStyle = 'rgba(85,62,40,0.35)'; x.lineWidth = 1;
    for (let k = 0; k < 12; k++) { let px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 4; s++) { px += (r() - 0.5) * 14; py += 3 + r() * 8; x.lineTo(px, py); } x.stroke(); }
    for (let k = 0; k < 18; k++) { x.fillStyle = 'rgba(110,85,58,0.3)'; x.beginPath(); x.ellipse(r() * S, r() * S, 2 + r() * 5, 1.5 + r() * 3, r() * 3, 0, Math.PI * 2); x.fill(); } // (chips)
  });
}
// Weathered mud-brick: mud plaster, with patches where it has fallen away and the brick courses show
// (bricks 0.36 x 0.12 m at a 2.5 m tile), its broken edges darker.
function mudbrickTexture() {
  return canvasTex(512, (x, S) => {
    const r = seeded(91);
    x.fillStyle = '#efe0c4'; x.fillRect(0, 0, S, S);
    for (let k = 0; k < 60; k++) { const cx = r() * S, cy = r() * S, rr = 20 + r() * 60; for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rr); g.addColorStop(0, `rgba(${r() > 0.5 ? '255,250,238' : '150,118,80'},0.07)`); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx + ox - rr, cy + oy - rr, rr * 2, rr * 2); } }
    // the bare patches: an irregular blob, bricks inside it, a dark broken rim
    for (let k = 0; k < 6; k++) {
      const cx = r() * S, cy = r() * S, rx = 20 + r() * 36, ry = 14 + r() * 22, pts = Array.from({ length: 14 }, (_, i) => { const a = (i / 14) * Math.PI * 2, q = 0.7 + r() * 0.5; return [Math.cos(a) * rx * q, Math.sin(a) * ry * q]; });
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        x.save(); x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(cx + ox + px, cy + oy + py) : x.moveTo(cx + ox + px, cy + oy + py))); x.closePath();
        x.fillStyle = '#a58b6a'; x.fill(); x.clip();
        const bh = 24.5, bw = 74;
        for (let j = Math.floor((cy + oy - ry) / bh) - 1; j <= Math.ceil((cy + oy + ry) / bh) + 1; j++) for (let i = -2; i < S / bw + 3; i++) {
          const v = 182 + ((i * 7 + j * 13) % 9) * 4;
          x.fillStyle = `rgb(${v},${v * 0.86},${v * 0.68})`;
          x.fillRect(i * bw + (j % 2) * (bw / 2) + 1.5, j * bh + 1.5, bw - 3, bh - 3);
        }
        x.restore();
        x.strokeStyle = 'rgba(110,85,58,0.35)'; x.lineWidth = 1.5; x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(cx + ox + px, cy + oy + py) : x.moveTo(cx + ox + px, cy + oy + py))); x.closePath(); x.stroke();
      }
    }
    speckle(x, S, 3500, r);
    x.strokeStyle = 'rgba(90,65,40,0.25)'; x.lineWidth = 1;
    for (let k = 0; k < 8; k++) { let px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); for (let s = 0; s < 7; s++) { px += (r() - 0.5) * 16; py += 4 + r() * 9; x.lineTo(px, py); } x.stroke(); }
  });
}
// Aged door timber: sun-bleached grey-brown planks, deep grain, dark joints, iron studs, the paint long gone.
function agedWoodTexture() {
  return canvasTex(256, (x, S) => {
    const r = seeded(33), planks = 5, pw = S / planks;
    x.fillStyle = '#8a6c4e'; x.fillRect(0, 0, S, S);
    for (let i = 0; i < planks; i++) { const v = (r() - 0.5) * 40; x.fillStyle = `rgba(${v > 0 ? '200,190,170' : '50,35,22'},${Math.abs(v) / 110})`; x.fillRect(i * pw, 0, pw, S); }
    for (let k = 0; k < 90; k++) { const px = r() * S; x.strokeStyle = `rgba(${r() > 0.4 ? '55,38,24' : '215,200,178'},${0.12 + r() * 0.2})`; x.lineWidth = 0.6 + r() * 1.4; x.beginPath(); for (let py = 0; py <= S; py += 12) x.lineTo(px + Math.sin(py / 30 + k) * 1.6, py); x.stroke(); }
    const g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,45,30,0.3)'); x.fillStyle = g; x.fillRect(0, 0, S, S); // (darker at the foot)
    x.strokeStyle = 'rgba(25,15,8,0.75)'; x.lineWidth = 3;
    for (let i = 0; i <= planks; i++) { x.beginPath(); x.moveTo(i * pw, 0); x.lineTo(i * pw, S); x.stroke(); }
    x.fillStyle = 'rgba(35,30,28,0.85)';
    for (let i = 0; i < planks; i++) for (const py of [S * 0.12, S * 0.5, S * 0.88]) { x.beginPath(); x.arc(i * pw + pw / 2, py, 2.2, 0, Math.PI * 2); x.fill(); }
  });
}

let _mats = null;
// The palette. (Bump maps are the colour textures themselves: joints, cracks and bare patches read as relief.)
export function lookMaterials(base) {
  if (_mats) return _mats;
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true, ...o });
  const withBump = (m, s) => { if (m.map) { m.bumpMap = m.map; m.bumpScale = s; m.needsUpdate = true; } return m; };
  const plaster = base.plaster.mat, roof = base.roof.mat;
  withBump(plaster, 1.2); withBump(roof, 1.5);
  _mats = {
    plaster,
    sandstone: withBump(std({ map: sandstoneTexture(), roughness: 0.9 }), 2.5),
    mudbrick: withBump(std({ map: mudbrickTexture() }), 2.2),
    roof,
    agedWood: withBump(std({ map: agedWoodTexture(), roughness: 0.88 }), 1.5),
  };
  return _mats;
}

// Which finish a building's walls have.
const FORTIFIED = /gatehouse|fort|bastion|granary|walled yard/;
export function finishOf(b) {
  if (FORTIFIED.test(b.type)) return 'sandstone';
  const k = [...b.id].reduce((a, c) => (a * 37 + c.charCodeAt(0)) >>> 0, 11);
  return k % 3 === 0 ? 'mudbrick' : 'plaster';
}

// Door fronts in a building's own plan frame: [x, y, side normal, width].
export function doorsOf(b) {
  const d = design(b);
  return d.openings.filter((o) => (o.kind === 'door' || o.kind === 'gate') && o.z0 === 0).map((o) => {
    const bl = d.blocks[o.b], n = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] }[o.side];
    const x = o.side === 'S' || o.side === 'N' ? o.at : o.side === 'W' ? bl.x0 : bl.x1, y = o.side === 'W' || o.side === 'E' ? o.at : o.side === 'S' ? bl.y0 : bl.y1;
    return { x, y, n, w: o.w };
  });
}

// Dresses one building's group (built by buildings.js) in the palette; returns its finish.
export function dressBuilding(group, b, base) {
  const M = lookMaterials(base), finish = finishOf(b), doors = doorsOf(b);
  group.userData.finish = finish;
  group.traverse((m) => {
    if (!m.isMesh) return;
    const [, comp, mat] = m.name.slice(b.id.length).match(/^_([A-Z]+)_([a-z0-9]+)/) ?? [];
    const col = m.geometry.attributes.color, pos = m.geometry.attributes.position;
    if (mat === 'plaster') {
      m.material = M[finish];
      m.name = m.name.replace('_plaster', `_${finish}`);
      m.userData.finish = finish;
      // grime round the entrances: darker low on the wall either side of a door and on its frame
      if (col && (comp === 'WALLS' || comp === 'DOORS')) for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = -pos.getZ(i), z = pos.getY(i);
        let k = 1;
        for (const d of doors) {
          const along = Math.abs((x - d.x) * d.n[1] - (y - d.y) * d.n[0]) - d.w / 2, off = Math.abs((x - d.x) * d.n[0] + (y - d.y) * d.n[1]);
          if (off > 0.6 || along > 0.9 || z > 1.9) continue;
          const t = Math.max(0, 1 - Math.max(0, along) / 0.9) * Math.max(0, 1 - z / 1.9);
          k = Math.min(k, 1 - 0.22 * t);
        }
        if (k < 1) col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
      }
      if (col) col.needsUpdate = true;
    } else if (mat === 'roof' && col) {
      // slightly darker than the walls, and patchy (repairs, wash, dust)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getZ(i), n = Math.sin(x * 1.7 + y * 0.9) * Math.sin(y * 1.3 - x * 0.6), k = 0.88 + 0.05 * n;
        col.setXYZ(i, col.getX(i) * k, col.getY(i) * k * 0.99, col.getZ(i) * k * 0.97);
      }
      col.needsUpdate = true;
    } else if (mat === 'wood' && comp === 'DOORS') {
      m.material = M.agedWood;
      m.userData.finish = 'agedWood';
    }
  });
  return finish;
}

// The ground: relief on the sand and the lanes; pale dust drifted against the walls; worn ground at the doors.
function dressGround(terrain, roads, base) {
  const g = terrain.ground, col = g.geometry.attributes.color, pos = g.geometry.attributes.position;
  const sand = g.material;
  if (sand.map && !sand.bumpMap) { sand.bumpMap = sand.map; sand.bumpScale = 1.6; sand.needsUpdate = true; }
  const lane = Object.values(roads.meshes).flat()[0]?.material;
  if (lane?.map && !lane.bumpMap) { lane.bumpMap = lane.map; lane.bumpScale = 0.5; lane.needsUpdate = true; }
  const rects = P.BUILDINGS.map((b) => { const [cx, cy] = P.placed(b), a = (b.rot * Math.PI) / 180; return { b, cx, cy, c: Math.cos(a), s: Math.sin(a), hw: b.w / 2, hd: b.d / 2, doors: doorsOf(b) }; });
  // (vertex colours multiply the sand texture: set as plain factors, not as sRGB colours)
  const dust = new THREE.Color().setRGB(1.08, 1.05, 0.99), worn = new THREE.Color().setRGB(0.8, 0.73, 0.62), c = new THREE.Color();
  const walked = new Float32Array(pos.count); // (where it is walked most: the footprints, scans.js)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = -pos.getZ(i);
    let dWall = Infinity, wornK = 0;
    for (const r of rects) {
      const dx = x - r.cx, dy = y - r.cy, u = dx * r.c + dy * r.s, v = -dx * r.s + dy * r.c;
      if (Math.abs(u) > r.hw + 2 || Math.abs(v) > r.hd + 2) continue;
      const du = Math.abs(u) - r.hw, dv = Math.abs(v) - r.hd;
      dWall = Math.min(dWall, du > 0 || dv > 0 ? Math.hypot(Math.max(du, 0), Math.max(dv, 0)) : 0);
      for (const d of r.doors) { const fx = d.x + d.n[0] * 0.6, fy = d.y + d.n[1] * 0.6, q = Math.hypot(u - fx, v - fy); wornK = Math.max(wornK, Math.max(0, 1 - q / 1.0)); }
    }
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i));
    if (dWall < 0.8) c.lerp(dust, 0.3 * (1 - dWall / 0.8));
    if (wornK > 0) c.lerp(worn, 0.35 * wornK);
    col.setXYZ(i, c.r, c.g, c.b);
    walked[i] = Math.min(1, wornK * 1.4);
  }
  col.needsUpdate = true;
  g.geometry.setAttribute('scanWorn', new THREE.BufferAttribute(walked, 1));
}

// Dresses the village (index.js calls it once everything is built). parts: { terrain, roads, buildings }.
// Returns { lighting, cameras, finishes: { id: finish }, dress(id) (after a building is rebuilt), fit(aspect),
// materials (the palette) }.
export function dressVillage(root, { terrain, roads, buildings, baseMaterials }, { rig = false, aspect = 16 / 9 } = {}) {
  const finishes = {};
  const dress = (id) => { const b = P.BUILDINGS.find((q) => q.id === id); finishes[id] = dressBuilding(buildings.groups[id], b, baseMaterials); };
  for (const b of P.BUILDINGS) dress(b.id);
  dressGround(terrain, roads, baseMaterials);
  const lighting = buildLighting(root, rig);
  const cameras = buildCameras(root, terrain, aspect);
  return { lighting, cameras, finishes, dress, fit: (a) => cameras.userData.fit(a), materials: lookMaterials(baseMaterials) };
}
