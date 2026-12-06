// Maps: the minimap (top right, turns with you), the compass (top centre) and the full map (M, or tap the
// minimap: zoom with the wheel or a pinch, drag to pan, tap to set a marker, tap it again to clear it).
//
// The map picture is drawn once, from the plan (world/ridge/plan.js): the ground shaded by its height and
// slope, the river, the roads, every building's footprint, the trees, the base's fence and the forest's own
// road and houses. Labels, you, the marker and the safe zone are drawn over it every frame, so they stay crisp
// at any zoom. Axes as in the game: x east, z south (north is -z). Plain canvas 2D, no three.js.
import * as P from '../world/ridge/plan.js';
import { FOREST, HOUSES, ROAD as FOREST_ROAD, TOWERS } from '../world/layout.js';

const PX = 2; // picture pixels per metre
const PAD = 14; // metres of picture round the play area
export const MAP_BOX = { x0: P.PLAY.x0 - PAD, x1: P.PLAY.x1 + PAD, z0: P.PLAY.z0 - PAD, z1: P.PLAY.z1 + PAD };
const MINI_RANGE = 85; // metres from you to the minimap's edge
const TAU = Math.PI * 2;
const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

// Bearing (radians, 0 north, clockwise: pi/2 east) of a direction (dx, dz) on the ground.
export const bearingOf = (dx, dz) => (Math.atan2(dx, -dz) + TAU) % TAU;
// Compass name of a bearing.
export const dirName = (b) => DIRS[Math.round(((b % TAU) + TAU) % TAU / (TAU / 8)) % 8];

// ---------------------------------------------------------------------------------------------------------
// The picture
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const rgb = (c) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255];

