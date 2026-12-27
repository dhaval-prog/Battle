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
import { LIGHTS } from '../timeOfDay.js';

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
// The plaster inside, worn (plaster: true): damp rising from the floor in tide marks, hairline cracks, patches
// skimmed over in a paler coat, here and there the plaster fallen off down to the brick behind; on the ceilings
// brown water stains in rings. All from where it is (no texture), the same for everyone.
const PLASTER_WEAR = `
float kH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kH(i), kH(i + vec2(1, 0)), f.x), mix(kH(i + vec2(0, 1)), kH(i + vec2(1, 1)), f.x), f.y); }
float kF(vec2 p) { return kN(p) * 0.55 + kN(p * 2.1) * 0.3 + kN(p * 4.3) * 0.15; }
`;
// The outside walls' finish, building by building (setKitFinishes: world/street/fronts.js FINISHES): 0 the
// painted cream wash with its small tiles (the town's own), 1 and 2 painted render (faded salmon, pale mint) with
// its joints and flaking, 3 a bare brick ground floor under ochre render, 4 small blue glazed tiles, 5 green tiles
// over a grey stone base. Worked out in the wall's shader from where it is: no more materials or draw calls.
export const KIT_FINISH = { rects: { value: Array.from({ length: 8 }, () => new THREE.Vector4(1e5, 1e5, 1e5, 1e5)) }, kinds: { value: new Array(8).fill(0) } };
export function setKitFinishes(list) { list.slice(0, 8).forEach(({ x0, z0, x1, z1, kind }, i) => { KIT_FINISH.rects.value[i].set(x0, z0, x1, z1); KIT_FINISH.kinds.value[i] = kind; }); }
const FINISH_GLSL = `
#ifdef KIT_FINISH
if (an.y < 0.6) {
  float fk = 0.0;
  for (int i = 0; i < 8; i++) { vec4 r = kFinR[i]; if (vKPos.x > r.x - 0.7 && vKPos.x < r.z + 0.7 && vKPos.z > r.y - 0.7 && vKPos.z < r.w + 0.7) fk = kFinK[i]; }
  if (fk > 0.5) {
    vec2 q = vec2(an.x > an.z ? vKPos.z : vKPos.x, vKPos.y);
    float n1 = kF(q * 0.6 + fk * 17.0), n2 = kN(q * 7.0), y = vKPos.y;
    vec3 fin;
    if (fk < 2.5 || (fk > 2.5 && fk < 3.5 && y > 3.3)) {
      // painted render: faded unevenly, darker under the sills, its joints, flakes showing the grey under it
      vec3 paint = fk < 1.5 ? vec3(0.72, 0.34, 0.26) : fk < 2.5 ? vec3(0.45, 0.66, 0.55) : vec3(0.78, 0.55, 0.22);
      fin = paint * (0.82 + 0.3 * n1) * (0.94 + 0.08 * n2);
      fin = mix(fin, fin * 1.25 + 0.06, smoothstep(0.55, 0.9, n1) * 0.5); // (sun-bleached)
      float joint = 1.0 - smoothstep(0.0, 0.012, abs(fract(y / 1.2) - 0.5) - 0.488);
      fin *= 1.0 - joint * 0.12;
      float flake = smoothstep(0.71, 0.73, kF(q * 1.3 + 61.0 + fk));
      fin = mix(fin, vec3(0.56, 0.55, 0.52) * (0.9 + 0.2 * n2), flake);
    } else if (fk < 3.5) {
      // bare brick: stretcher bond, each brick its own red, dark mortar, soot towards the foot
      vec2 bq = q / vec2(0.23, 0.075); bq.x += mod(floor(bq.y), 2.0) * 0.5;
      vec2 bf = fract(bq); float mortar = clamp(step(bf.x, 0.05) + step(bf.y, 0.11), 0.0, 1.0);
      vec3 brick = mix(vec3(0.42, 0.16, 0.1), vec3(0.58, 0.26, 0.15), kH(floor(bq))) * (0.85 + 0.3 * n2);
      fin = mix(brick, vec3(0.5, 0.47, 0.42), mortar);
      fin = mix(fin, vec3(0.62, 0.6, 0.55), (1.0 - smoothstep(3.2, 3.34, y)) * smoothstep(3.1, 3.2, y)); // (a stone band under the render)
    } else {
      // glazed tiles 10 cm square (a grey stone base on the green ones), a little uneven, light grout
      bool base = fk > 4.5 && y < 0.95;
      vec2 ts = base ? vec2(0.6, 0.3) : vec2(0.1); vec2 tq = q / ts; if (base) tq.x += mod(floor(tq.y), 2.0) * 0.5;
      vec2 tf = fract(tq); float grout = clamp(step(tf.x, base ? 0.02 : 0.07) + step(tf.y, base ? 0.04 : 0.07), 0.0, 1.0);
      vec3 tile = base ? vec3(0.42, 0.42, 0.4) * (0.85 + 0.3 * kH(floor(tq))) : (fk < 4.5 ? vec3(0.16, 0.32, 0.6) : vec3(0.18, 0.46, 0.34)) * (0.8 + 0.4 * kH(floor(tq)));
      fin = mix(tile, vec3(0.78, 0.76, 0.72), grout);
    }
    fin *= mix(1.0, vKB.x, kAO);
    fin = mix(fin, fin * vec3(0.55, 0.5, 0.52), g);
    diffuseColor.rgb = fin;
  }
}
#endif
`;
function kitShade(m, { glow, grime = 0, inside = false, washTex, plaster = false, finish = false }) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.kGlow = { value: glow }; sh.uniforms.kAO = { value: KIT_LOOK.ao }; sh.uniforms.kGrime = { value: grime }; sh.uniforms.kGrimeH = { value: KIT_LOOK.grime.h };
    sh.uniforms.kWash = { value: washTex }; sh.uniforms.kWashK = { value: inside ? KIT_LOOK.wash : 0 };
    if (finish) { sh.uniforms.kFinR = KIT_FINISH.rects; sh.uniforms.kFinK = KIT_FINISH.kinds; }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kbake;\nvarying vec2 vKB;\nvarying vec3 vKPos;\nvarying vec3 vKN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvKB = kbake;\nvKPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvKN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = (plaster ? '#define KIT_PLASTER\n' : '') + (finish ? '#define KIT_FINISH\n' : '') + sh.fragmentShader.replace('#include <common>', '#include <common>\n' + (plaster || finish ? PLASTER_WEAR : '') + (finish ? 'uniform vec4 kFinR[8]; uniform float kFinK[8];' : '') + '\nuniform float kGlow; uniform float kAO; uniform float kGrime; uniform float kGrimeH; uniform sampler2D kWash; uniform float kWashK;\nvarying vec2 vKB; varying vec3 vKPos; varying vec3 vKN;')
      .replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 an = abs(vKN); vec2 wuv = an.y > 0.6 ? vKPos.xz * 0.5 : vec2((an.x > an.z ? vKPos.z : vKPos.x) * 0.5, vKPos.y * 0.5);
  vec3 w = texture2D(kWash, wuv).rgb;
  diffuseColor.rgb *= mix(vec3(1.0), w * 1.08, kWashK);
  diffuseColor.rgb *= mix(1.0, vKB.x, kAO);
  float g = kGrime * (1.0 - smoothstep(0.0, kGrimeH, vKPos.y)) * (0.6 + 0.8 * w.g) * (1.0 - an.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.5, 0.52), g);
