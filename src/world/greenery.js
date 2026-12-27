// Greenery, rainwater pipes and weathering for a town building that asks for them (world/town.js BUILDINGS: `dress`):
//  - planters: tapered boxes with a lip round the top, rusty steel on the terrace and weathered concrete by the
//    doors, stained (drips from the rim, darker and damp at the foot), filled with bark mulch and a few pebbles.
//    Each has a mix of plants at their own sizes: a clipped ball shrub, lavender (grey-green stems, purple spikes),
//    an arching ornamental grass going straw-coloured at the tips, and a trailing plant spilling over the rim.
//    The boxes are solid (a plain box as tall: hopped onto); everything else is only seen;
//  - ivy hanging over the parapet in a few patches: a mat of overlapping leaves on the coping (darker underneath),
//    thin woody stems falling down the outside walls and clinging to the brick, branching now and then, thicker
//    in places and bare in others, longer in the middle of each patch, kept clear of the windows (and out round the
//    gutters). Its leaves are ivy-shaped (five pointed lobes, pale veins), dark glossy green with a few yellowing
//    or reddening ones, smaller towards the ends; they glow a little with the sun behind them and tremble;
//  - half-round cast-iron gutters (a rolled front edge, end caps, joints, brackets) under the coping on the long
//    faces, and downpipes from them: an outlet into a hopper head, an offset to the wall, collars at the joints,
//    clips bolted to the wall, a shoe at the foot over a grated drain. Painted black, chipped and rusting;
//  - water marks: dark streaks running down from under each window sill, down the wall behind each downpipe and
//    under the gutter joints, and a wet patch on the ground round each drain (decals: seen only).
// The plants sway in the wind like the forest's (the shared foliage shader, world/foliage.js), on this module's own
// clock (updateGreenery): still at their roots, at the coping, moving more towards their ends.
import * as THREE from 'three';
import { PlantBuilder, leafCard, leafMass, foliageMaterial, leafTexture, rng } from './foliage.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const IVY = { step: 0.06, maxLen: 2.6, perM: 6, gutterOut: 0.19 };
const PLANTER = { h: 0.55, d: 0.5, taper: 0.86, lip: 0.025, mulch: 0.07 };
const PIPE = { r: 0.055, off: 0.085, clip: 1.4, collar: 1.8 };
const GUTTER = { r: 0.065, out: 0.078, joint: 2.2, bracket: 0.9 };

export const greeneryTime = { value: 0 };
export function updateGreenery(dt) { greeneryTime.value += dt; }

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const hex = (h) => new THREE.Color().setHex(h);
const COL = {
  ivyDark: hex(0x17311a), ivyMid: hex(0x2f5a26), ivyLight: hex(0x5d8a37), ivyYellow: hex(0x9c983a), ivyRed: hex(0x8c3b22), stem: hex(0x4f3b28),
  boxDark: hex(0x1e3d1c), boxMid: hex(0x3c6a2a), boxLight: hex(0x6d9a3c),
  lavStem: hex(0x7a906c), lavLeaf: hex(0x8da27f), lavFlower: [hex(0x6e4fa8), hex(0x8a68c4), hex(0x9d80d2)],
  grassBase: hex(0x56783a), grassTip: hex(0xcdbd80), trail: hex(0x3a6a2a), trailLight: hex(0x6f9c40),
};

function canvasTex(w, h, paint, { srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const seq = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

// An ivy leaf: five pointed lobes from where the stalk meets it (the picture's middle, so it's solid there too),
// grey (the vertex colour tints it) with pale veins out to each lobe, the stalk down to the bottom edge.
function ivyTexture() {
  return canvasTex(128, 128, (g) => {
    g.translate(64, 64);
    // (the outline: from the notch at the stalk round five lobe tips, through rounded shallow sinuses between them)
    const lobes = [[-1.95, 0.62], [-1.0, 0.86], [0, 1.0], [1.0, 0.86], [1.95, 0.62]], R = 58, P = (a, k) => [Math.sin(a) * k * R, -Math.cos(a) * k * R];
    g.fillStyle = '#ababab';
    g.beginPath(); g.moveTo(0, 10);
    lobes.forEach(([a, L], i) => {
      const tip = P(a, L), ctl = i === 0 ? [-R * 0.55, R * 0.35] : P((a + lobes[i - 1][0]) / 2, 0.62 * Math.max(L, lobes[i - 1][1]));
      g.quadraticCurveTo(ctl[0], ctl[1], tip[0], tip[1]);
    });
    g.quadraticCurveTo(R * 0.55, R * 0.35, 0, 10); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(245,245,235,0.85)'; g.lineWidth = 2.2;
    for (const [a, L] of lobes) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * L * R * 0.85, -Math.cos(a) * L * R * 0.85); g.stroke(); }
    g.strokeStyle = '#8a8a8a'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 4); g.lineTo(0, 64); g.stroke();
  });
}

