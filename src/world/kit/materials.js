// The kit's materials (made once, shared by every kit building), painted on canvases in the town's watercolour
// street style (world/wcBuilding.js):
//  - wall: the town's own cream wash (paints().wallTex) and its warm glow, as the other watercolour buildings;
//  - trim: the trim sheet, STRIP_N strips stacked up one texture (kit/assemble.js STRIPS): sandstone, plinth stone,
//    coping, dark wood, painted steel, a teal door, red booth fabric, laminate, cardboard, brushed steel, the awning's
//    stripes, white tiles, a lampshade, brass, a chalkboard, near-black;
//  - plaster, panel (wainscot), tile, wood (floorboards), concrete, roof: tiling washes;
//  - lamp: the lamps' lit undersides; decal: a 4 x 4 atlas (rain streaks, cracks, damp, soot, posters, stains, ...).
// Every one is toon (the game's ramp) with the kit's shader on top: the colour times the baked occlusion, the paint's
// glow times the baked light (kit/bake.js), grime rising from the ground outside, the town's pigment wash.
import * as THREE from 'three';
import { toonRamp } from '../look.js';
import { paints, WC } from '../wcBuilding.js';
import { STRIP_N, STRIPS } from './assemble.js';

export const KIT_LOOK = {
  glow: { wall: WC.glow.wall, trim: 0.3, inside: 0.5 }, // the paint's own glow (inside: times the baked light)
  ao: 0.9, // how much of the baked occlusion darkens the colour
  grime: { h: 0.75, k: 0.32 }, // outside: how high dirt rises from the ground (m), how dark
  wash: 0.12, // the pigment wash over the inside's colours
};

let seed = 11;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, rep = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };

// watercolour helpers: soft blotches, grain
function blotches(x, w, h, cols, n = 20, rMin = 20, rMax = 90) {
  for (let i = 0; i < n; i++) {
    const px = rnd() * w, py = rnd() * h, r = rMin + rnd() * (rMax - rMin);
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      const g = x.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
      g.addColorStop(0, cols[i % cols.length]); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
    }
  }
}
function grain(x, w, h, k = 10) {
  const im = x.getImageData(0, 0, w, h), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * k; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(im, 0, 0);
}
const pencil = (x, a = 0.22) => { x.strokeStyle = `rgba(80,70,85,${a})`; x.lineWidth = 1.5; };
const wob = (x, x0, y0, x1, y1) => { x.beginPath(); const n = 8; for (let i = 0; i <= n; i++) { const t = i / n, px = x0 + (x1 - x0) * t + (rnd() - 0.5) * 1.5, py = y0 + (y1 - y0) * t + (rnd() - 0.5) * 1.5; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); };

