// Shipping containers built in code, like the kit buildings (world/kit/): no models. Every container of a yard (the
// town's, the forest's) is merged into a handful of meshes (the painted steel, the dark fittings, the insides),
// whatever its colour, so a yard is a few draw calls.
//  - Corrugated steel sides, ends and doors with real ridges (a trapezoid profile, CONTAINER_KIT.pitch apart), corner
//    posts, top and bottom rails, eight corner castings with their oval holes; at the door end two leaves, each with
//    two locking bars, cam keepers top and bottom, handles, hinges, a plate and the box's number.
//  - Paint per container (its colour, a little faded or not), a made-up shipping line's name and mark along each
//    side (LOGOS), and weathering in the shader: rust and bare chips along the edges and the bottom, dark streaks
//    running down from the roof, dirt low down.
//  - Some stand open, doors swung right back against the sides: a small steel room inside, plywood floor, ribbed walls,
//    a pallet of boxes and now and then a work lamp, its light baked per vertex (kit/bake.js: the opening and the
//    lamp, occlusion in the corners), and light probes inside (kit/probes.js) so whoever walks in goes dim.
//  - The town stacks a few two high, the top one set off a little and turned (town.js).
//  - A closed container's door leaves can be shot off (street/break.js): each one hides its own part of the merged
//    mesh and falls as a copy of its own; behind it, the box's dark inside with its cargo.
// Collision: each closed box one invisible box (metal); an open one its walls, roof and floor, as before.
//   buildContainerYard(scene, solids, specs, opts) -> { group, boxes (Box3 footprints), doors, probes, units }
//   spec: { x, z, y, yaw, w, l (its footprint: two units end to end over CONTAINER.l * 1.5), color, open }
import * as THREE from 'three';
import { toonRamp } from '../look.js';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
import { bakeInside, lightAt, PROBE } from '../kit/bake.js';

export const CONTAINER_KIT = {
  w: 2.44, h: 2.59, // a unit's width and height (m)
  rail: 0.16, top: 0.11, post: 0.17, // bottom rail, top rail, corner post (m)
  pitch: 0.28, depth: 0.036, // the corrugation: one ridge every pitch m, depth m deep
  glow: 0.22, // the paint's own glow (the watercolour street's: world/wcBuilding.js)
  cavity: 1.35, // how deep the dark inside behind a closed box's doors goes (m)
  pairOver: 1.5, // a footprint longer than CONTAINER.l times this: two units end to end
};
// Made-up shipping lines (name, mark, mark colour): one along each side.
export const LOGOS = [
  ['KORALINE', 'wave', '#f4f1ea'], ['HANBIT LINES', 'sun', '#f2c14e'], ['SEOLA', 'star', '#f4f1ea'],
  ['NORTHWIND', 'arrow', '#9fd3e6'], ['TIDEMARK', 'ring', '#f4f1ea'], ['한빛해운  MIRAE', 'dot', '#e86a4a'],
];
const ROWS = 8; // the logo atlas: 6 rows of names, 2 of numbers (two to a row)
const CODES = ['KRLU 204517 3', 'HBTU 883021 6', 'SOLU 559310 0', 'NWDU 120448 9'];