${FINISH_GLSL}
#ifdef KIT_PLASTER
  if (an.y < 0.6) {
    vec2 q = vec2(an.x > an.z ? vKPos.z : vKPos.x, vKPos.y);
    float h = vKPos.y - floor(vKPos.y / 4.25) * 4.25; // (height above its storey's floor)
    // damp rising: a stained band from the floor up to a wavering tide line, darker at the line
    float tide = 0.55 + kF(q * vec2(0.9, 0.4)) * 0.6;
    float damp = (1.0 - smoothstep(tide - 0.25, tide, h)) * step(0.45, kF(q * 0.31 + 7.0));
    float line = smoothstep(tide - 0.06, tide, h) * (1.0 - smoothstep(tide, tide + 0.03, h)) * step(0.45, kF(q * 0.31 + 7.0));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.8, 0.66), damp * 0.7);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.64, 0.5), line * 0.8);
    // patches skimmed paler; fallen plaster showing the brick
    float pt = kF(q * 0.55 + 31.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 1.04, 1.02), smoothstep(0.66, 0.68, pt) * 0.8);
    float bw = kF(q * 0.85 + 113.0), bare = smoothstep(0.775, 0.785, bw) * step(0.4, h) * step(0.62, kF(q * 0.13 + 41.0)); // (rare, small)
    if (bare > 0.0) {
      vec2 bq = q / vec2(0.23, 0.075); bq.x += mod(floor(bq.y), 2.0) * 0.5;
      vec2 bf = fract(bq); float mortar = step(bf.x, 0.06) + step(bf.y, 0.12);
      vec3 brick = mix(vec3(0.62, 0.32, 0.22), vec3(0.72, 0.42, 0.3), kH(floor(bq))) * (0.85 + 0.3 * kN(q * 30.0));
      vec3 b2 = mix(brick, vec3(0.78, 0.74, 0.66), clamp(mortar, 0.0, 1.0));
      float edge = smoothstep(0.775, 0.779, bw) * (1.0 - smoothstep(0.779, 0.785, bw));
      diffuseColor.rgb = mix(diffuseColor.rgb, b2, bare);
      diffuseColor.rgb *= 1.0 - edge * 0.45;
    }
    // hairline cracks: thin dark lines where a ridged noise crosses zero
    float cr = abs(kN(q * 1.7 + 51.0) - 0.5) + (1.0 - step(0.6, kF(q * 0.25 + 3.0))) * 0.4;
    diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.012, cr)) * 0.35;
  } else if (vKN.y < -0.6) {
    // a ceiling's water stain: rings of brown where a leak spread and dried
    float st = kF(vKPos.xz * 0.35 + 9.0), ring = smoothstep(0.72, 0.75, st);
    float edges = ring * (1.0 - smoothstep(0.75, 0.765, st)) + smoothstep(0.78, 0.784, st) * (1.0 - smoothstep(0.784, 0.792, st));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.88, 0.78), ring * 0.6);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.7, 0.56), edges * 0.5);
  }