// ---- the trim sheet ----
function trimSheet(S) {
  const W = S, H = S * 2, sh = H / STRIP_N, c = canvas(W, H), x = c.getContext('2d');
  const strip = (name, base, fn) => { const y = STRIPS[name] * sh; x.save(); x.beginPath(); x.rect(0, y, W, sh); x.clip(); x.translate(0, y); x.fillStyle = base; x.fillRect(0, 0, W, sh); fn?.(sh); x.restore(); };
  const shade = (top = 0.12, bot = 0.18) => { const g = x.createLinearGradient(0, 0, 0, sh); g.addColorStop(0, `rgba(255,250,240,${top})`); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(60,40,50,${bot})`); x.fillStyle = g; x.fillRect(0, 0, W, sh); };
  strip('stone', '#e2cfb4', (h) => { blotches(x, W, h, ['rgba(250,215,175,0.35)', 'rgba(190,170,190,0.25)', 'rgba(230,200,160,0.3)'], 14, 15, 60); pencil(x, 0.25); for (let u = 0; u < W; u += W / 3.3) wob(x, u + rnd() * 4, 0, u + rnd() * 4, h); shade(); });
  strip('plinth', '#a8988a', (h) => { blotches(x, W, h, ['rgba(120,100,110,0.35)', 'rgba(170,150,130,0.35)'], 18, 10, 40); pencil(x, 0.3); for (let u = 0; u < W; u += W / 4) wob(x, u, 0, u + 3, h); wob(x, 0, h * 0.5, W, h * 0.5); shade(0.1, 0.25); });
  strip('coping', '#ece4d8', (h) => { blotches(x, W, h, ['rgba(200,200,215,0.3)', 'rgba(240,215,190,0.3)'], 10, 15, 50); x.fillStyle = 'rgba(90,80,100,0.25)'; x.fillRect(0, h * 0.86, W, h * 0.14); shade(0.15, 0.1); });
  strip('wood', '#7a4e36', (h) => { for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(${40 + rnd() * 30},${25 + rnd() * 15},20,${0.15 + rnd() * 0.2})`; x.lineWidth = 1 + rnd() * 2; const y = rnd() * h; wob(x, 0, y, W, y + (rnd() - 0.5) * 6); } blotches(x, W, h, ['rgba(160,100,60,0.3)'], 8, 20, 50); shade(0.18, 0.2); });
  strip('metal', '#3b4049', (h) => { blotches(x, W, h, ['rgba(90,100,120,0.35)', 'rgba(30,30,40,0.3)'], 12, 10, 40); for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(150,140,130,${0.2 + rnd() * 0.2})`; x.fillRect(rnd() * W, rnd() * h, 2 + rnd() * 5, 1 + rnd() * 3); } shade(0.15, 0.2); });
  strip('door', '#3f7c78', (h) => { blotches(x, W, h, ['rgba(80,150,140,0.35)', 'rgba(30,70,80,0.3)'], 12, 15, 50); x.strokeStyle = 'rgba(20,40,45,0.45)'; x.lineWidth = 2; for (let u = 0; u < W; u += W / 10) wob(x, u, 0, u, h); shade(0.15, 0.2); });
  strip('fabric', '#a8363a', (h) => { blotches(x, W, h, ['rgba(200,80,80,0.3)', 'rgba(110,20,40,0.35)'], 16, 10, 30); x.fillStyle = 'rgba(60,10,20,0.35)'; for (let u = W / 16; u < W; u += W / 8) for (const v of [0.33, 0.66]) { x.beginPath(); x.arc(u, h * v, 2.5, 0, 7); x.fill(); } shade(0.2, 0.25); });
  strip('laminate', '#efe6d4', (h) => { blotches(x, W, h, ['rgba(220,200,180,0.35)', 'rgba(200,210,220,0.3)'], 10, 20, 60); shade(0.2, 0.12); });
  strip('cardboard', '#c49a64', (h) => { blotches(x, W, h, ['rgba(150,110,60,0.35)', 'rgba(220,180,120,0.3)'], 14, 10, 40); x.fillStyle = 'rgba(200,170,120,0.8)'; x.fillRect(0, h * 0.45, W, h * 0.1); pencil(x, 0.2); for (let u = 0; u < W; u += W / 6) wob(x, u, 0, u, h); shade(0.12, 0.2); });
  strip('steel', '#c3c8cc', (h) => { for (let i = 0; i < 60; i++) { x.strokeStyle = `rgba(${150 + rnd() * 80},${155 + rnd() * 80},${160 + rnd() * 80},0.25)`; const y = rnd() * h; wob(x, 0, y, W, y); } shade(0.25, 0.2); });
  strip('awning', '#f1ece0', (h) => { x.fillStyle = '#c9443e'; for (let u = 0; u < W; u += W / 8) x.fillRect(u, 0, W / 16, h); blotches(x, W, h, ['rgba(255,240,220,0.25)', 'rgba(120,40,40,0.2)'], 12, 15, 50); shade(0.15, 0.2); });
  strip('ctile', '#f4f2ec', (h) => { pencil(x, 0.3); for (let u = 0; u < W; u += h / 2) wob(x, u, 0, u, h); wob(x, 0, h / 2, W, h / 2); shade(0.1, 0.1); });
  strip('shade', '#e8d2a0', (h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#d8b878'); g.addColorStop(1, '#fff2c8'); x.fillStyle = g; x.fillRect(0, 0, W, h); });
  strip('brass', '#b8913e', (h) => { blotches(x, W, h, ['rgba(250,220,140,0.4)', 'rgba(110,80,30,0.3)'], 10, 10, 40); shade(0.3, 0.25); });
  strip('chalk', '#2f3a34', (h) => { blotches(x, W, h, ['rgba(200,210,200,0.12)'], 10, 20, 60); });
  strip('dark', '#25262c');
  grain(x, W, H, 8);
  const t = tex(c); t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

// ---- tiling washes ----
function washTex(S, base, cols, extra) {
  const c = canvas(S, S), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  blotches(x, S, S, cols, 26, S * 0.06, S * 0.22);
  extra?.(x, S);
  grain(x, S, S, 9);
  return tex(c);
}
const planks = (x, S) => { // floorboards: 2 m a repeat, boards 0.2 m wide, staggered ends
  const n = 10, bw = S / n;
  for (let i = 0; i < n; i++) {
    x.fillStyle = `rgba(${90 + rnd() * 40},${55 + rnd() * 25},${35 + rnd() * 15},${0.12 + rnd() * 0.12})`; x.fillRect(0, i * bw, S, bw);
    pencil(x, 0.35); wob(x, 0, i * bw, S, i * bw);
    const e = rnd() * S; wob(x, e, i * bw, e, (i + 1) * bw); wob(x, (e + S / 2) % S, i * bw, (e + S / 2) % S, (i + 1) * bw);
    for (let k = 0; k < 6; k++) { x.strokeStyle = 'rgba(60,35,20,0.12)'; const y = i * bw + rnd() * bw; wob(x, rnd() * S, y, rnd() * S, y); }
  }
};
const tiles = (x, S) => { const n = 8, s = S / n; pencil(x, 0.3); for (let i = 0; i <= n; i++) { wob(x, i * s, 0, i * s, S); wob(x, 0, i * s, S, i * s); } for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if ((i + j) % 2) { x.fillStyle = 'rgba(70,110,120,0.12)'; x.fillRect(i * s + 2, j * s + 2, s - 4, s - 4); } };
const panel = (x, S) => { x.strokeStyle = 'rgba(40,25,15,0.35)'; x.lineWidth = 3; for (let u = 0; u < S; u += S / 4) { x.strokeRect(u + S * 0.03, S * 0.12, S / 4 - S * 0.06, S * 0.76); } };
const concrete = (x, S) => { for (let i = 0; i < 300; i++) { x.fillStyle = `rgba(80,80,90,${rnd() * 0.15})`; x.fillRect(rnd() * S, rnd() * S, 1 + rnd() * 3, 1 + rnd() * 3); } pencil(x, 0.15); wob(x, 0, S / 2, S, S / 2); wob(x, S / 2, 0, S / 2, S); };
const roofTiles = (x, S) => { const n = 4, s = S / n; pencil(x, 0.28); for (let i = 0; i <= n; i++) { wob(x, i * s, 0, i * s, S); wob(x, 0, i * s, S, i * s); } };

// ---- the decal atlas ----
function decalAtlas(S) {
  const c = canvas(S, S), x = c.getContext('2d'), s = S / 4;
  const cell = (k, fn) => { x.save(); x.translate((k % 4) * s, Math.floor(k / 4) * s); x.beginPath(); x.rect(0, 0, s, s); x.clip(); fn(s); x.restore(); };
  const soft = (cx, cy, r, col) => { const g = x.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(cx - r, cy - r, r * 2, r * 2); };
  cell(0, (s) => { for (let i = 0; i < 9; i++) { const px = s * (0.2 + rnd() * 0.6), w = 3 + rnd() * 10, g = x.createLinearGradient(0, 0, 0, s * (0.5 + rnd() * 0.5)); g.addColorStop(0, 'rgba(90,80,95,0.45)'); g.addColorStop(1, 'rgba(90,80,95,0)'); x.fillStyle = g; x.fillRect(px, 0, w, s); } }); // leak
  cell(1, (s) => { x.strokeStyle = 'rgba(60,50,60,0.7)'; x.lineWidth = 2; let px = s * 0.1, py = s * 0.1; x.beginPath(); x.moveTo(px, py); for (let i = 0; i < 9; i++) { px += s * 0.09; py += s * (0.04 + rnd() * 0.08) * (rnd() < 0.3 ? -0.5 : 1); x.lineTo(px, py); if (rnd() < 0.3) { x.moveTo(px, py); x.lineTo(px + s * 0.08, py - s * 0.1); x.moveTo(px, py); } } x.stroke(); }); // crack
  cell(2, (s) => { for (let i = 0; i < 14; i++) soft(rnd() * s, s * (0.5 + rnd() * 0.5), s * (0.1 + rnd() * 0.2), 'rgba(90,110,80,0.3)'); }); // damp
  cell(3, (s) => { for (let i = 0; i < 10; i++) soft(s * (0.2 + rnd() * 0.6), s * (0.1 + rnd() * 0.3), s * 0.25, 'rgba(50,45,50,0.25)'); }); // soot
  const poster = (k, bg, ink, lines) => cell(k, (s) => { x.fillStyle = bg; x.fillRect(s * 0.06, s * 0.04, s * 0.88, s * 0.92); x.fillStyle = ink; x.font = `bold ${Math.round(s * 0.14)}px sans-serif`; x.textAlign = 'center'; lines.forEach((l, i) => x.fillText(l, s / 2, s * (0.28 + i * 0.22))); x.strokeStyle = 'rgba(40,30,30,0.5)'; x.lineWidth = 2; x.strokeRect(s * 0.06, s * 0.04, s * 0.88, s * 0.92); for (let i = 0; i < 4; i++) soft(rnd() * s, rnd() * s, s * 0.2, 'rgba(240,220,190,0.25)'); });
  poster(4, '#f4d8a8', '#8a2a24', ['라멘', '₩7,000', '★★★']); poster(5, '#cfe2ea', '#203a5a', ['LIVE', '토요일', '9PM']);
  cell(6, (s) => { for (let i = 0; i < 5; i++) soft(s * (0.3 + rnd() * 0.4), s * (0.3 + rnd() * 0.4), s * (0.1 + rnd() * 0.25), 'rgba(80,55,40,0.28)'); }); // stain
  cell(7, (s) => { x.strokeStyle = 'rgba(40,35,40,0.35)'; for (let i = 0; i < 26; i++) { x.lineWidth = 1 + rnd() * 2; const px = rnd() * s, py = rnd() * s; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rnd() - 0.5) * s * 0.3, py + (rnd() - 0.5) * s * 0.08); x.stroke(); } }); // scuff
  cell(8, (s) => { const g = x.createLinearGradient(0, s, 0, 0); g.addColorStop(0, 'rgba(60,50,50,0.4)'); g.addColorStop(1, 'rgba(60,50,50,0)'); x.fillStyle = g; x.fillRect(0, 0, s, s); }); // grime
  cell(9, (s) => { for (let i = 0; i < 12; i++) { x.fillStyle = 'rgba(200,190,175,0.7)'; x.beginPath(); const px = rnd() * s, py = rnd() * s; for (let k = 0; k < 6; k++) x.lineTo(px + (rnd() - 0.5) * 30, py + (rnd() - 0.5) * 20); x.fill(); } }); // chips
  cell(10, (s) => { x.strokeStyle = 'rgba(70,60,140,0.7)'; x.lineWidth = 5; x.beginPath(); x.moveTo(s * 0.1, s * 0.6); for (let i = 0; i < 6; i++) x.quadraticCurveTo(s * (0.15 + i * 0.13), s * (0.2 + rnd() * 0.3), s * (0.2 + i * 0.13), s * 0.6); x.stroke(); }); // tag
  cell(11, (s) => { x.fillStyle = 'rgba(60,64,70,0.85)'; x.fillRect(s * 0.15, s * 0.15, s * 0.7, s * 0.7); x.fillStyle = 'rgba(25,25,30,0.9)'; for (let i = 0; i < 7; i++) x.fillRect(s * 0.2, s * (0.2 + i * 0.09), s * 0.6, s * 0.04); }); // vent
  cell(12, (s) => { x.fillStyle = '#6b4a30'; x.fillRect(0, 0, s, s * 0.78); x.fillStyle = '#2f3a34'; x.fillRect(s * 0.04, s * 0.04, s * 0.92, s * 0.7); x.fillStyle = 'rgba(240,240,230,0.85)'; x.font = `${Math.round(s * 0.085)}px sans-serif`; ['오늘의 메뉴', '김치찌개  8,000', '비빔밥  9,000', '라멘  7,000', '떡볶이  5,000'].forEach((l, i) => x.fillText(l, s * 0.1, s * (0.15 + i * 0.13))); }); // menu board
  cell(13, (s) => { x.strokeStyle = 'rgba(90,60,40,0.3)'; x.lineWidth = 4; for (let i = 0; i < 3; i++) { x.beginPath(); x.arc(s * (0.3 + rnd() * 0.4), s * (0.3 + rnd() * 0.4), s * 0.08, 0, 7); x.stroke(); } }); // rings
  cell(14, (s) => { for (let i = 0; i < 40; i++) soft(rnd() * s, rnd() * s, s * 0.08, 'rgba(120,100,80,0.18)'); }); // dust
  cell(15, (s) => { for (let i = 0; i < 4; i++) soft(s * (0.2 + rnd() * 0.6), s * (0.2 + rnd() * 0.6), s * 0.09, 'rgba(60,50,50,0.3)'); }); // hand prints
  const t = tex(c, false); return t;
}

// The kit's shader on a toon material: kbake (occlusion, light), outside grime, the pigment wash.
function kitShade(m, { glow, grime = 0, inside = false, washTex }) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.kGlow = { value: glow }; sh.uniforms.kAO = { value: KIT_LOOK.ao }; sh.uniforms.kGrime = { value: grime }; sh.uniforms.kGrimeH = { value: KIT_LOOK.grime.h };
    sh.uniforms.kWash = { value: washTex }; sh.uniforms.kWashK = { value: inside ? KIT_LOOK.wash : 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kbake;\nvarying vec2 vKB;\nvarying vec3 vKPos;\nvarying vec3 vKN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvKB = kbake;\nvKPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvKN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float kGlow; uniform float kAO; uniform float kGrime; uniform float kGrimeH; uniform sampler2D kWash; uniform float kWashK;\nvarying vec2 vKB; varying vec3 vKPos; varying vec3 vKN;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 an = abs(vKN); vec2 wuv = an.y > 0.6 ? vKPos.xz * 0.5 : vec2((an.x > an.z ? vKPos.z : vKPos.x) * 0.5, vKPos.y * 0.5);
  vec3 w = texture2D(kWash, wuv).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), w * 1.08, kWashK);
  diffuseColor.rgb *= mix(1.0, vKB.x, kAO);
  float g = kGrime * (1.0 - smoothstep(0.0, kGrimeH, vKPos.y)) * (0.6 + 0.8 * w.g) * (1.0 - an.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.5, 0.52), g);
}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance = diffuseColor.rgb * kGlow * vKB.y;`);
  };
  m.customProgramCacheKey = () => 'kit' + (inside ? 'i' : 'o') + (grime ? 'g' : '');
  m.userData.kit = true;
  return m;
}