// ---- materials (one set, shared by every yard) ----
let MATS = null;
function logoAtlas() {
  const S = 1024, rh = S / ROWS, c = canvas(S, S), x = c.getContext('2d');
  x.clearRect(0, 0, S, S);
  LOGOS.forEach(([name, mark, mc], r) => {
    const y = r * rh, cy = y + rh / 2;
    x.fillStyle = mc; x.strokeStyle = mc; x.lineWidth = 9;
    const mx = 70;
    if (mark === 'wave') { x.beginPath(); for (let k = 0; k < 3; k++) { x.moveTo(20, cy - 22 + k * 22); x.bezierCurveTo(45, cy - 40 + k * 22, 75, cy + k * 22 - 4, 120, cy - 22 + k * 22); } x.stroke(); }
    if (mark === 'sun') { x.beginPath(); x.arc(mx, cy, 34, 0, 7); x.fill(); }
    if (mark === 'star') { x.beginPath(); for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2, rr = k % 2 ? 17 : 44; x.lineTo(mx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } x.fill(); }
    if (mark === 'arrow') { x.beginPath(); x.moveTo(25, cy + 30); x.lineTo(70, cy - 40); x.lineTo(115, cy + 30); x.lineTo(70, cy + 8); x.closePath(); x.fill(); }
    if (mark === 'ring') { x.beginPath(); x.arc(mx, cy, 32, 0, 7); x.stroke(); x.beginPath(); x.arc(mx, cy, 12, 0, 7); x.fill(); }
    if (mark === 'dot') { x.beginPath(); x.arc(mx, cy, 30, 0, 7); x.fill(); }
    x.fillStyle = '#f4f1ea'; x.font = `900 ${Math.round(rh * 0.68)}px "Arial Black", "Noto Sans KR", sans-serif`; x.textBaseline = 'middle';
    const tw = x.measureText(name).width, room = S - 170;
    x.save(); x.translate(150, cy + 4); x.scale(Math.min(1, room / tw), 1); x.fillText(name, 0, 0); x.restore();
  });
  // the numbers: two to a row
  CODES.forEach((code, i) => {
    const r = 6 + (i >> 1), x0 = (i & 1) * (S / 2), cy = r * rh + rh / 2;
    x.fillStyle = '#f4f1ea'; x.font = `bold ${Math.round(rh * 0.42)}px "DejaVu Sans Mono", monospace`; x.textBaseline = 'middle';
    x.fillText(code, x0 + 20, cy - rh * 0.18); x.font = `bold ${Math.round(rh * 0.3)}px "DejaVu Sans Mono", monospace`; x.fillText('22G1   MAX 30,480 KG', x0 + 20, cy + rh * 0.26);
  });
  return canvasTex(c);
}
const NOISE = `
float cH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float cN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cH(i), cH(i + vec2(1.0, 0.0)), f.x), mix(cH(i + vec2(0.0, 1.0)), cH(i + vec2(1.0, 1.0)), f.x), f.y); }
float cF(vec2 p) { return cN(p) * 0.55 + cN(p * 2.07 + 7.3) * 0.3 + cN(p * 4.3 + 1.7) * 0.15; }`;
function bodyMaterial(logo) {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.cLogo = { value: logo };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 klogo; attribute vec2 kwear; attribute vec2 ksu;\nvarying vec3 vLogo; varying vec2 vWear; varying vec2 vSU; varying vec3 vCW;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLogo = klogo; vWear = kwear; vSU = ksu; vCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D cLogo; varying vec3 vLogo; varying vec2 vWear; varying vec2 vSU; varying vec3 vCW;${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 paint = diffuseColor.rgb;
  if (vLogo.x > -0.5 && vLogo.y > 0.0 && vLogo.y < 1.0 && vLogo.z > 0.0 && vLogo.z < 1.0) {
    vec2 luv = vLogo.x < 5.5 ? vec2(vLogo.y, 1.0 - (vLogo.x + 1.0 - vLogo.z) / ${ROWS}.0)
      : vec2(mod(vLogo.x - 6.0, 2.0) * 0.5 + vLogo.y * 0.5, 1.0 - (6.0 + floor((vLogo.x - 6.0) / 2.0) + 1.0 - vLogo.z) / ${ROWS}.0);
    vec4 L = texture2D(cLogo, luv);
    paint = mix(paint, L.rgb, L.a * 0.95);
  }
  vec2 q = vSU + vCW.xz * 0.173;
  float streak = smoothstep(0.58, 0.86, cN(vec2(vSU.x * 7.0 + vCW.x * 0.31, vSU.y * 0.55 + vCW.z * 0.21))) * smoothstep(0.25, 0.95, vWear.y);
  float rust = smoothstep(0.62, 0.9, cF(q * 3.1) * 0.55 + vWear.x * 0.62);
  float chip = step(0.78, cN(q * 23.0)) * smoothstep(0.35, 0.95, vWear.x);
  paint = mix(paint, paint * vec3(0.66, 0.6, 0.56), streak * 0.55);
  paint = mix(paint, vec3(0.2, 0.085, 0.04) * (0.7 + 0.6 * cN(q * 11.0)), rust * 0.85);
  paint = mix(paint, vec3(0.32, 0.31, 0.29), chip * 0.75);
  paint *= 0.7 + 0.3 * smoothstep(0.0, 0.14, vWear.y);
  diffuseColor.rgb = paint;
}`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * ${CONTAINER_KIT.glow.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => 'street-container-body';
  return m;
}
function fittingMaterial() {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonRamp() });
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.15;'); };
  m.customProgramCacheKey = () => 'street-container-fit';
  return m;
}
// The insides: unlit, their colour times the baked light (kbake: occlusion, light), so they're as dark as a steel box is.
export const INSIDE = { amb: 0.2, gain: 1.15, ao: 0.8 };
function insideMaterial() {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 kbake;\nvarying vec2 vKB;').replace('#include <fog_vertex>', '#include <fog_vertex>\nvKB = kbake;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vKB;')
      .replace('#include <color_fragment>', `#include <color_fragment>
diffuseColor.rgb *= mix(1.0, vKB.x, ${INSIDE.ao.toFixed(2)}) * (${INSIDE.amb.toFixed(2)} + vKB.y * ${INSIDE.gain.toFixed(2)});`);
  };
  m.customProgramCacheKey = () => 'street-container-inside';
  return m;
}
export function containerMaterials() {
  if (MATS) return MATS;
  const logo = logoAtlas();
  MATS = { logo, body: bodyMaterial(logo), fit: fittingMaterial(), inside: insideMaterial(), lamp: new THREE.MeshBasicMaterial({ color: 0xfff0c8 }) };
  return MATS;
}

// ---- geometry ----
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// A corrugated panel: origin o, running along u (the profile) for ul m and up v for vl m, its face out along n
// (troughs sunk in from it). frac: the profile's outer flat, slope, inner flat, slope (sum 1). logo: (cell, lu0, lu1,
// lv0, lv1) to paint a name over part of it. Each vertex: ksu (along, up m), kwear (edge wear, height / h).
function corrugate(B, o, u, v, n, ul, vl, { pitch = CONTAINER_KIT.pitch, depth = CONTAINER_KIT.depth, frac = [0.29, 0.21, 0.29, 0.21], su0 = 0, sv0 = 0, logo = null, H = CONTAINER_KIT.h, wearEnds = true } = {}) {
  const k = Math.max(1, Math.round(ul / pitch)), p = ul / k, pts = [];
  for (let i = 0; i < k; i++) {
    let a = i * p;
    pts.push([a, 0]); a += frac[0] * p; pts.push([a, 0]); a += frac[1] * p; pts.push([a, depth]); a += frac[2] * p; pts.push([a, depth]);
  }
  pts.push([ul, 0]);
  const P = (s, t, d) => o.clone().addScaledVector(u, s).addScaledVector(v, t).addScaledVector(n, -d);
  // (rows up it, so the wear has somewhere to change: thick near the bottom, one under the top)
  const rows = [0, 0.12, 0.3, 0.5, vl * 0.5, vl - 0.25, vl].filter((t, i, a) => t <= vl && (i === 0 || t > a[i - 1] + 0.01));
  if (rows[rows.length - 1] < vl) rows.push(vl);
  const wearAt = (s, t) => Math.max(Math.pow(1 - Math.min(1, t / 0.5), 1.5), wearEnds ? Math.pow(1 - Math.min(1, Math.min(s, ul - s) / 0.3), 2) * 0.8 : 0, Math.max(0, (t - vl + 0.25) / 0.25) * 0.55);
  for (let i = 0; i < pts.length - 1; i++) {
    const [s0, d0] = pts[i], [s1, d1] = pts[i + 1]; if (s1 - s0 < 1e-5) continue;
    const a0 = P(s0, 0, d0), b0 = P(s1, 0, d1), d00 = P(s0, vl, d0);
    const nn = new THREE.Vector3().subVectors(b0, a0).cross(new THREE.Vector3().subVectors(d00, a0)).normalize();
    const flip = nn.dot(n) < 0; if (flip) nn.negate();
    const one = (pt, s, t) => {
      B.set('ksu', su0 + s, sv0 + t).set('kwear', wearAt(s, t), pt.y / H);
      B.set('klogo', ...(logo ? [logo[0], (s - logo[1]) / (logo[2] - logo[1]), (t - logo[3]) / (logo[4] - logo[3])] : [-1, 0, 0]));
      return B.vert(pt, nn, [0, 0]);
    };
    for (let r = 0; r < rows.length - 1; r++) {
      const t0 = rows[r], t1 = rows[r + 1];
      const i0 = one(P(s0, t0, d0), s0, t0); one(P(s1, t0, d1), s1, t0); one(P(s1, t1, d1), s1, t1); one(P(s0, t1, d0), s0, t1);
      if (!flip) B.I.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else B.I.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
    }
  }
}
// A plain box in the body's paint (posts, rails), with wear.
function paintBox(B, x0, y0, z0, x1, y1, z1, wear = 0.6, skip = '') {
  B.set('ksu', 0, 0).set('kwear', wear, (y0 + y1) / 2 / CONTAINER_KIT.h).set('klogo', -1, 0, 0);
  B.box(x0, y0, z0, x1, y1, z1, { skip });
}
const shade = (hex, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k, 1]; };

// One door leaf in its own space: hinge edge at x = 0, the leaf running towards +x (wl wide, hl tall, from y 0), its
// outer face at z = 0 facing +z. B: the painted steel, F: the fittings. back: its plain inner face too (a door swung
// right back shows that). code: its number (0..3) painted near the top, or -1.
export function doorLeaf(B, F, m, wl, hl, paint, { back = false, code = -1, mirror = false } = {}) {
  const K = CONTAINER_KIT;
  B.at(m).colour(...paint);
  const s = mirror ? -1 : 1; // (mirror: running towards -x)
  const o = V(mirror ? -wl : 0, 0, 0);
  const lg = code >= 0 ? [6 + code, wl * 0.08, wl * 0.92, hl - 0.42, hl - 0.18] : null;
  corrugate(B, o, V(1, 0, 0), V(0, 1, 0), V(0, 0, 1), wl, hl, { pitch: wl / 4, depth: 0.024, frac: [0.35, 0.15, 0.35, 0.15], logo: lg, wearEnds: false, sv0: K.rail });
  if (back) { B.colour(...paint.map((v, i) => (i < 3 ? v * 0.8 : v))); paintBox(B, mirror ? -wl : 0, 0, -0.045, mirror ? 0 : wl, hl, -0.03, 0.4, 'pz'); B.colour(...paint); }
  // the leaf's frame round its edge (proud of the ribs)
  for (const [x0, x1] of [[0, 0.05], [wl - 0.05, wl]]) paintBox(B, s > 0 ? x0 : -x1, 0, -0.01, s > 0 ? x1 : -x0, hl, 0.012, 0.7);
  paintBox(B, s > 0 ? 0 : -wl, hl - 0.05, -0.01, s > 0 ? wl : 0, hl, 0.012, 0.5); paintBox(B, s > 0 ? 0 : -wl, 0, -0.01, s > 0 ? wl : 0, 0.05, 0.012, 0.9);
  // fittings: two locking bars, cam keepers, handles, hinges, a plate
  F.at(m);
  for (const f of [0.28, 0.72]) {
    const bx = s * wl * f;
    F.colour(0.16, 0.17, 0.18).cyl(bx, 0.045, 0.021, 0.04, hl + 0.1, 8);
    for (const y of [0.02, hl + 0.02]) F.colour(0.24, 0.25, 0.26).box(bx - 0.045, y, 0.01, bx + 0.045, y + 0.1, 0.08);
    F.colour(0.14, 0.15, 0.16).box(bx - (s > 0 ? 0.02 : 0.3), 1.08, 0.05, bx + (s > 0 ? 0.3 : 0.02), 1.13, 0.09);
  }
  for (const f of [0.12, 0.42, 0.72, 0.95]) F.colour(0.2, 0.21, 0.22).cyl(s * -0.015, 0.02, 0.03, hl * f - 0.08, hl * f + 0.08, 6);
  if (code >= 0) F.colour(0.78, 0.76, 0.7).box(s * wl * 0.4, hl * 0.55, 0.012, s * wl * 0.62, hl * 0.62, 0.022);
}

// One unit (a 20-foot box) in its own space: footprint w x L, doors at +z; into B (painted), F (fittings), I (inside).
// Returns its door leaves: [{ side, m (leaf space -> unit space), wl, hl, body: [a, b], fit: [a, b] }].
function unit(B, F, I, m, { w, L, H, paint, logoRow, code, open, rnd, lamp }) {
  const K = CONTAINER_KIT, hw = w / 2, hl2 = L / 2, yb = K.rail, yt = H - K.top, post = K.post;
  B.at(m).colour(...paint);
  const darker = paint.map((v, i) => (i < 3 ? v * 0.82 : v));
  // the sides (their u running left to right as seen from outside), the back end, the roof
  const sideLen = L - 2 * post, lgw = Math.min(3.8, sideLen * 0.66), lc = sideLen / 2;
  const lg = [logoRow, lc - lgw / 2, lc + lgw / 2, (yt - yb) * 0.52, (yt - yb) * 0.52 + lgw / 8];
  corrugate(B, V(hw, yb, hl2 - post), V(0, 0, -1), V(0, 1, 0), V(1, 0, 0), sideLen, yt - yb, { logo: lg, sv0: yb });
  corrugate(B, V(-hw, yb, -hl2 + post), V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0), sideLen, yt - yb, { logo: lg, sv0: yb });
  corrugate(B, V(hw - post, yb, -hl2), V(-1, 0, 0), V(0, 1, 0), V(0, 0, -1), w - 2 * post, yt - yb, { sv0: yb });
  B.colour(...paint.map((v, i) => (i < 3 ? v * 0.92 : v)));
  corrugate(B, V(-hw + 0.06, H - 0.004, hl2 - 0.06), V(0, 0, -1), V(1, 0, 0), V(0, 1, 0), L - 0.12, w - 0.12, { pitch: 0.55, depth: 0.012, frac: [0.4, 0.1, 0.4, 0.1], wearEnds: true });
  // frame: corner posts, top and bottom rails, the door end's header and sill
  B.colour(...darker);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) paintBox(B, sx > 0 ? hw - post : -hw, 0, sz > 0 ? hl2 - post : -hl2, sx > 0 ? hw : -hw + post, H, sz > 0 ? hl2 : -hl2 + post, 0.75);
  for (const sx of [-1, 1]) { paintBox(B, sx > 0 ? hw - 0.1 : -hw, yt, -hl2 + post, sx > 0 ? hw : -hw + 0.1, H, hl2 - post, 0.5); paintBox(B, sx > 0 ? hw - 0.12 : -hw, 0, -hl2 + post, sx > 0 ? hw : -hw + 0.12, yb, hl2 - post, 0.95); }
  for (const sz of [-1, 1]) { paintBox(B, -hw + post, yt - 0.06, sz > 0 ? hl2 - 0.12 : -hl2, hw - post, H, sz > 0 ? hl2 : -hl2 + 0.12, 0.55); paintBox(B, -hw + post, 0, sz > 0 ? hl2 - 0.14 : -hl2, hw - post, yb, sz > 0 ? hl2 : -hl2 + 0.14, 0.95); }
  // corner castings (galvanised, an oval hole on each outer face)
  F.at(m);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const top of [0, 1]) {
    const x0 = sx > 0 ? hw - 0.178 : -hw - 0.002, z0 = sz > 0 ? hl2 - 0.162 : -hl2 - 0.002, y0 = top ? H - 0.118 : -0.002;
    F.colour(0.5, 0.5, 0.47).box(x0, y0, z0, x0 + 0.18, y0 + 0.12, z0 + 0.164);
    F.colour(0.05, 0.05, 0.05);
    const hx = sx > 0 ? x0 + 0.181 : x0 - 0.001, hz = sz > 0 ? z0 + 0.165 : z0 - 0.001;
    F.box(Math.min(hx, hx + sx * 0.002), y0 + 0.035, z0 + 0.05, Math.max(hx, hx + sx * 0.002), y0 + 0.085, z0 + 0.12, { skip: '' });
    F.box(x0 + 0.05, y0 + 0.035, Math.min(hz, hz + sz * 0.002), x0 + 0.13, y0 + 0.085, Math.max(hz, hz + sz * 0.002));
  }
  // the door end
  const wl = (w - 2 * post) / 2 - 0.004, dh = yt - 0.06 - yb, leaves = [];
  for (const side of [-1, 1]) {
    const hingeX = side * (hw - post), lm = new THREE.Matrix4();
    let leafM;
    if (!open) leafM = place(hingeX, yb, hl2 - 0.02, 0).multiply(new THREE.Matrix4().makeScale(-side, 1, 1));
    else leafM = place(side * (hw + 0.075), yb, hl2 - post * 0.5, side > 0 ? -Math.PI / 2 : Math.PI / 2).multiply(new THREE.Matrix4().makeScale(side > 0 ? -1 : 1, 1, 1));
    lm.copy(m).multiply(leafM);
    const b0 = B.mark(), f0 = F.mark();
    // (a mirrored matrix turns faces inside out: the leaf made mirrored instead, the matrix's flip undone)
    const unflip = new THREE.Matrix4().makeScale(-1, 1, 1);
    const mm = lm.determinant() < 0 ? lm.clone().multiply(unflip) : lm;
    doorLeaf(B, F, mm, wl, dh, paint, { back: open, code: side > 0 && !open ? code : -1, mirror: lm.determinant() < 0 });
    leaves.push({ side, m: mm, mirror: lm.determinant() < 0, wl, hl: dh, body: B.range(b0), fit: F.range(f0), paint, code: side > 0 && !open ? code : -1 });
  }
  B.at(m); F.at(m);
  // the inside: a closed box's dark cavity behind its doors (seen when a door's gone), or an open box's room
  const inner = { x0: -hw + 0.06, x1: hw - 0.06, y0: 0.12, y1: H - 0.1 };
  const ins = (x0, y0, z0, x1, y1, z1, col, skip = '') => { I.colour(...col); I.box(x0, y0, z0, x1, y1, z1, { skip }); };
  const occ = [], block = [], lamps = [];
  if (!open) {
    const z1 = hl2 - 0.05, z0 = z1 - K.cavity, wall = [0.24, 0.22, 0.2, 1];
    // (its faces pointing in: a box seen from inside is each face's back, so it's made as five quads facing in)
    const q = (a, b, c, d, col) => { I.colour(...col); I.quad(a, b, c, d); };
    const { x0, x1, y0, y1 } = inner;
    q(V(x0, y0, z0), V(x1, y0, z0), V(x1, y1, z0), V(x0, y1, z0), wall); // back
    q(V(x0, y0, z1), V(x1, y0, z1), V(x1, y0, z0), V(x0, y0, z0), [0.4, 0.3, 0.2, 1]); // floor
    q(V(x0, y1, z0), V(x1, y1, z0), V(x1, y1, z1), V(x0, y1, z1), wall); // roof
    q(V(x0, y0, z1), V(x0, y0, z0), V(x0, y1, z0), V(x0, y1, z1), wall); // left
    q(V(x1, y0, z0), V(x1, y0, z1), V(x1, y1, z1), V(x1, y1, z0), wall); // right
    // cargo: cartons stacked against the back
    for (let i = 0; i < 4; i++) { const cx = x0 + 0.1 + i * 0.55, h = 0.5 + rnd() * 0.9; ins(cx, y0, z0 + 0.02, cx + 0.5, y0 + h, z0 + 0.5 + rnd() * 0.3, [0.62, 0.48, 0.3, 1]); }
    occ.push([x0 - 0.1, y0 - 0.1, z0 - 0.1, x1 + 0.1, y0, z1], [x0 - 0.1, y1, z0 - 0.1, x1 + 0.1, y1 + 0.1, z1], [x0 - 0.1, y0, z0 - 0.1, x0, y1, z1], [x1, y0, z0 - 0.1, x1 + 0.1, y1, z1], [x0, y0, z0 - 0.1, x1, y1, z0]);
  } else {
    const { x0, x1, y0, y1 } = inner, zb = -hl2 + 0.08, zf = hl2 - 0.02;
    // ribbed walls inside (facing in), plywood floor in planks, the roof's underside, the back
    const steel = paint.map((v, i) => (i < 3 ? v * 0.6 + 0.22 : v)); // (painted inside a lighter shade)
    I.colour(...steel);
    const ribs = (o, u, n, len) => { const k = Math.round(len / CONTAINER_KIT.pitch); for (let i = 0; i < k; i++) { const s = i * len / k; const pts = [[0, 0], [0.29, 0], [0.5, 0.03], [0.79, 0.03], [1, 0]]; for (let j = 0; j < 4; j++) { const [a, da] = pts[j], [b, db] = pts[j + 1]; const A = o.clone().addScaledVector(u, s + a * len / k).addScaledVector(n, da), Bv = o.clone().addScaledVector(u, s + b * len / k).addScaledVector(n, db); const At = A.clone().setY(y1), Bt = Bv.clone().setY(y1); if (new THREE.Vector3().subVectors(Bv, A).cross(new THREE.Vector3(0, 1, 0)).dot(n) >= 0) I.quad(A, Bv, Bt, At); else I.quad(Bv, A, At, Bt); } } };
    ribs(V(x1, y0, zf), V(0, 0, -1), V(-1, 0, 0), zf - zb); // the right wall, seen from inside
    ribs(V(x0, y0, zb), V(0, 0, 1), V(1, 0, 0), zf - zb);
    ribs(V(x0, y0, zb), V(1, 0, 0), V(0, 0, 1), x1 - x0); // the back wall
    I.colour(...steel.map((v, i) => (i < 3 ? v * 0.9 : v))); I.quad(V(x0, y1, zb), V(x1, y1, zb), V(x1, y1, zf), V(x0, y1, zf)); // roof underside
    const planks = 7;
    for (let i = 0; i < planks; i++) { const a = x0 + (i / planks) * (x1 - x0), b = x0 + ((i + 1) / planks) * (x1 - x0) - 0.012, t = 0.85 + rnd() * 0.3; I.colour(0.55 * t, 0.4 * t, 0.26 * t, 1); I.quad(V(a, y0, zf), V(b, y0, zf), V(b, y0, zb), V(a, y0, zb)); }
    I.colour(0.2, 0.15, 0.1, 1); I.quad(V(x0, y0 - 0.005, zf), V(x1, y0 - 0.005, zf), V(x1, y0 - 0.005, zb), V(x0, y0 - 0.005, zb));
    // a pallet with cartons at the back, a drum in a corner
    const px = x0 + 0.15 + rnd() * 0.4, pz = zb + 0.1;
    ins(px, y0, pz, px + 1.2, y0 + 0.14, pz + 1.0, [0.62, 0.5, 0.34, 1]);
    for (let i = 0; i < 3; i++) { const cx = px + 0.05 + (i % 2) * 0.58, cz = pz + 0.05 + (i > 1 ? 0.48 : 0), h = 0.42 + rnd() * 0.25; ins(cx, y0 + 0.14, cz, cx + 0.55, y0 + 0.14 + h, cz + 0.45, [0.66, 0.5, 0.32, 1]); }
    block.push([px, y0, pz, px + 1.2, y0 + 0.8, pz + 1.0]);
    I.colour(0.25, 0.42, 0.55, 1); I.cyl(x1 - 0.4, zb + 0.45, 0.29, y0, y0 + 0.88, 10); block.push([x1 - 0.7, y0, zb + 0.15, x1 - 0.1, y0 + 0.88, zb + 0.75]);
    occ.push([x0 - 0.1, y0 - 0.2, zb - 0.1, x1 + 0.1, y0, zf], [x0 - 0.1, y1, zb - 0.1, x1 + 0.1, y1 + 0.2, zf], [x0 - 0.2, y0, zb - 0.1, x0, y1, zf], [x1, y0, zb - 0.1, x1 + 0.2, y1, zf], [x0, y0, zb - 0.2, x1, y1, zb], ...block);
    if (lamp) lamps.push(V(0, y1 - 0.3, -hl2 * 0.35));
  }
  return { leaves, occ, block, lamps, inner, open };
}

// The probes inside an open box (kit/probes.js): a grid of ambient cubes from the same bake as its walls.
function insideProbes(u, w, L) {
  const inX = w / 2 - 0.1, inZ = L / 2 - 0.05, nx = 2, nz = 4, x0 = -inX + 0.35, z0 = -inZ + 0.4, sx = (2 * inX - 0.7) / (nx - 1), sz = (2 * inZ - 0.8) / (nz - 1);
  const openings = [{ c: V(0, (u.inner.y0 + u.inner.y1) / 2, L / 2 - 0.02), n: V(0, 0, -1), u: V(1, 0, 0), v: V(0, 1, 0), w: w - 0.3, h: u.inner.y1 - u.inner.y0 - 0.1 }];
  const { p, n, one } = lightAt({ occ: u.occ, block: u.block, openings, lamps: u.lamps });
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], data = new Float32Array(nz * nx * 18);
  let k = 0;
  for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) for (const d of DIRS) {
    p.set(x0 + ix * sx, u.inner.y0 + PROBE.y, z0 + iz * sz); n.set(...d);
    const [, light, lampPart] = one(), b = Math.min(1, Math.max(PROBE.min, light / PROBE.ref)), lw = light > 1e-4 ? Math.min(1, lampPart / light) : 0;
    for (let c = 0; c < 3; c++) data[k++] = b * (PROBE.day[c] + (PROBE.lamp[c] - PROBE.day[c]) * lw);
  }
  return { step: sz, inX, inZ, x0, z0, sx, sz, nx, nz, floors: [u.inner.y0], tops: [u.inner.y1], data };
}

const colliderMat = new THREE.MeshBasicMaterial({ visible: false });
// A yard: every spec built into the shared meshes (world space), its collision, its door leaves and probes.
export function buildContainerYard(scene, solids, specs, { name = 'containers', seed = 7, footprintL = 6.1 } = {}) {
  const K = CONTAINER_KIT, M = containerMaterials(), rnd = seeded(seed);
  const B = new Builder({ klogo: 3, kwear: 2, ksu: 2 }), F = new Builder(), insides = [];
  const group = new THREE.Group(); group.name = name;
  const coll = new THREE.Group(); coll.name = name + '_collision';
  const boxes = [], doors = [], probes = [], units = [];
  for (const [si, s] of specs.entries()) {
    const n = s.l > footprintL * K.pairOver ? 2 : 1, each = s.l / n, y = s.y ?? 0;
    const W = Math.min(K.w, s.w - 0.04), L = each - 0.06, H = K.h;
    const base = place(s.x, y, s.z, s.yaw ?? 0);
    const fade = 0.85 + rnd() * 0.2, paint = shade(s.color ?? 0x8a8f92, fade);
    for (let k = 0; k < n; k++) {
      const zc = -s.l / 2 + each * (k + 0.5), turn = n === 2 && k === 0 ? Math.PI : 0; // (a pair's doors at either end)
      const um = base.clone().multiply(place(0, 0, zc, turn));
      const I = new Builder({ kbake: 2 });
      const lamp = s.open && rnd() < 0.6;
      const u = unit(B, F, I, um, { w: W, L, H, paint, logoRow: (si * 2 + k + (s.logo ?? 0)) % LOGOS.length, code: (si + k) % CODES.length, open: !!s.open, rnd, lamp });
      // its inside's light (in its own space), then put where it stands
      if (I.count) {
        const g = I.geometry();
        const op = [{ c: V(0, (u.inner.y0 + u.inner.y1) / 2, L / 2 - 0.03), n: V(0, 0, -1), u: V(1, 0, 0), v: V(0, 1, 0), w: W - 0.3, h: u.inner.y1 - u.inner.y0 - 0.1 }];
        bakeInside([g], { occ: u.occ, block: u.block, openings: op, lamps: u.lamps });
        g.applyMatrix4(um); insides.push(g);
      }
      if (u.lamps.length) { const lp = u.lamps[0].clone().applyMatrix4(um); const lg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.12), M.lamp); lg.position.copy(lp); lg.rotation.y = s.yaw ?? 0; lg.userData.ghost = true; group.add(lg); }
      if (s.open) probes.push({ P: insideProbes(u, W, L), at: new THREE.Vector3().setFromMatrixPosition(um), yaw: (s.yaw ?? 0) + turn });
      for (const lf of u.leaves) if (!s.open) doors.push({ ...lf, unit: um, spec: si, hp: 0, gone: false });
      units.push({ m: um, w: W, L, H, open: !!s.open, spec: si });
      // collision
      const cb = (x0, y0, z0, x1, y1, z1) => { const b = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), colliderMat); b.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).applyMatrix4(um); b.quaternion.setFromRotationMatrix(um); b.visible = false; b.userData.metal = true; coll.add(b); };
      const hw = W / 2, hl = L / 2;
      if (!s.open) cb(-hw, 0, -hl, hw, H, hl);
      else {
        const T = 0.06, fl = u.inner.y0;
        cb(-hw, 0, -hl, -hw + T, H, hl); cb(hw - T, 0, -hl, hw, H, hl); cb(-hw, 0, -hl, hw, H, -hl + T); cb(-hw, H - 0.1, -hl, hw, H, hl); cb(-hw + T, 0, -hl + T, hw - T, fl, hl);
        for (const bb of u.block) cb(...bb);
      }
    }
    // its footprint (for keeping things clear of it)
    const local = new THREE.Box3(V(-s.w / 2 - 0.1, 0, -s.l / 2 - 0.1), V(s.w / 2 + 0.1, H, s.l / 2 + 0.1));
    boxes.push(local.applyMatrix4(base));
  }
  const body = new THREE.Mesh(B.geometry(), M.body); body.name = name + '_body';
  const fit = new THREE.Mesh(F.geometry(), M.fit); fit.name = name + '_fittings';
  for (const o of [body, fit]) { o.castShadow = o.receiveShadow = true; o.userData.ghost = true; group.add(o); }
  const outline = [body, fit];
  if (insides.length) {
    const g = mergeAll(insides), ins = new THREE.Mesh(g, M.inside); ins.name = name + '_inside'; ins.receiveShadow = false; ins.userData.ghost = true; group.add(ins);
  }
  group.traverse((o) => { o.userData.kit = true; }); // (their own look: not toonified again, outlined round body and fittings only)
  scene.add(group); scene.add(coll);
  coll.updateMatrixWorld(true); solids.add(coll);
  return { group, coll, body, fit, outline, boxes, doors, probes, units, materials: M };
}
function mergeAll(gs) {
  // (each built by a Builder: the same attributes)
  const out = new Builder({ kbake: 2 });
  let base = 0; const P = [], N = [], U = [], C = [], KB = [], I = [];
  for (const g of gs) {
    P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); U.push(...g.attributes.uv.array); C.push(...g.attributes.color.array); KB.push(...g.attributes.kbake.array);
    for (const i of g.index.array) I.push(i + base); base += g.attributes.position.count;
  }
  Object.assign(out, { P, N, U, C, I }); out.extra.kbake.a = KB;
  return out.geometry();
}

// The falling copy of a door leaf (street/break.js): its own little mesh, built as the leaf was.
export function leafMesh(lf) {
  const M = containerMaterials(), B = new Builder({ klogo: 3, kwear: 2, ksu: 2 }), F = new Builder();
  doorLeaf(B, F, new THREE.Matrix4(), lf.wl, lf.hl, lf.paint, { code: lf.code, mirror: lf.mirror });
  const g = new THREE.Group();
  for (const [bd, mat] of [[B, M.body], [F, M.fit]]) { const m = new THREE.Mesh(bd.geometry(), mat); m.castShadow = true; m.userData.ghost = true; g.add(m); }
  return g;
}
