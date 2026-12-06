// Procedural PBR textures for Verdant Ridge's buildings and props: a colour map and a normal map (from a height
// map, Sobel) drawn on canvases. Original, no download, mipmapped. Colours are light and fairly neutral where a
// building tints them with its own colour (vertex colours): plaster, siding, roof tiles, metal, fabric.
// size: 512 (256 on Performance graphics).
import * as THREE from 'three';
import { rng } from './plan.js';

function canvas(n) { const c = document.createElement('canvas'); c.width = c.height = n; return c; }

// Normal map from a height map (Float32Array n*n, 0..1, tiling).
function normalFrom(h, n, strength) {
  const c = canvas(n), g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
// Smooth tiling noise on an n*n grid (value noise, period p cells).
function tileNoise(n, p, seed) {
  const r = rng(seed), grid = Array.from({ length: p * p }, r), out = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const fx = (x / n) * p, fy = (y / n) * p, xi = Math.floor(fx), yi = Math.floor(fy), u = fx - xi, v = fy - yi;
    const s = (a) => a * a * (3 - 2 * a), g = (i, j) => grid[((j % p + p) % p) * p + ((i % p + p) % p)];
    const a = g(xi, yi), b = g(xi + 1, yi), c = g(xi, yi + 1), d = g(xi + 1, yi + 1);
    out[y * n + x] = a + (b - a) * s(u) + (c - a) * s(v) + (a - b - c + d) * s(u) * s(v);
  }
  return out;
}
function fbmTile(n, seed, base = 4, oct = 4) {
  const out = new Float32Array(n * n);
  let amp = 0.5, tot = 0;
  for (let o = 0; o < oct; o++) { const t = tileNoise(n, base << o, seed + o * 17); for (let i = 0; i < out.length; i++) out[i] += t[i] * amp; tot += amp; amp *= 0.5; }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
// Colour map from a function (x, y, height) -> [r, g, b] (0..255).
function paint(n, fn) {
  const c = canvas(n), g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const [r, gg, b] = fn(x, y), i = (y * n + x) * 4;
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
const mix = (a, b, t) => a + (b - a) * t;
const sat = (v) => Math.max(0, Math.min(255, v));

// Each texture: { color: canvas, height: Float32Array, normal strength }.
const MAKERS = {
  // Smooth painted plaster (tinted per building): fine grain, soft trowel marks.
  plaster(n) {
    const h = fbmTile(n, 3, 8, 5), f = fbmTile(n, 5, 64, 2);
    for (let i = 0; i < h.length; i++) h[i] = h[i] * 0.6 + f[i] * 0.4;
    return { color: paint(n, (x, y) => { const v = 232 + (h[y * n + x] - 0.5) * 40; return [v, v, v - 4]; }), height: h, strength: 1.4 };
  },
  // Horizontal painted boards (siding), 0.2 m each on a 2 m tile: 10 boards.
  siding(n) {
    const h = new Float32Array(n * n), g = fbmTile(n, 8, 16, 3), B = n / 10;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const t = (y % B) / B; h[y * n + x] = (t < 0.08 ? 0.1 : 0.55 + 0.45 * t) * 0.85 + g[y * n + x] * 0.15; }
    return { color: paint(n, (x, y) => { const t = (y % B) / B, v = 236 - (t < 0.08 ? 70 : 0) + (g[y * n + x] - 0.5) * 30; return [v, v, v - 3]; }), height: h, strength: 3 };
  },
  // Wooden planks (floors, docks, shelters): 8 planks with grain, staggered joints. Natural colour.
  wood(n) {
    const h = new Float32Array(n * n), grain = fbmTile(n, 11, 4, 4), r = rng(4), P = n / 8;
    const tone = Array.from({ length: 8 }, () => 0.85 + r() * 0.3), off = Array.from({ length: 8 }, () => Math.floor(r() * n));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const k = Math.floor(x / P), t = (x % P) / P, j = ((y + off[k]) % n) / n;
      const gap = t < 0.05 || t > 0.97 || j < 0.006 ? 1 : 0;
      h[y * n + x] = gap ? 0 : 0.7 + 0.3 * Math.sin((grain[((y * 4) % n) * n + x] * 30) + x * 0.05) * 0.5;
    }
    return {
      color: paint(n, (x, y) => {
        const k = Math.floor(x / P), v = h[y * n + x], s = tone[k] * (0.82 + 0.18 * v);
        return v === 0 ? [62, 40, 24] : [sat(176 * s), sat(122 * s), sat(76 * s)];
      }), height: h, strength: 2.5,
    };
  },
  // Clay roof tiles (tinted per building): rows of rounded tiles, 0.3 m.
  roof(n) {
    const h = new Float32Array(n * n), g = fbmTile(n, 21, 8, 3), R = n / 6, C = n / 6;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const row = Math.floor(y / R), xx = (x + (row % 2) * C / 2) % C, u = xx / C, v = (y % R) / R;
      h[y * n + x] = Math.sqrt(Math.max(0, 1 - (2 * u - 1) ** 2)) * (0.4 + 0.6 * v) * (v > 0.92 ? 0.3 : 1) + g[y * n + x] * 0.1;
    }
    return { color: paint(n, (x, y) => { const v = 150 + h[y * n + x] * 100 + (g[y * n + x] - 0.5) * 30; return [v, v, v]; }), height: h, strength: 4 };
  },
  // Bricks, 0.25 x 0.065 m with mortar, on a 1 m tile. Warm red-brown.
  brick(n) {
    const h = new Float32Array(n * n), g = fbmTile(n, 31, 16, 3), r = rng(8), BH = n / 14, BW = n / 4;
    const tone = Array.from({ length: 64 }, () => 0.82 + r() * 0.3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const row = Math.floor(y / BH), xx = (x + (row % 2) * BW / 2) % n, u = (xx % BW) / BW, v = (y % BH) / BH;
      h[y * n + x] = u < 0.04 || v < 0.12 ? 0.1 : 0.8 + g[y * n + x] * 0.2;
    }
    return {
      color: paint(n, (x, y) => {
        const row = Math.floor(y / BH), xx = (x + (row % 2) * BW / 2) % n, id = (row * 4 + Math.floor(xx / BW)) % 64, s = tone[id];
        return h[y * n + x] < 0.2 ? [196, 186, 170] : [sat(168 * s), sat(82 * s), sat(58 * s)];
      }), height: h, strength: 3,
    };
  },
  // Concrete: pale grey, blotches and fine pores, faint form lines every 1.5 m (tile 3 m).
  concrete(n) {
    const h = fbmTile(n, 41, 4, 5), p = fbmTile(n, 43, 96, 1);
    return {
      color: paint(n, (x, y) => { const v = 186 + (h[y * n + x] - 0.5) * 50 - (p[y * n + x] < 0.25 ? 25 : 0) - ((y % (n / 2)) < 2 ? 18 : 0); return [v, v - 1, v - 4]; }),
      height: h.map((v, i) => v * 0.5 + (p[i] < 0.25 ? 0 : 0.3)), strength: 1.2,
    };
  },
  // Corrugated metal (tinted): vertical ribs every 0.125 m (tile 1 m), light weathering.
  metal(n) {
    const h = new Float32Array(n * n), g = fbmTile(n, 51, 6, 4), R = n / 8;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = 0.5 + 0.5 * Math.sin((x / R) * Math.PI * 2);
    return { color: paint(n, (x, y) => { const v = 210 + h[y * n + x] * 30 - Math.max(0, g[y * n + x] - 0.6) * 160; return [v, v, v]; }), height: h, strength: 6 };
  },
  // Plain paint for frames, doors, trims, cars (tinted): almost flat.
  paint(n) {
    const h = fbmTile(n, 61, 16, 3);
    return { color: paint(n, (x, y) => { const v = 240 + (h[y * n + x] - 0.5) * 16; return [v, v, v]; }), height: h, strength: 0.4 };
  },
  // Striped awning fabric (tinted; white stripes stay white): stripes 0.25 m on a 1 m tile.
  fabric(n) {
    const h = fbmTile(n, 71, 64, 2), S = n / 4;
    return { color: paint(n, (x, y) => { const s = (x % S) < S / 2, v = 228 + (h[y * n + x] - 0.5) * 20; return s ? [v, v, v] : [255, 255, 255].map((c) => sat(c - 18 + (h[y * n + x] - 0.5) * 20)); }), height: h, strength: 0.6, stripes: true };
  },
  // Rock: grey-violet, cracks and layers (tile 4 m).
  rock(n) {
    const h = fbmTile(n, 81, 4, 6), c = fbmTile(n, 83, 12, 3);
    return { color: paint(n, (x, y) => { const v = h[y * n + x], k = c[y * n + x]; return [sat(92 + v * 70 + k * 18), sat(88 + v * 64 + k * 12), sat(86 + v * 56 + k * 22)]; }), height: h, strength: 3.5 };
  },
  // Rubber / dark plastic.
  dark(n) {
    const h = fbmTile(n, 91, 32, 2);
    return { color: paint(n, (x, y) => { const v = 40 + h[y * n + x] * 16; return [v, v, v + 2]; }), height: h, strength: 0.5 };
  },
};