let cache = null;
// lite: phones with little memory (half-size textures).
export function kitMaterials({ lite = false } = {}) {
  if (cache) return cache;
  seed = 11;
  const S = lite ? 256 : 512, { wallTex } = paints();
  const toon = (o) => new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...o });
  const trimTex = trimSheet(lite ? 256 : 512);
  const T = {
    plaster: washTex(S, '#f1e8da', ['rgba(240,200,180,0.1)', 'rgba(200,210,230,0.09)', 'rgba(250,230,190,0.1)']),
    panel: washTex(S, '#8a5a3c', ['rgba(140,90,60,0.3)', 'rgba(70,40,30,0.25)'], panel),
    tile: washTex(S, '#f2f0ea', ['rgba(200,220,225,0.25)', 'rgba(240,230,210,0.2)'], tiles),
    wood: washTex(S, '#b07a50', ['rgba(170,110,70,0.3)', 'rgba(120,75,45,0.25)', 'rgba(210,160,110,0.25)'], planks),
    concrete: washTex(S, '#b9b4ac', ['rgba(150,150,160,0.3)', 'rgba(200,190,170,0.25)'], concrete),
    roof: washTex(S, '#d8c8b4', ['rgba(200,170,150,0.14)', 'rgba(180,180,200,0.12)'], roofTiles),
    decal: decalAtlas(lite ? 512 : 1024),
  };
  const inside = (map, o = {}) => kitShade(toon({ map, color: 0xffffff, ...o }), { glow: KIT_LOOK.glow.inside, inside: true, washTex: wallTex });
  cache = {
    wall: kitShade(toon({ map: wallTex, color: 0xf2e2cc }), { glow: KIT_LOOK.glow.wall, grime: KIT_LOOK.grime.k, washTex: wallTex }),
    trim: kitShade(toon({ map: trimTex, color: 0xffffff }), { glow: KIT_LOOK.glow.trim, grime: KIT_LOOK.grime.k * 0.6, washTex: wallTex }),
    trimIn: inside(trimTex),
    plaster: inside(T.plaster), panel: inside(T.panel), tile: inside(T.tile), wood: inside(T.wood), concrete: inside(T.concrete),
    roof: kitShade(toon({ map: T.roof, color: 0xffffff }), { glow: KIT_LOOK.glow.trim, washTex: wallTex }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff0c8 }),
    decal: new THREE.MeshBasicMaterial({ map: T.decal, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.9 }),
    textures: [wallTex, trimTex, ...Object.values(T)],
  };
  cache.decal.userData.kit = true; cache.lamp.userData.kit = true;
  return cache;
}