#endif
}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance = diffuseColor.rgb * kGlow * vKB.y;`);
  };
  m.customProgramCacheKey = () => 'kit' + (inside ? 'i' : 'o') + (grime ? 'g' : '') + (plaster ? 'p' : '') + (finish ? 'f' : '');
  m.userData.kit = true;
  return m;
}

// The fake rooms behind the windows (kit/assemble.js fakeRoomQuad), seen while the real inside isn't drawn: the view
// is followed in through the window into a box the size of the room behind it (interior mapping), and wherever it
// meets the floor, a wall or the ceiling that is painted in code: the room's floorboards, tiles or concrete, plaster
// over its panelling or tiles, a skirting, the ceiling with its lamp (lit or not), furniture and a doorway against
// the back wall now and then, daylight falling off into the depth, darker corners, a blind half down in some
// windows, and the sky's reflection in the glass at a glancing look. One draw for all of a building's windows.
export const FAKE_ROOM = {
  dim: 0.74, // the room's light as a whole (its colours times this)
  fall: 0.42, // how dark the back of the room is (times the front's)
  sky: [0.8, 0.86, 0.9], refl: [0.05, 0.38], // the glass's reflection: colour, straight on and glancing
};
function fakeRoomMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.fDim = { value: FAKE_ROOM.dim * (1 + 0.4 * LIGHTS.k) }; // (brighter against the dusk outside) sh.uniforms.fFall = { value: FAKE_ROOM.fall };
    sh.uniforms.fSky = { value: new THREE.Color(...FAKE_ROOM.sky) }; sh.uniforms.fRefl = { value: new THREE.Vector2(...FAKE_ROOM.refl) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute vec3 ktan; attribute vec4 kroomA; attribute vec4 kroomB; attribute vec4 kroomC;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying vec3 vTan; varying vec3 vNo; varying vec3 vWP;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>
vA = kroomA; vB = kroomB; vC = kroomC; vTan = normalize(mat3(modelMatrix) * ktan); vNo = normalize(mat3(modelMatrix) * normal);
vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float fDim; uniform float fFall; uniform vec3 fSky; uniform vec2 fRefl;
varying vec4 vA; varying vec4 vB; varying vec4 vC; varying vec3 vTan; varying vec3 vNo; varying vec3 vWP;
float fh(float n) { return fract(sin(n * 91.7 + 13.1) * 43758.5453); }
vec3 floorCol(float kind, vec2 q) {
  if (kind < 0.5) { // floorboards along u
    float row = floor(q.y / 0.16), off = fh(row) * 2.0, seam = step(0.92, fract(q.y / 0.16)) + step(0.985, fract((q.x + off) / 1.2));
    return mix(vec3(0.66, 0.45, 0.29) * (0.88 + 0.2 * fh(row + floor((q.x + off) / 1.2))), vec3(0.36, 0.23, 0.15), min(1.0, seam));
  }
  if (kind < 1.5) { vec2 c = floor(q / 0.4), g = fract(q / 0.4); float grout = step(0.94, max(g.x, g.y)); // tiles
    return mix(mix(vec3(0.9, 0.91, 0.9), vec3(0.8, 0.84, 0.86), mod(c.x + c.y, 2.0)), vec3(0.55, 0.56, 0.56), grout); }
  return vec3(0.68, 0.66, 0.62) * (0.9 + 0.12 * fh(floor(q.x * 2.0) + floor(q.y * 2.0) * 7.0)); // concrete
}`).replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 V = normalize(vWP - cameraPosition), inw = -normalize(vNo), up = vec3(0.0, 1.0, 0.0);
  vec3 tn = normalize(vTan);
  vec3 d = vec3(dot(V, tn), dot(V, up), max(dot(V, inw), 0.02));
  // (the seed rounded: interpolated, it wobbles in its last bits, and the hash would turn that into speckle)
  vec2 o = vA.xy; float uMin = vA.z, uMax = vA.w, vMin = vB.x, vMax = vB.y, depth = vB.z, seed = floor(vB.w * 997.0 + 0.5) / 997.0;
  float W = vC.z, H = vC.w;
  float tu = abs(d.x) < 1e-4 ? 1e4 : ((d.x > 0.0 ? uMax : uMin) - o.x) / d.x;
  float tv = abs(d.y) < 1e-4 ? 1e4 : ((d.y > 0.0 ? vMax : vMin) - o.y) / d.y;
  float tz = depth / d.z, t = min(tu, min(tv, tz));
  vec3 p = vec3(o, 0.0) + d * t; // (across, up from the window's foot, in)
  float hf = p.y - vMin, lowerH = vC.y < 0.5 ? 0.0 : (vC.y < 1.5 ? 1.05 : 1.5);
  vec3 plaster = vec3(0.95, 0.87, 0.74), lower = vC.y < 1.5 ? vec3(0.62, 0.37, 0.2) : vec3(0.84, 0.9, 0.9);
  bool lampOn = fh(seed * 17.0) > 0.35;
  vec3 col; float ao = 1.0;
  if (t == tv && d.y < 0.0) { col = floorCol(vC.x, p.xz); ao = smoothstep(0.0, 0.7, min(min(p.x - uMin, uMax - p.x), depth - p.z)) * 0.4 + 0.6; }
  else if (t == tv) { // the ceiling, its lamp in the middle of the room
    col = plaster * 1.02; vec2 lc = vec2((uMin + uMax) * 0.5, depth * 0.5), e = abs(p.xz - lc);
    if (max(e.x, e.y) < 0.2) col = lampOn ? vec3(1.6, 1.45, 1.15) : vec3(0.85, 0.82, 0.75);
    ao = smoothstep(0.0, 0.6, min(min(p.x - uMin, uMax - p.x), depth - p.z)) * 0.35 + 0.65;
  } else {
    // a wall: plaster over the lower finish, a skirting
    col = hf < lowerH ? lower : plaster;
    if (hf < 0.12) col = vec3(0.36, 0.26, 0.2);
    if (t == tz) {
      // the back wall: a doorway, a piece of furniture, a picture
      float dc = mix(uMin + 0.8, uMax - 0.8, fh(seed * 13.0));
      if (fh(seed * 5.0) > 0.55 && abs(p.x - dc) < 0.45 && hf < 2.1) col = vec3(0.2, 0.17, 0.16) * (0.8 + 0.4 * hf / 2.1);
      else {
        float fc = mix(uMin + 0.9, uMax - 0.9, fh(seed * 7.0)), fw = 0.5 + fh(seed * 3.0) * 0.9, fhh = fh(seed * 11.0) > 0.5 ? 0.9 : 1.9;
        if (fh(seed * 2.0) > 0.3 && abs(p.x - fc) < fw && hf < fhh) {
          vec3 fcol = fh(seed * 19.0) > 0.5 ? vec3(0.45, 0.3, 0.2) : (fh(seed * 23.0) > 0.5 ? vec3(0.25, 0.48, 0.47) : vec3(0.5, 0.52, 0.55));
          col = fcol * (hf > fhh - 0.05 ? 1.25 : 0.9 + 0.1 * step(0.5, fract(hf / 0.45)));
        } else if (abs(p.x - (fc + 1.4)) < 0.3 && abs(hf - 1.6) < 0.22 && fh(seed * 29.0) > 0.4) col = vec3(0.35, 0.45, 0.6) * 1.1;
      }
    }
    ao = smoothstep(0.0, 0.5, min(min(hf, vMax - p.y), min(t == tz ? min(p.x - uMin, uMax - p.x) : depth - p.z, 9.0))) * 0.4 + 0.6;
    if (t != tz) ao *= 0.86; // (the side walls face across the light from the window)
  }
  // daylight falling off into the room; the lamp's warmth
  float light = mix(1.0, fFall, clamp(p.z / depth, 0.0, 1.0)) * ao;
  col *= light * fDim;
  // lamp on: warm, and lit towards the back too; off: cooler and dimmer
  if (lampOn) col = col * vec3(1.14, 1.0, 0.8) + vec3(0.1, 0.07, 0.03) * (0.6 + 0.4 * clamp(p.z / depth, 0.0, 1.0));
  else col *= vec3(0.86, 0.9, 1.0) * 0.82;
  // a blind half down in some windows
  float bl = fh(seed * 31.0) < 0.4 ? 0.25 + fh(seed * 37.0) * 0.5 : 0.0;
  if (o.y > H * (1.0 - bl)) { // (its slats blurred out further off, where they'd only shimmer)
    float sl = step(0.25, fract(o.y / 0.06)), aa = clamp(fwidth(o.y / 0.06) * 1.5, 0.0, 1.0);
    col = vec3(0.9, 0.84, 0.72) * (0.8 + 0.2 * mix(sl, 0.75, aa)) * fDim * (lampOn ? 1.1 : 0.9);
  }
  // the sky in the glass
  float fres = pow(1.0 - clamp(d.z, 0.0, 1.0), 3.0);
  col = mix(col, fSky, fRefl.x + (fRefl.y - fRefl.x) * fres);
  diffuseColor.rgb = col * col; // (worked out in sRGB-ish: to linear)
}`);
  };
  m.customProgramCacheKey = () => 'kit-fake-room';
  m.userData.kit = true;
  return m;
}

// The glass in the windows (kit/glass.js): thin, a little blue, more there at a glancing look, broken panes gone.
function glassMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0xcfe2ea, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float kbroken;\nvarying float vBroken;\nvarying vec3 vGN;\nvarying vec3 vGP;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvBroken = kbroken; vGN = normalize(mat3(modelMatrix) * normal); vGP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBroken;\nvarying vec3 vGN;\nvarying vec3 vGP;')
      .replace('#include <alphatest_fragment>', `if (vBroken > 0.5) discard;
{ float c = abs(dot(normalize(vGP - cameraPosition), normalize(vGN))); diffuseColor.a = mix(0.4, diffuseColor.a, smoothstep(0.0, 0.6, c));
  // a soft streak of sheen across it (so a pane reads as there, and a broken one as gone)
  float st = 1.0 - smoothstep(0.0, 0.07, abs(fract((vGP.x + vGP.z) * 0.55 + vGP.y * 0.4) - 0.5) - 0.32);
  diffuseColor.rgb += 0.35 * st; diffuseColor.a += 0.1 * st; }