export function drawMapPicture({ trees = [], doc = globalThis.document } = {}) {
  const W = Math.round((MAP_BOX.x1 - MAP_BOX.x0) * PX), H = Math.round((MAP_BOX.z1 - MAP_BOX.z0) * PX);
  const cv = doc.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');

  // Ground: sampled every S metres, coloured by height, shaded by the slope towards a light in the north-west.
  const S = 4, nx = Math.ceil(W / (S * PX)) + 1, nz = Math.ceil(H / (S * PX)) + 1;
  const hs = new Float32Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) hs[j * nx + i] = P.heightAt(MAP_BOX.x0 + i * S, MAP_BOX.z0 + j * S);
  const small = doc.createElement('canvas');
  small.width = nx; small.height = nz;
  const sg = small.getContext('2d'), img = sg.createImageData(nx, nz);
  const LOW = [126, 170, 86], HIGH = [160, 168, 108], ROCK = [150, 144, 132], PIT = [168, 160, 146];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, h = hs[k];
    const hx = hs[j * nx + Math.min(nx - 1, i + 1)] - hs[j * nx + Math.max(0, i - 1)];
    const hz = hs[Math.min(nz - 1, j + 1) * nx + i] - hs[Math.max(0, j - 1) * nx + i];
    const slope = Math.hypot(hx, hz) / (4 * S);
    const x = MAP_BOX.x0 + i * S, z = MAP_BOX.z0 + j * S;
    let c = mix(LOW, HIGH, Math.min(1, Math.max(0, h / 18)));
    if (P.rrect(x, z, P.FOREST_ZONE.cx, P.FOREST_ZONE.cz, P.FOREST_ZONE.hx - 22, P.FOREST_ZONE.hz - 22, P.FOREST_ZONE.r) < 0) c = mix(c, [92, 140, 70], 0.55);
    if (h < -0.6) c = mix(c, PIT, Math.min(1, -h / 3)); // the quarry pit
    c = mix(c, ROCK, Math.min(1, Math.max(0, (slope - 0.35) * 2.5)));
    if (!P.insidePlay(x, z)) c = mix(c, [120, 124, 120], 0.45); // outside: greyed
    const shade = 1 + Math.max(-0.35, Math.min(0.35, (-hx - hz) * 0.9 / S)); // lit from the north-west
    img.data.set([c[0] * shade, c[1] * shade, c[2] * shade, 255], k * 4);
  }
  sg.putImageData(img, 0, 0);
  g.imageSmoothingEnabled = true;
  g.drawImage(small, 0, 0, nx * S * PX, nz * S * PX);

  // From here on: world metres.
  g.setTransform(PX, 0, 0, PX, -MAP_BOX.x0 * PX, -MAP_BOX.z0 * PX);
  g.lineCap = g.lineJoin = 'round';
  // River: banks, then the water.
  const river = (half, col) => {
    g.beginPath();
    for (let z = MAP_BOX.z0; z <= MAP_BOX.z1; z += 4) g.lineTo(P.riverX(z), z);
    g.lineWidth = half * 2; g.strokeStyle = col; g.stroke();
  };
  river(P.RIVER.half + 3.5, 'rgb(214,198,150)');
  river(P.RIVER.half, 'rgb(84,150,196)');
  river(P.RIVER.half * 0.45, 'rgb(98,166,210)');
  // Roads: an edge, then the surface.
  const line = (pts, w, col) => { g.beginPath(); for (const [x, z] of pts) g.lineTo(x, z); g.lineWidth = w; g.strokeStyle = col; g.stroke(); };
  for (const r of P.ROADS) line(r.pts, r.w + 1.6, r.kind === 'asphalt' ? 'rgb(225,225,215)' : 'rgb(160,134,96)');
  line(FOREST_ROAD, 5.6, 'rgb(160,134,96)');
  for (const r of P.ROADS) line(r.pts, r.w, r.kind === 'asphalt' ? 'rgb(74,78,84)' : 'rgb(196,168,120)');
  line(FOREST_ROAD, 4, 'rgb(196,168,120)');
  // Market plaza, bridges.
  g.fillStyle = 'rgb(196,190,178)';
  g.fillRect(P.PLAZA.x0, P.PLAZA.z0, P.PLAZA.x1 - P.PLAZA.x0, P.PLAZA.z1 - P.PLAZA.z0);
  for (const b of P.BRIDGES) {
    g.save(); g.translate(b.x, b.z); g.rotate(-b.yaw);
    g.fillStyle = 'rgb(70,70,70)'; g.fillRect(-b.len / 2 - 0.6, -b.w / 2 - 0.6, b.len + 1.2, b.w + 1.2);
    g.fillStyle = b.kind === 'road' ? 'rgb(150,150,146)' : 'rgb(150,112,74)'; g.fillRect(-b.len / 2, -b.w / 2, b.len, b.w);
    g.restore();
  }
  // Trees: dark crowns with a lighter middle.
  for (const t of trees) {
    const r = t.broad ? 2.6 : 1.9;
    g.fillStyle = 'rgba(40,82,40,0.85)'; g.beginPath(); g.arc(t.x + 0.5, t.z + 0.6, r, 0, TAU); g.fill();
    g.fillStyle = t.broad ? 'rgba(104,150,62,0.95)' : 'rgba(62,116,58,0.95)'; g.beginPath(); g.arc(t.x, t.z, r * 0.8, 0, TAU); g.fill();
  }
  // The base's fence.
  const f = P.BASE_FENCE;
  g.setLineDash([2, 1.2]); g.lineWidth = 0.8; g.strokeStyle = 'rgba(60,60,60,0.9)';
  g.strokeRect(f.x0, f.z0, f.x1 - f.x0, f.z1 - f.z0);
  g.setLineDash([]);
  // Buildings: a shadow, the roof colour, an outline.
  const roofOf = (b) => (b.roof ? hex(b.roof) : b.wall ? mix(hex(b.wall), [90, 90, 90], 0.35) : [120, 126, 112]);
  for (const b of P.BUILDINGS) {
    const [hx, hz] = P.FOOT[b.type];
    g.save(); g.translate(b.x, b.z); g.rotate(-(b.rot * Math.PI) / 180);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-hx + 0.9, -hz + 1.1, hx * 2, hz * 2);
    g.fillStyle = rgb(roofOf(b)); g.fillRect(-hx, -hz, hx * 2, hz * 2);
    g.lineWidth = 0.5; g.strokeStyle = 'rgba(20,20,20,0.8)'; g.strokeRect(-hx, -hz, hx * 2, hz * 2);
    g.restore();
  }
  // The forest's two old houses and its towers.
  for (const h of HOUSES) {
    g.save(); g.translate(h.x, h.z); g.rotate(-(h.deg * Math.PI) / 180);
    g.fillStyle = 'rgb(120,86,62)'; g.fillRect(-6.4, -6.3, 15, 12.9);
    g.lineWidth = 0.5; g.strokeStyle = 'rgba(20,20,20,0.8)'; g.strokeRect(-6.4, -6.3, 15, 12.9);
    g.restore();
  }
  for (const t of TOWERS) { g.fillStyle = t.kind === 'radio' ? 'rgb(200,60,50)' : 'rgb(110,84,60)'; g.fillRect(t.x - 1.6, t.z - 1.6, 3.2, 3.2); }
  // The edge of the play area.
  g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.55)';
  g.strokeRect(P.PLAY.x0, P.PLAY.z0, P.PLAY.x1 - P.PLAY.x0, P.PLAY.z1 - P.PLAY.z0);
  g.setTransform(1, 0, 0, 1, 0, 0);
  return cv;
}