// The shared materials. key -> { mat, tile (metres a texture covers), solid, see }
// (glass and the lights are made here too: no textures.)
export function makeMaterials({ size = 512, envMap = null } = {}) {
  const out = {};
  const tex = (c, srgb) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const SPEC = {
    plaster: { tile: 2.5, rough: 0.92 },
    siding: { tile: 2, rough: 0.8 },
    wood: { tile: 2, rough: 0.85 },
    roof: { tile: 1.8, rough: 0.75 },
    brick: { tile: 1.1, rough: 0.9 },
    concrete: { tile: 3, rough: 0.95 },
    metal: { tile: 1, rough: 0.45, metal: 0.55 },
    paint: { tile: 2, rough: 0.5 },
    car: { from: 'paint', tile: 2, rough: 0.28, metal: 0.35, clearcoat: true },
    fabric: { tile: 1, rough: 0.9, solid: false, double: true },
    rock: { tile: 4, rough: 0.95 },
    dark: { tile: 1, rough: 0.8 },
  };
  const made = {};
  for (const [key, s] of Object.entries(SPEC)) {
    const src = s.from ?? key;
    made[src] ??= MAKERS[src](size);
    const t = made[src];
    const map = (t.mapTex ??= tex(t.color, true)), normalMap = (t.normalTex ??= tex(normalFrom(t.height, size, t.strength), false));
    const mat = new THREE.MeshStandardMaterial({ map, normalMap, roughness: s.rough, metalness: s.metal ?? 0, vertexColors: true, side: s.double ? THREE.DoubleSide : THREE.FrontSide, envMap, envMapIntensity: s.clearcoat ? 1.3 : 0.8 });
    mat.normalScale.setScalar(0.8);
    mat.name = 'ridge ' + key;
    out[key] = { mat, tile: s.tile, solid: s.solid !== false, see: false };
  }
  // Plain materials.
  const plain = (key, opts, extra = {}) => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...opts }); m.name = 'ridge ' + key; out[key] = { mat: m, tile: 1, solid: true, see: false, ...extra }; };
  plain('steel', { roughness: 0.35, metalness: 0.85, envMap, envMapIntensity: 1 });
  plain('light', { emissive: 0xfff2c0, emissiveIntensity: 1.4, roughness: 0.4 }, { solid: false });
  plain('chain', { roughness: 0.5, metalness: 0.6, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }, { see: true });
  plain('leaf', { roughness: 0.85 }, { solid: false });
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.32, envMap, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
  glass.name = 'ridge glass';
  out.glass = { mat: glass, tile: 1, solid: true, see: false };
  return out;
}

// Signs: words painted on boards, in one atlas (16 slots of 256 x 64). Returns { texture, slot(word) -> [u0, v0, u1, v1] }.
export function signAtlas(words) {
  const W = 1024, H = 512, c = canvas(W); c.height = H;
  const g = c.getContext('2d'), slots = new Map();
  const palette = ['#1d3557', '#e63946', '#2a9d8f', '#f4a261', '#264653', '#6a4c93', '#d62828', '#3a86ff'];
  words.forEach((w, i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 64;
    g.fillStyle = palette[i % palette.length];
    g.fillRect(x, y, 256, 64);
    g.strokeStyle = 'rgba(255,255,255,0.85)'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, 246, 54);
    g.fillStyle = '#fff'; g.font = 'bold 38px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(w, x + 128, y + 34, 230);
    slots.set(w, [x / W, 1 - (y + 64) / H, (x + 256) / W, 1 - y / H]);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { texture: t, slot: (w) => slots.get(w) ?? [0, 0, 0.25, 0.125] };
}