#include <alphatest_fragment>`);
  };
  m.customProgramCacheKey = () => 'kit-glass';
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
  const inside = (map, o = {}, plaster = false) => kitShade(toon({ map, color: 0xffffff, ...o }), { glow: KIT_LOOK.glow.inside, inside: true, washTex: wallTex, plaster });
  cache = {
    wall: kitShade(toon({ map: wallTex, color: 0xf2e2cc }), { glow: KIT_LOOK.glow.wall, grime: KIT_LOOK.grime.k, washTex: wallTex, finish: true }),
    trim: kitShade(toon({ map: trimTex, color: 0xffffff }), { glow: KIT_LOOK.glow.trim, grime: KIT_LOOK.grime.k * 0.6, washTex: wallTex }),
    trimIn: inside(trimTex),
    plaster: inside(T.plaster, {}, true), panel: inside(T.panel), tile: inside(T.tile), wood: inside(T.wood), concrete: inside(T.concrete),
    roof: kitShade(toon({ map: T.roof, color: 0xffffff }), { glow: KIT_LOOK.glow.trim, washTex: wallTex }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff0c8 }),
    room: fakeRoomMaterial(), glass: glassMaterial(),
    decal: new THREE.MeshBasicMaterial({ map: T.decal, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, opacity: 0.9 }),
    textures: [wallTex, trimTex, ...Object.values(T)],
  };
  cache.decal.userData.kit = true; cache.lamp.userData.kit = true;
  return cache;
}