// ---------------------------------------------------------------------------------------------------------
// Drawing helpers shared by the minimap and the full map. `view` maps the world to the canvas.
function arrow(g, x, y, ang, s, fill = '#ffe14d') {
  g.save(); g.translate(x, y); g.rotate(ang);
  g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.72, s * 0.8); g.lineTo(0, s * 0.42); g.lineTo(-s * 0.72, s * 0.8); g.closePath();
  g.fillStyle = fill; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.stroke();
  g.restore();
}
function pin(g, x, y, s) {
  g.save(); g.translate(x, y);
  g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-s * 0.9, -s, -s * 0.6, -s * 1.9, 0, -s * 1.9); g.bezierCurveTo(s * 0.6, -s * 1.9, s * 0.9, -s, 0, 0);
  g.fillStyle = '#ff5ad1'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke();
  g.beginPath(); g.arc(0, -s * 1.25, s * 0.3, 0, TAU); g.fillStyle = '#fff'; g.fill();
  g.restore();
}
function zoneRings(g, zone, toX, toY, k) {
  if (!zone) return;
  const { cur, next } = zone;
  if (cur) {
    // Outside the zone: tinted.
    g.save();
    g.beginPath(); g.rect(-1e4, -1e4, 2e4, 2e4); g.arc(toX(cur.x, cur.z), toY(cur.x, cur.z), cur.r * k, 0, TAU, true);
    g.fillStyle = 'rgba(60,110,255,0.22)'; g.fill('evenodd');
    g.restore();
    g.beginPath(); g.arc(toX(cur.x, cur.z), toY(cur.x, cur.z), cur.r * k, 0, TAU);
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(80,150,255,0.95)'; g.stroke();
  }
  if (next) {
    g.beginPath(); g.arc(toX(next.x, next.z), toY(next.x, next.z), next.r * k, 0, TAU);
    g.setLineDash([6, 5]); g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.95)'; g.stroke(); g.setLineDash([]);
  }
}