let _mats = null;
function materials(M) {
  if (_mats) return _mats;
  const clock = (m, key) => { const c = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { c(sh, r); sh.uniforms.fTime = greeneryTime; }; m.customProgramCacheKey = () => key; return m; };
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, ...o });
  // Planters: rusty steel (mottled orange-brown, dark runs) and weathered concrete (blotches, drips from the rim,
  // damp at the foot). v runs up the side (0 at the foot), u round it (1 m a repeat).
  const planterTex = (base, spots, runs, damp) => canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    const r = seq(7);
    for (let i = 0; i < 900; i++) { g.fillStyle = spots[Math.floor(r() * spots.length)]; const rr = 2 + r() * 14; g.globalAlpha = 0.08 + r() * 0.12; g.beginPath(); g.ellipse(r() * w, r() * h, rr, rr * (0.5 + r()), r() * 3, 0, 7); g.fill(); }
    g.globalAlpha = 1;
    for (let i = 0; i < 40; i++) { const x = r() * w, len = 20 + r() * 150, grd = g.createLinearGradient(0, 0, 0, len); grd.addColorStop(0, runs); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(x, 0, 1 + r() * 4, len); }
    const grd = g.createLinearGradient(0, h, 0, h * 0.7); grd.addColorStop(0, damp); grd.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = grd; g.fillRect(0, h * 0.7, w, h * 0.3);
  });
  // Bark mulch (a 2 m repeat, as the town's boxes are mapped): chips of brown and ochre.
  const mulch = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#2e2117'; g.fillRect(0, 0, w, h);
    const r = seq(3);
    for (let i = 0; i < 26000; i++) { const l = 18 + r() * 30; g.fillStyle = `hsl(${22 + r() * 14},${30 + r() * 25}%,${l}%)`; g.save(); g.translate(r() * w, r() * h); g.rotate(r() * 3.14); g.fillRect(-3 - r() * 4, -1.2, 6 + r() * 8, 2.4 + r() * 2); g.restore(); }
  });
  // Cast iron, painted black: chipped (grey undercoat showing) and rust coming through in spots and runs.
  const iron = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#1b1d1e'; g.fillRect(0, 0, w, h);
    const r = seq(5);
    for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(95,98,98,${0.3 + r() * 0.4})`; g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 4, 1 + r() * 3, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 220; i++) { g.fillStyle = `rgba(${110 + r() * 40},${50 + r() * 20},${20 + r() * 10},${0.35 + r() * 0.4})`; g.beginPath(); g.arc(r() * w, r() * h, 0.6 + r() * 2.5, 0, 7); g.fill(); }
    for (let i = 0; i < 25; i++) { const x = r() * w, y = r() * h, l = 8 + r() * 40, grd = g.createLinearGradient(0, y, 0, y + l); grd.addColorStop(0, 'rgba(120,55,22,0.5)'); grd.addColorStop(1, 'rgba(120,55,22,0)'); g.fillStyle = grd; g.fillRect(x, y, 1.5, l); }
  });
  // A drain's grating: iron bars over the dark below.
  const grate = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#3a3c3c'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10); g.fillRect(0, 0, 10, h); g.fillRect(w - 10, 0, 10, h);
    for (let x = 18; x < w - 10; x += 14) g.fillRect(x, 0, 6, h);
    const r = seq(9); g.fillStyle = 'rgba(120,60,25,0.4)'; for (let i = 0; i < 60; i++) g.fillRect(r() * w, r() * h, 2, 2);
  });
  // Decals: dark water runs (from the top down, ragged ends), and a wet patch (round, soft edged).
  const runsTex = (n, dense) => canvasTex(128, 256, (g, w, h) => {
    const r = seq(11 + n);
    for (let i = 0; i < n; i++) {
      const cx = dense ? w / 2 + (r() - 0.5) * w * 0.7 : r() * w, len = h * (0.3 + r() * 0.7), wd = 2 + r() * 9, a = 0.18 + r() * 0.3;
      const grd = g.createLinearGradient(0, 0, 0, len); grd.addColorStop(0, `rgba(28,20,14,${a})`); grd.addColorStop(0.7, `rgba(28,20,14,${a * 0.5})`); grd.addColorStop(1, 'rgba(28,20,14,0)');
      g.fillStyle = grd; g.fillRect(cx - wd / 2, 0, wd, len);
    }
    const top = g.createLinearGradient(0, 0, 0, h * 0.25); top.addColorStop(0, 'rgba(28,20,14,0.35)'); top.addColorStop(1, 'rgba(28,20,14,0)'); g.fillStyle = top; g.fillRect(0, 0, w, h * 0.25);
  });
  const wet = canvasTex(128, 128, (g, w, h) => { const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62); grd.addColorStop(0, 'rgba(15,12,10,0.55)'); grd.addColorStop(0.6, 'rgba(15,12,10,0.3)'); grd.addColorStop(1, 'rgba(15,12,10,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, h); });
  const decal = (map) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.8 });
  const ivy = clock(foliageMaterial({ wind: 0.045, wrap: 0.55, rim: 0.25, map: ivyTexture(), trans: 0.5, flutter: 0.012 }), 'greenery-ivy');
  ivy.roughness = 0.55; // (glossy)
  _mats = {
    plants: clock(foliageMaterial({ wind: 0.07, wrap: 0.6, rim: 0.35, map: leafTexture(), trans: 0.35, flutter: 0.006 }), 'greenery-plants'),
    ivy,
    corten: std({ map: planterTex('#7a3f1f', ['#5a2a12', '#9a5428', '#3e1d0d', '#b0662e'], 'rgba(50,22,10,0.55)', 'rgba(30,14,6,0.6)'), roughness: 0.75, metalness: 0.25, side: THREE.DoubleSide }),
    concrete: std({ map: planterTex('#b3aa9c', ['#8d867a', '#d2cbbf', '#6f6a60'], 'rgba(60,55,48,0.45)', 'rgba(40,36,30,0.55)'), side: THREE.DoubleSide }),
    cortenLip: std({ color: 0x6a3519, roughness: 0.7, metalness: 0.3 }),
    concreteLip: std({ map: M.concrete, color: 0x9a9286 }),
    mulch: std({ map: mulch, roughness: 1 }),
    pebble: std({ color: 0xbdb7ac, roughness: 0.7 }),
    iron: std({ map: iron, bumpMap: iron, bumpScale: 0.4, roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide }),
    grate: std({ map: grate, roughness: 0.6, metalness: 0.3 }),
    streak: decal(runsTex(24, false)), stain: decal(runsTex(16, true)), wet: decal(wet),
  };
  return _mats;
}

// The faces (n s e w): a point on the outside at u along it, height y, `out` off the wall (building space); its
// outward normal n, its along-the-face direction s, and the turn that faces a plane (+z) out of it.
function faceFrame(f, hx, hz) {
  return {
    n: { p: (u, y, o) => V(u, y, -hz - o), n: V(0, 0, -1), s: V(1, 0, 0), turn: Math.PI },
    s: { p: (u, y, o) => V(u, y, hz + o), n: V(0, 0, 1), s: V(1, 0, 0), turn: 0 },
    w: { p: (u, y, o) => V(-hx - o, y, u), n: V(-1, 0, 0), s: V(0, 0, 1), turn: -Math.PI / 2 },
    e: { p: (u, y, o) => V(hx + o, y, u), n: V(1, 0, 0), s: V(0, 0, 1), turn: Math.PI / 2 },
  }[f];
}

// A flat strip along points (a stem, a grass blade): width w0 at the start to w1 at the end, across `side`,
// colours and wind weights from start to end, facing nrm.
function strip(b, pts, w0, w1, side, nrm, c0, c1, s0, s1) {
  const n = pts.length - 1, col = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, a = pts[i], z = pts[i + 1];
    const sa = side.clone().multiplyScalar((w0 + (w1 - w0) * t0) / 2), sz = side.clone().multiplyScalar((w0 + (w1 - w0) * t1) / 2);
    const q = [a.clone().sub(sa), a.clone().add(sa), z.clone().add(sz), z.clone().sub(sz)], tt = [t0, t0, t1, t1];
    for (const k of [0, 1, 2, 0, 2, 3]) b.v(q[k], nrm, col.copy(c0).lerp(c1, tt[k]).clone(), [0.5, 0.5], s0 + (s1 - s0) * tt[k]);
  }
}

// ---- the plants (in a planter: their foot at `at`, the top of the mulch; s their size) ----
function ballShrub(b, at, s, r) {
  const R = 0.24 * s, centre = at.clone().add(V(0, R * 0.92, 0)), c = new THREE.Color(), H = 2 * R;
  const colour = (p, n) => c.copy(COL.boxDark).lerp(COL.boxMid, THREE.MathUtils.clamp(0.45 + n.y * 0.35 + (p.y - centre.y) / R * 0.2, 0, 1)).clone();
  const sway = (p) => 0.35 * Math.pow(THREE.MathUtils.clamp((p.y - at.y) / H, 0, 1), 2);
  leafMass(b, centre, R, centre, { detail: 2, squash: 0.94, seed: r() * 40, colour, sway });
  const dir = V(0, 0, 0);
  for (let i = 0; i < 130; i++) {
    dir.set(r() - 0.5, r() - 0.3, r() - 0.5).normalize();
    const foot = centre.clone().addScaledVector(dir, R * 0.96);
    leafCard(b, foot, dir.clone().lerp(UP, 0.25), 0.045 + r() * 0.025, dir.clone(), colour(foot, dir).lerp(COL.boxLight, r() * 0.35), sway(foot), r);
  }
}
function lavender(b, at, s, r) {
  const n = 30 + Math.floor(r() * 10);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, lean = 0.12 + r() * 0.3, h = (0.36 + r() * 0.16) * s, d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x);
    const base = at.clone().addScaledVector(d, r() * 0.06), pts = [];
    for (let k = 0; k <= 4; k++) { const t = k / 4; pts.push(base.clone().addScaledVector(d, lean * h * t * t).add(V(0, h * t, 0))); }
    strip(b, pts, 0.007, 0.004, side, d.clone().lerp(UP, 0.4).normalize(), COL.lavStem, COL.lavStem, 0, 0.9);
    const tip = pts[4], below = pts[3];
    for (let k = 0; k < 7; k++) { // (the flower spike: small purple florets up the top of the stem)
      const t = k / 6, p = below.clone().lerp(tip, 0.35 + 0.65 * t), o = V(r() - 0.5, 0.6, r() - 0.5).normalize();
      leafCard(b, p, o, 0.022 + r() * 0.01, o.clone(), COL.lavFlower[Math.floor(r() * 3)].clone(), 0.9, r);
    }
  }
  for (let i = 0; i < 22; i++) { // (the narrow grey leaves low down)
    const a = r() * 6.28, d = V(Math.cos(a), 0.5 + r() * 0.6, Math.sin(a)).normalize();
    leafCard(b, at.clone().add(V(Math.cos(a) * 0.04, 0.02 + r() * 0.08, Math.sin(a) * 0.04)), d, 0.08 + r() * 0.05, d.clone().lerp(UP, 0.5).normalize(), COL.lavLeaf.clone().offsetHSL(0, 0, (r() - 0.5) * 0.06), 0.25, r);
  }
}
function grass(b, at, s, r) {
  const n = 36 + Math.floor(r() * 12);
  for (let i = 0; i < n; i++) {
    const a = r() * 6.28, d = V(Math.cos(a), 0, Math.sin(a)), side = V(-d.z, 0, d.x), h = (0.5 + r() * 0.32) * s, reach = (0.12 + r() * 0.3) * s, pts = [];
    const base = at.clone().addScaledVector(d, r() * 0.05);
    for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(base.clone().addScaledVector(d, reach * t * t).add(V(0, h * (2 * t - 1.15 * t * t) / 0.85, 0))); }
    strip(b, pts, 0.014, 0.002, side, UP.clone().lerp(d, 0.3).normalize(), COL.grassBase.clone().offsetHSL(0, 0, (r() - 0.5) * 0.05), COL.grassTip, 0, 1.3);
  }
}
// A trailing plant: strands from the mulch over the rim at `rim` (the lip's outer edge), `out` the face's outward
// normal, `along` along it, `slope` how far the side comes in per metre down, down the side.
function trailing(b, rim, out, along, slope, s, r) {
  const n = 5 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const p0 = rim.clone().addScaledVector(along, (r() - 0.5) * 0.5 * s), len = (0.25 + r() * 0.35) * s;
    const pts = [p0.clone().addScaledVector(out, -0.08).add(V(0, 0.02, 0)), p0.clone().addScaledVector(out, 0.03).add(V(0, 0.03, 0))];
    for (let d = 0.06; d <= len; d += 0.05) pts.push(p0.clone().addScaledVector(out, 0.035 - d * slope).addScaledVector(along, Math.sin(d * 7 + i) * 0.02).add(V(0, -d, 0)));
    strip(b, pts, 0.006, 0.004, along, out, COL.stem, COL.stem, 0, 0.9);
    pts.forEach((p, k) => {
      if (k === 0) return;
      const t = k / (pts.length - 1);
      for (const sd of [-1, 1]) { const dir = along.clone().multiplyScalar(sd * 0.7).addScaledVector(out, 0.5).add(V(0, -0.2, 0)); leafCard(b, p.clone().addScaledVector(out, 0.008), dir, (0.05 + r() * 0.025) * (1 - 0.3 * t), out.clone().lerp(UP, 0.3).normalize(), COL.trail.clone().lerp(COL.trailLight, r() * 0.6), 0.15 + 0.85 * t, r); }
    });
  }
}

// ---- ivy over the parapet ----
// One patch on face F, centred at u, pw wide: the mat on the coping (top: the coping's top; T the wall's thickness),
// strands hanging from it no lower than floorY; gutter: out round a gutter under the coping.
function ivyPatch(b, F, u, pw, top, T, floorY, gutter, r) {
  const c = new THREE.Color();
  const leafCol = (t, under = false) => {
    const k = r();
    if (k < 0.05) c.copy(COL.ivyYellow); else if (k < 0.08) c.copy(COL.ivyRed);
    else c.copy(COL.ivyDark).lerp(COL.ivyMid, 0.25 + r() * 0.6 - t * 0.15).lerp(COL.ivyLight, r() < 0.15 ? 0.4 : 0);
    if (under) c.multiplyScalar(0.55);
    return c.clone();
  };
  // The mat on the coping: two layers of overlapping leaves, the lower darker, thinning out at the patch's ends.
  for (let a = -pw / 2; a <= pw / 2 + 1e-3; a += 0.05) for (let o = -T - 0.07; o <= 0.1; o += 0.06) for (let layer = 0; layer < 2; layer++) {
    if (r() < 0.2 || (Math.abs(a) > pw / 2 - 0.25 && r() < 0.5)) continue;
    const foot = F.p(u + a + (r() - 0.5) * 0.05, top + 0.012 + layer * 0.028 + r() * 0.012, o + (r() - 0.5) * 0.04);
    const ang = r() * 6.28, dir = F.s.clone().multiplyScalar(Math.cos(ang)).addScaledVector(F.n, Math.sin(ang)).addScaledVector(UP, 0.12 + r() * 0.2);
    leafCard(b, foot, dir, 0.08 + r() * 0.05, UP.clone().lerp(F.n, 0.15).normalize(), leafCol(0, layer === 0), 0.03, r);
  }
  // The strands: woody stems hugging the wall, leaves along them; thick and thin by turns along the patch.
  const n = Math.max(4, Math.round(pw * IVY.perM)), ph0 = r() * 9;
  const strand = (x0, y0, len, depth) => {
    const pts = [], phase = r() * 6.28;
    let x = x0;
    if (depth === 0) { pts.push(F.p(x, top + 0.02, -0.04)); pts.push(F.p(x, top + 0.008, 0.1)); }
    for (let d = depth ? 0 : 0.03; d <= len; d += IVY.step) {
      const y = y0 - d;
      x += Math.sin(phase + d * 3.3) * 0.012 + (r() - 0.5) * 0.012 + (depth ? 0.035 * Math.sign(Math.sin(phase)) : 0);
      let out = 0.026 + 0.01 * Math.sin(d * 5 + phase); // (hugging the wall)
      if (depth === 0) {
        const below = top - y, peak = gutter ? IVY.gutterOut : 0.11; // (round the coping's edge, out over the gutter, back in to the wall)
        if (below < 0.3) out = peak; else if (below < 0.6) out = THREE.MathUtils.lerp(peak, out, (below - 0.3) / 0.3);
      } else out = Math.max(out, 0.026);
      pts.push(F.p(x, y, out));
    }
    if (pts.length < 2) return;
    strip(b, pts, depth ? 0.007 : 0.011, 0.005, F.s, F.n, COL.stem, COL.stem.clone().lerp(COL.ivyMid, 0.3), 0, 1);
    const dens = 0.55 + 0.45 * Math.sin(x0 * 2.7 + ph0);
    pts.forEach((p, k) => {
      if (k === 0) return;
      const d = top - p.y, t = Math.min(1, d / IVY.maxLen);
      if (Math.sin(d * 4.2 + phase) > 0.88) return; // (a bare length)
      for (const sd of [-1, 1]) {
        if (r() > 0.4 + 0.6 * dens) continue;
        const dir = F.s.clone().multiplyScalar(sd * (0.35 + r() * 0.5)).addScaledVector(UP, -0.2 - r() * 0.5).addScaledVector(F.n, 0.45 + r() * 0.3);
        const size = (0.075 + r() * 0.06) * (1 - 0.45 * t);
        leafCard(b, p.clone().addScaledVector(F.n, 0.005 + r() * 0.025), dir, size, F.n.clone().lerp(UP, 0.2).normalize(), leafCol(t), Math.pow(t, 1.3), r);
      }
      if (depth === 0 && k > 8 && r() < 0.05) strand(p.x * Math.abs(F.s.x) + p.z * Math.abs(F.s.z), p.y, 0.15 + r() * 0.25, 1); // (now and then a short side branch)
    });
  };
  for (let i = 0; i < n; i++) {
    const du = (r() - 0.5) * pw, bell = 1 - Math.pow((2 * du) / pw, 2), dens = 0.55 + 0.45 * Math.sin((u + du) * 2.7 + ph0);
    strand(u + du, top, Math.min(top - floorY, IVY.maxLen * (0.3 + 0.7 * bell) * (0.6 + 0.4 * dens) * (0.75 + r() * 0.25)), 0);
  }
}

// ---- pipes ----
function cyl(a, b, rad, seg = 12) {
  const len = a.distanceTo(b), g = new THREE.CylinderGeometry(rad, rad, len, seg, 1, false);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  g.translate(a.x, a.y, a.z);
  return g;
}
// A half-round gutter length along x (x0..x1), its rim at y, its middle at z (open side up).
function halfTube(x0, x1, y, z, rad) { const g = new THREE.CylinderGeometry(rad, rad, x1 - x0, 16, 1, true, 0, Math.PI); g.rotateZ(-Math.PI / 2); g.translate((x0 + x1) / 2, y, z); return g; }
// A tapered box (a planter, a hopper head): w x d at the top, `taper` of that at the foot, h tall, its foot's
// middle at (x, y, z); flat-shaded, uvs: u round it (1 m a repeat), v up it.
function frustum(w, d, h, taper, x, y, z, open = true) {
  const k = Math.SQRT1_2, g = new THREE.CylinderGeometry(k, k * taper, 1, 4, 1, open);
  g.rotateY(Math.PI / 4); g.scale(w, h, d); g.translate(x, y + h / 2, z);
  const n = g.toNonIndexed(); n.computeVertexNormals();
  const p = n.attributes.position, uv = n.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + p.getZ(i), (p.getY(i) - y) / h);
  return n;
}

// Dresses building b (in its own space: hx, hz half its size, top the terrace, h the parapet's top, T the walls'
// thickness, sx the stair side (-1 west, 1 east), windows: per face, [u0, u1, y0, y1] of each window and door,
// hidden: the material that collides but isn't drawn). Adds the planters' boxes, the pipes and the drains to the
// kit; returns the plants, ivy and water marks (a group, seen only).
export function dressBuilding(kit, M, b, { hx, hz, top, h, T, sx, windows, hidden }) {
  const P = materials(M), r = rng(b.name.length * 977 + 13), bush = new PlantBuilder(), ivy = new PlantBuilder();
  const coping = h + 0.12, decals = { streak: [], stain: [], wet: [] };
  const wallDecal = (kind, f, u, y0, y1, w, out = 0.004) => {
    const F = faceFrame(f, hx, hz), g = new THREE.PlaneGeometry(w, y1 - y0);
    g.rotateY(F.turn); const p = F.p(u, (y0 + y1) / 2, out); g.translate(p.x, p.y, p.z); decals[kind].push(g);
  };
  const groundDecal = (x, z, rad) => { const g = new THREE.PlaneGeometry(rad * 2, rad * 2); g.rotateX(-Math.PI / 2); g.translate(x, 0.004, z); decals.wet.push(g); };

  // ---- planters ----
  const planter = (x0, z0, x1, z1, y, style, kinds, front) => {
    const R = PLANTER, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    kit.box(hidden, x0, y, z0, x1, y + R.h, z1); // (what you bump into and stand on)
    (kit.planters ??= []).push([x0, z0, x1, z1, y]); // (world/structures/terrace.js keeps clear of them)
    kit.geo(style === 'corten' ? P.corten : P.concrete, frustum(w, d, R.h, R.taper, cx, y, cz), true);
    const lip = style === 'corten' ? P.cortenLip : P.concreteLip, L = R.lip, yl = y + R.h - 0.04;
    kit.box(lip, x0 - L, yl, z0 - L, x1 + L, y + R.h, z0 + 0.05, true); kit.box(lip, x0 - L, yl, z1 - 0.05, x1 + L, y + R.h, z1 + L, true);
    kit.box(lip, x0 - L, yl, z0, x0 + 0.05, y + R.h, z1, true); kit.box(lip, x1 - 0.05, yl, z0, x1 + L, y + R.h, z1, true);
    const ym = y + R.h - R.mulch;
    kit.box(P.mulch, x0 + 0.04, ym - 0.04, z0 + 0.04, x1 - 0.04, ym, z1 - 0.04, true);
    for (let i = 0; i < 3 + Math.floor(r() * 3); i++) { const g = new THREE.DodecahedronGeometry(0.018 + r() * 0.02, 0); g.scale(1, 0.6, 1); g.translate(x0 + 0.1 + r() * (w - 0.2), ym + 0.005, z0 + 0.1 + r() * (d - 0.2)); kit.geo(P.pebble, g, true); }
    const along = w > d, Lg = Math.max(w, d);
    kinds.forEach((k, i) => {
      const t = (i + 0.5) / kinds.length, s = 0.75 + r() * 0.5;
      const at = V(along ? x0 + Lg * t + (r() - 0.5) * 0.1 : cx + (r() - 0.5) * 0.06, ym, along ? cz + (r() - 0.5) * 0.06 : z0 + Lg * t + (r() - 0.5) * 0.1);
      ({ ball: ballShrub, lavender, grass })[k](bush, at, s, r);
    });
    if (front) { // (a trailing plant over the rim on that side)
      const out = V(front[0], 0, front[1]), alongV = V(Math.abs(front[1]), 0, Math.abs(front[0]));
      const rim = V(cx + front[0] * (w / 2 + L), y + R.h, cz + front[1] * (d / 2 + L));
      trailing(bush, rim, out, alongV, (1 - R.taper) * 0.5 * Math.min(w, d) / R.h, 0.9 + r() * 0.3, r);
    }
  };
  const ix = hx - T - 0.05, iz = hz - T - 0.05, D = PLANTER.d, far = -sx; // (far: the side away from the stairs)
  const combos = [['ball', 'grass'], ['lavender', 'lavender'], ['grass', 'ball'], ['ball', 'lavender'], ['lavender', 'grass']];
  let ci = 0;
  for (const zc of [-hz * 0.62, -hz * 0.25, hz * 0.25, hz * 0.62]) {
    const x0 = far > 0 ? ix - D : -ix, x1 = far > 0 ? ix : -ix + D;
    planter(x0, zc - 0.8, x1, zc + 0.8, top, 'corten', combos[ci++ % combos.length], ci % 2 ? [-far, 0] : null);
  }
  for (const zs of [-1, 1]) for (const k of [0.05, 0.4, 0.72]) {
    const xc = far * hx * k, z0 = zs < 0 ? -iz : iz - D, z1 = zs < 0 ? -iz + D : iz;
    planter(xc - 0.8, z0, xc + 0.8, z1, top, 'corten', combos[ci++ % combos.length], ci % 2 ? [0, -zs] : null);
  }
  for (const [f, u] of b.doors ?? []) for (const s of [-1, 1]) { // (either side of each door, out on the pavement)
    const a = u + s * 1.55, w = 0.55, o = 0.05, kinds = [s < 0 ? 'ball' : 'lavender'];
    if (f === 'n') planter(a - w, -hz - o - D, a + w, -hz - o, 0, 'concrete', kinds, [0, -1]);
    if (f === 's') planter(a - w, hz + o, a + w, hz + o + D, 0, 'concrete', kinds, [0, 1]);
    if (f === 'e') planter(hx + o, a - w, hx + o + D, a + w, 0, 'concrete', kinds, [1, 0]);
    if (f === 'w') planter(-hx - o - D, a - w, -hx - o, a + w, 0, 'concrete', kinds, [-1, 0]);
  }

  // ---- ivy (the patches clear of the downpipes) ----
  const winTop = (f, u0, u1) => Math.max(0.5, ...(windows[f] ?? []).filter((w) => w[0] < u1 + 0.3 && w[1] > u0 - 0.3).map((w) => w[3] + 0.4));
  const side = far > 0 ? 'e' : 'w';
  const patches = [['s', -5.2, 2.6], ['s', 1.4, 2.4], ['n', 5.0, 2.0], ['n', -1.0, 1.8], [side, -2.4, 3.0], [side, 3.8, 2.0]];
  for (const [f, u, pw] of patches) {
    const len = f === 'n' || f === 's' ? hx : hz - T, uu = THREE.MathUtils.clamp(u, -len + pw / 2 + 0.6, len - pw / 2 - 0.6);
    ivyPatch(ivy, faceFrame(f, hx, hz), uu, pw, coping, T, winTop(f, uu - pw / 2, uu + pw / 2), f === 'n' || f === 's', r);
  }

  // ---- gutters and downpipes, on the long faces (n and s) ----
  for (const f of ['n', 's']) {
    const F = faceFrame(f, hx, hz), zs = f === 'n' ? -1 : 1, G = GUTTER, gy = h - 0.05, zc = zs * (hz + G.out), x0 = -hx - 0.05, x1 = hx + 0.05;
    kit.geo(P.iron, halfTube(x0, x1, gy, zc, G.r), true);
    kit.geo(P.iron, cyl(V(x0, gy, zc + zs * G.r), V(x1, gy, zc + zs * G.r), 0.012, 8), true); // (the rolled front edge)
    for (const ex of [x0, x1]) { const cap = new THREE.CircleGeometry(G.r, 12, Math.PI, Math.PI); cap.rotateY(Math.PI / 2); cap.translate(ex, gy, zc); kit.geo(P.iron, cap, true); }
    const joints = [];
    for (let x = x0 + G.joint; x < x1 - 0.5; x += G.joint) { joints.push(x); kit.geo(P.iron, halfTube(x - 0.035, x + 0.035, gy + 0.004, zc, G.r + 0.006), true); }
    for (let x = x0 + 0.35; x < x1 - 0.2; x += G.bracket) {
      kit.geo(P.iron, halfTube(x - 0.012, x + 0.012, gy + 0.003, zc, G.r + 0.005), true);
      kit.box(P.iron, x - 0.012, gy - 0.035, Math.min(zs * hz, zs * (hz + 0.02)), x + 0.012, gy, Math.max(zs * hz, zs * (hz + 0.02)), true);
    }
    const wins = windows[f] ?? [], clear = (u) => !wins.some((w) => u > w[0] - 0.3 && u < w[1] + 0.3);
    const spots = [-hx + 0.75, hx - 0.75, f === 'n' ? -hx / 2 : hx / 2].filter(clear);
    for (const u of spots) {
      // outlet, hopper head, offset back to the wall, down to a shoe over a drain
      const hopTop = gy - G.r - 0.08, hopH = 0.26, hopZ = zs * (hz + 0.11);
      kit.geo(P.iron, cyl(V(u, gy - G.r * 0.9, zc), V(u, hopTop + 0.02, zc), 0.04), true);
      kit.geo(P.iron, frustum(0.28, 0.2, hopH, 0.45, u, hopTop - hopH, hopZ, false), true);
      kit.box(P.iron, u - 0.155, hopTop - 0.035, hopZ - 0.115, u + 0.155, hopTop, hopZ + 0.115, true);
      const o = PIPE.off, wallTop = F.p(u, hopTop - hopH - 0.16, o), foot = F.p(u, 0.3, o), shoe = F.p(u, 0.1, o + 0.16);
      kit.geo(P.iron, cyl(V(u, hopTop - hopH + 0.02, hopZ), wallTop, PIPE.r), true);
      kit.geo(P.iron, cyl(wallTop, foot, PIPE.r), true);
      kit.geo(P.iron, cyl(foot, shoe, PIPE.r), true);
      for (let y = foot.y + 0.3; y < wallTop.y - 0.1; y += PIPE.collar) kit.geo(P.iron, cyl(F.p(u, y, o), F.p(u, y + 0.08, o), PIPE.r + 0.011), true);
      for (let y = foot.y + 0.55; y < wallTop.y - 0.15; y += PIPE.clip) {
        kit.geo(P.iron, cyl(F.p(u, y, o), F.p(u, y + 0.035, o), PIPE.r + 0.008), true); // (the clip round the pipe)
        const a = F.p(u - PIPE.r - 0.055, y, 0), z = F.p(u + PIPE.r + 0.055, y + 0.035, 0.012);
        kit.box(P.iron, Math.min(a.x, z.x), y, Math.min(a.z, z.z), Math.max(a.x, z.x), y + 0.035, Math.max(a.z, z.z), true); // (its plate on the wall)
        for (const sd of [-1, 1]) kit.geo(P.iron, cyl(F.p(u + sd * (PIPE.r + 0.035), y + 0.0175, 0.012), F.p(u + sd * (PIPE.r + 0.035), y + 0.0175, 0.026), 0.009, 6), true); // (its bolts)
      }
      const gc = F.p(u, 0, o + 0.24);
      kit.box(P.iron, gc.x - 0.17, -0.004, gc.z - 0.17, gc.x + 0.17, 0.006, gc.z + 0.17, true);
      const grate = new THREE.PlaneGeometry(0.3, 0.3); grate.rotateX(-Math.PI / 2); grate.translate(gc.x, 0.0075, gc.z); kit.geo(P.grate, grate, true);
      groundDecal(gc.x, gc.z, 0.5);
      wallDecal('stain', f, u, 0.06, hopTop - 0.05, 0.36);
    }
    for (const x of joints) if (!spots.some((u) => Math.abs(u - x) < 0.5)) wallDecal('streak', f, x, gy - G.r - 1.0, gy - G.r - 0.02, 0.24);
  }
  // ---- water runs from under each window sill ----
  for (const [f, list] of Object.entries(windows)) for (const w of list) if (w[2] > 0.5) wallDecal('streak', f, (w[0] + w[1]) / 2, Math.max(0.1, w[2] - 1.25), w[2] - 0.1, w[1] - w[0] + 0.1);

  const group = new THREE.Group(), name = 'greenery_' + b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  group.name = name;
  for (const [pb, mat] of [[bush, P.plants], [ivy, P.ivy]]) {
    const m = new THREE.Mesh(pb.geometry(), mat); m.name = name; m.castShadow = m.receiveShadow = true; m.userData.ghost = true; group.add(m);
  }
  for (const [k, list] of Object.entries(decals)) if (list.length) {
    const m = new THREE.Mesh(mergeGeometries(list, false), P[k]); m.name = name + '_' + k; m.receiveShadow = true; m.renderOrder = 1; m.userData.ghost = true; group.add(m);
  }
  return group;
}