// ---------------------------------------------------------------------------------------------------------
export function createMaps({ trees = [], root, onOpen } = {}) {
  let pic = drawMapPicture({ trees });
  const el = (tag, cls, parent = root) => { const e = document.createElement(tag); if (cls) e.className = cls; parent.appendChild(e); return e; };

  // Minimap (a button: opens the full map).
  const mini = el('button', 'minimap');
  mini.setAttribute('aria-label', 'Map (M)'); mini.title = 'Map (M)';
  const mc = el('canvas', '', mini), mg = mc.getContext('2d');
  const where = el('div', 'mm-where', mini);
  // Compass strip.
  const comp = el('div', 'compass');
  const cc = el('canvas', '', comp), cg = cc.getContext('2d');
  // Full map.
  const full = el('div', 'fullmap hidden');
  const fc = el('canvas', '', full), fg = fc.getContext('2d');
  const close = el('button', 'fm-close', full); close.textContent = '✕'; close.setAttribute('aria-label', 'Close the map');
  const help = el('div', 'fm-help', full);
  help.textContent = 'Drag to move · pinch or wheel to zoom · tap to set a marker';
  const zoomBtns = el('div', 'fm-zoom', full);
  const zin = el('button', '', zoomBtns), zout = el('button', '', zoomBtns), zme = el('button', '', zoomBtns);
  zin.textContent = '+'; zout.textContent = '−'; zme.textContent = '◎';
  zin.setAttribute('aria-label', 'Zoom in'); zout.setAttribute('aria-label', 'Zoom out'); zme.setAttribute('aria-label', 'Centre on me');

  const me = { x: 0, z: 0, b: 0 }; // you, and the way the camera looks (bearing)
  let zone = null, marker = null, open = false, miniT = 0, lastWhere = '';
  const view = { x: 0, z: 0, k: 1 }; // full map: the world point at the middle, css px per metre
  let dpr = 1;

  const fit = (c, w, h) => { const r = Math.min(window.devicePixelRatio || 1, 2); if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); } return r; };

  // -- minimap: centred on you, the way you look up.
  function drawMini() {
    const w = mini.clientWidth, h = mini.clientHeight;
    if (!w) return;
    const r = fit(mc, w, h), g = mg;
    const R = w / 2, k = R / MINI_RANGE; // css px per metre
    g.setTransform(r, 0, 0, r, 0, 0);
    g.lineJoin = 'round';
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath(); g.arc(R, R, R - 1, 0, TAU); g.clip();
    g.fillStyle = '#6f8f5a'; g.fillRect(0, 0, w, h);
    g.translate(R, R); g.rotate(-me.b);
    g.imageSmoothingEnabled = true;
    g.drawImage(pic, (MAP_BOX.x0 - me.x) * k, (MAP_BOX.z0 - me.z) * k, (pic.width / PX) * k, (pic.height / PX) * k);
    // (zone and marker in the rotated frame: world (x, z) -> ((x - me.x) k, (z - me.z) k))
    zoneRings(g, zone, (x) => (x - me.x) * k, (x, z) => (z - me.z) * k, k);
    if (marker) {
      // Pinned to the rim when it is off the minimap.
      let dx = (marker.x - me.x) * k, dz = (marker.z - me.z) * k; const d = Math.hypot(dx, dz), lim = R - 10;
      if (d > lim) { dx *= lim / d; dz *= lim / d; }
      g.save(); g.translate(dx, dz); g.rotate(me.b); pin(g, 0, 0, 7); g.restore();
    }
    g.restore();
    // North on the rim.
    const nx = R + Math.sin(-me.b) * (R - 9), ny = R - Math.cos(-me.b) * (R - 9);
    g.font = '800 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.8)'; g.strokeText('N', nx, ny); g.fillStyle = '#ff6a50'; g.fillText('N', nx, ny);
    // You (the camera's view as a soft cone, then the arrow).
    const cone = g.createRadialGradient(R, R, 0, R, R, R * 0.7);
    cone.addColorStop(0, 'rgba(255,255,255,0.35)'); cone.addColorStop(1, 'rgba(255,255,255,0)');
    g.beginPath(); g.moveTo(R, R); g.arc(R, R, R * 0.7, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); g.closePath(); g.fillStyle = cone; g.fill();
    arrow(g, R, R, 0, 8);
  }

  // -- compass: a strip of degrees and directions, the way you look in the middle.
  function drawCompass() {
    const w = comp.clientWidth, h = comp.clientHeight;
    if (!w) return;
    const r = fit(cc, w, h), g = cg;
    g.setTransform(r, 0, 0, r, 0, 0);
    g.lineJoin = 'round';
    g.clearRect(0, 0, w, h);
    const span = (110 * Math.PI) / 180, k = w / span, deg = (me.b * 180) / Math.PI;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let d = Math.floor(deg - 60); d <= deg + 60; d++) {
      if (d % 5) continue;
      const x = w / 2 + ((d - deg) * Math.PI / 180) * k, dd = ((d % 360) + 360) % 360;
      const edge = 1 - Math.min(1, Math.abs(x - w / 2) / (w / 2)); // fades out to the ends
      g.globalAlpha = Math.min(1, edge * 2.2);
      if (dd % 45 === 0) {
        g.font = '800 13px system-ui, sans-serif'; g.fillStyle = dd === 0 ? '#ff6a50' : '#fff';
        g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.strokeText(DIRS[dd / 45], x, h * 0.36); g.fillText(DIRS[dd / 45], x, h * 0.36);
      } else if (dd % 15 === 0) {
        g.font = '600 9px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillText(String(dd), x, h * 0.36);
      }
      g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect(x - 0.5, h * 0.66, 1, dd % 15 ? 4 : 7);
    }
    // Marker's bearing.
    if (marker) {
      let a = (bearingOf(marker.x - me.x, marker.z - me.z) * 180) / Math.PI - deg;
      a = ((a + 540) % 360) - 180;
      g.globalAlpha = 1;
      const x = Math.max(6, Math.min(w - 6, w / 2 + (a * Math.PI / 180) * k));
      pin(g, x, h - 1, 5);
    }
    g.globalAlpha = 1;
    g.fillStyle = '#ffe14d'; g.beginPath(); g.moveTo(w / 2, h - 2); g.lineTo(w / 2 - 5, h + 4); g.lineTo(w / 2 + 5, h + 4); g.fill();
    g.fillRect(w / 2 - 1, h * 0.6, 2, h * 0.4);
  }

  // -- full map: north up, zoom and pan.
  const minK = () => Math.min(fc.clientWidth / (P.PLAY.x1 - P.PLAY.x0 + 30), fc.clientHeight / (P.PLAY.z1 - P.PLAY.z0 + 30));
  const clampView = () => {
    view.k = Math.max(minK(), Math.min(8, view.k));
    view.x = Math.max(P.PLAY.x0, Math.min(P.PLAY.x1, view.x));
    view.z = Math.max(P.PLAY.z0, Math.min(P.PLAY.z1, view.z));
  };
  const sx = (x) => fc.clientWidth / 2 + (x - view.x) * view.k, sy = (z) => fc.clientHeight / 2 + (z - view.z) * view.k;
  const wx = (px) => view.x + (px - fc.clientWidth / 2) / view.k, wz = (py) => view.z + (py - fc.clientHeight / 2) / view.k;
  function drawFull() {
    const w = fc.clientWidth, h = fc.clientHeight;
    if (!w) return;
    const r = fit(fc, w, h), g = fg;
    g.setTransform(r, 0, 0, r, 0, 0);
    g.lineJoin = 'round';
    g.fillStyle = '#26301f'; g.fillRect(0, 0, w, h);
    g.imageSmoothingEnabled = view.k * r < PX * 1.5;
    g.drawImage(pic, sx(MAP_BOX.x0), sy(MAP_BOX.z0), (pic.width / PX) * view.k, (pic.height / PX) * view.k);
    // A grid every 50 m, lettered and numbered along the edges.
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.14)'; g.font = '600 10px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.6)';
    g.textAlign = 'center'; g.textBaseline = 'top';
    for (let x = Math.ceil(P.PLAY.x0 / 50) * 50, i = 0; x <= P.PLAY.x1; x += 50, i++) { g.beginPath(); g.moveTo(sx(x), sy(P.PLAY.z0)); g.lineTo(sx(x), sy(P.PLAY.z1)); g.stroke(); }
    for (let z = Math.ceil(P.PLAY.z0 / 50) * 50; z <= P.PLAY.z1; z += 50) { g.beginPath(); g.moveTo(sx(P.PLAY.x0), sy(z)); g.lineTo(sx(P.PLAY.x1), sy(z)); g.stroke(); }
    zoneRings(g, zone, sx, (x, z) => sy(z), view.k);
    // District names, bigger zoomed in; the landmark.
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const fs = Math.max(11, Math.min(22, 7 + view.k * 4));
    g.font = `800 ${fs.toFixed(0)}px system-ui, sans-serif`;
    for (const d of P.DISTRICTS) {
      const x = sx(d.cx), y = sy(d.cz - (d.id === 'forest' ? 26 : 0));
      g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(d.name.toUpperCase(), x, y);
      g.fillStyle = '#fff'; g.fillText(d.name.toUpperCase(), x, y);
      g.fillStyle = d.color; g.fillRect(x - 14, y + fs * 0.65, 28, 3);
    }
    const L = P.LANDMARK;
    g.beginPath(); g.arc(sx(L.x), sy(L.z), 5, 0, TAU); g.fillStyle = '#ff5a3c'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
    g.font = '700 11px system-ui, sans-serif'; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(L.name, sx(L.x), sy(L.z) + 14); g.fillStyle = '#ffd9cf'; g.fillText(L.name, sx(L.x), sy(L.z) + 14);
    // Marker, you.
    if (marker) {
      pin(g, sx(marker.x), sy(marker.z), 10);
      const d = Math.hypot(marker.x - me.x, marker.z - me.z);
      g.font = '700 11px system-ui, sans-serif'; g.lineWidth = 3; g.strokeStyle = '#000';
      g.strokeText(`${d.toFixed(0)} m`, sx(marker.x), sy(marker.z) + 10); g.fillStyle = '#fff'; g.fillText(`${d.toFixed(0)} m`, sx(marker.x), sy(marker.z) + 10);
    }
    arrow(g, sx(me.x), sy(me.z), me.b, 10);
    // Scale bar.
    const m = [10, 25, 50, 100, 200].find((v) => v * view.k > 60) ?? 200;
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(14, h - 30, m * view.k + 12, 20);
    g.fillStyle = '#fff'; g.fillRect(20, h - 18, m * view.k, 3);
    g.font = '600 10px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(`${m} m`, 22, h - 24);
  }

  let helpT = 0;
  function setOpen(v) {
    if (v === open) return;
    open = v;
    full.classList.toggle('hidden', !open);
    if (open) { help.classList.remove('gone'); clearTimeout(helpT); helpT = setTimeout(() => help.classList.add('gone'), 5000); view.x = me.x; view.z = me.z; view.k = 0; clampView(); view.k = Math.max(view.k, minK() * 1.6); clampView(); drawFull(); }
    onOpen?.(open);
  }

  // Input on the full map: one pointer drags (or taps), two pinch.
  const pts = new Map();
  let tap = null, pinch = null;
  fc.addEventListener('pointerdown', (e) => {
    fc.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, { x: e.offsetX, y: e.offsetY });
    if (pts.size === 1) tap = { x: e.offsetX, y: e.offsetY, t: performance.now() };
    else { tap = null; const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: view.k }; }
  });
  fc.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y;
    p.x = e.offsetX; p.y = e.offsetY;
    if (pts.size === 1) {
      if (tap && Math.hypot(e.offsetX - tap.x, e.offsetY - tap.y) > 8) tap = null;
      if (!tap) { view.x -= dx / view.k; view.z -= dy / view.k; }
    } else if (pinch) {
      const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const wx0 = wx(mx), wz0 = wz(my);
      view.k = (pinch.k * Math.hypot(a.x - b.x, a.y - b.y)) / Math.max(1, pinch.d);
      clampView();
      view.x += wx0 - wx(mx); view.z += wz0 - wz(my); // (zoom about the fingers)
    }
    clampView();
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (pts.size < 2) pinch = null;
    if (tap && pts.size === 0 && performance.now() - tap.t < 400) {
      const x = wx(tap.x), z = wz(tap.y);
      if (marker && Math.hypot(sx(marker.x) - tap.x, sy(marker.z) - tap.y) < 22) marker = null;
      else if (P.insidePlay(x, z)) marker = { x, z };
    }
    tap = null;
  };
  fc.addEventListener('pointerup', up);
  fc.addEventListener('pointercancel', (e) => { tap = null; up(e); });
  fc.addEventListener('wheel', (e) => {
    e.preventDefault();
    const wx0 = wx(e.offsetX), wz0 = wz(e.offsetY);
    view.k *= Math.exp(-e.deltaY * 0.0015); clampView();
    view.x += wx0 - wx(e.offsetX); view.z += wz0 - wz(e.offsetY); clampView();
  }, { passive: false });
  const zoomBy = (f) => { view.k *= f; clampView(); };
  zin.addEventListener('click', () => zoomBy(1.5));
  zout.addEventListener('click', () => zoomBy(1 / 1.5));
  zme.addEventListener('click', () => { view.x = me.x; view.z = me.z; clampView(); });
  close.addEventListener('click', () => setOpen(false));
  mini.addEventListener('click', () => setOpen(true));
  for (const b of [mini, close, zin, zout, zme]) b.addEventListener('pointerdown', (e) => e.stopPropagation());
  full.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

  return {
    get picture() { return pic; },
    // Draw the map picture again with these trees (the forest's own are placed once its models load).
    setTrees(t) { pic = drawMapPicture({ trees: t }); },
    get open() { return open; },
    setOpen,
    toggle() { setOpen(!open); },
    get marker() { return marker; },
    setMarker(m) { marker = m; },
    // zone: { cur: {x, z, r}, next: {x, z, r} } or null.
    setZone(z) { zone = z; },
    // Every frame: where you are and the bearing you look along (radians, 0 north, clockwise).
    update(dt, x, z, bearing) {
      me.x = x; me.z = z; me.b = ((bearing % TAU) + TAU) % TAU;
      if (open) { drawFull(); return; }
      drawCompass();
      miniT -= dt;
      if (miniT <= 0) {
        miniT = 1 / 30; drawMini();
        const name = P.districtAt(x, z)?.name ?? '';
        if (name !== lastWhere) where.textContent = lastWhere = name;
      }
    },
  };
}
