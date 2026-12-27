import * as THREE from 'three';
import { KICK } from './kickables.js';
import { WALL_UNITS } from './wallUnits.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// BLDG 2 in a watercolour anime street style (seen only: nothing here is solid, so the soldiers' paths, the
// collision and the multiplayer server's map stay as world/town.js builds them).
//  - Its walls: a soft painted wash in cream with faint peach, sky-blue and lilac blotches, small tiles drawn in
//    wobbly pencil, rain streaks and paper grain (in place of the brick). Its trim pale, its parapet warm grey.
//    Each paint glows a little with its own warm colour, so walls out of the sun stay cream, not sky-blue.
//  - Its ivy: cartoon leaves (three flat greens, a dark ink rim), keeping the wind sway (world/greenery.js).
//  - Dark metal window frames; a caged fire-escape ladder; silver ducts across the front and down the side; AC
//    units (rounded casing, fan grille, valves, taped copper pipes, drain hose, brackets); junction boxes, cables
//    and conduits; vent grilles and an exhaust fan; roof units, vent stacks, exhaust vents and pipe runs.
//  - The street: pallets, plastic crates, barrels, rubbish bags, Korean shop signs, a kebab A-frame stand and board,
//    red lanterns, graffiti and handwritten markings, a kerb and drain grates.
// Dressed the same on BLDG 2 and BLDG 4 (WC_BUILDINGS): the layout is drawn once in world metres for BLDG 2 at its
// plan place (centre 0.79, -2.43: south face z 4.57, east face x 8.79, roof 4.56, parapet top 5.68) and fitted to
// each building: every piece moved (not stretched) to the same place on the other's faces, only long runs (cables,
// pipes) bent to fit; wall pieces slid clear of its windows and doors; nothing in its keepOut boxes (BLDG 4's
// bridge). The front duct, the ivy and the street edge are each building's own (spec). The static parts are merged by
// material (a few dozen draw calls a building).
export const WC = {
  centre: [0.79, -2.43], // (where the layout below was drawn for)
  font: '"Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", "Noto Sans CJK KR", "WenQuanYi Zen Hei", sans-serif',
  glow: { wall: 0.42, trim: 0.36 }, // (the paint's own warm glow: keeps the shade cream)
  roof: 4.56, parapet: 5.68, south: 4.57, east: 8.79, pad: 0.06,
};

// Each building: its mesh's name, half sizes (m), where its front duct ends on the west (m from its middle), its ivy
// ('greenery': its own, from world/greenery.js, made cartoon; 'curtains': painted cartoon vines over the parapet),
// its street edge ([x0, x1] along x, the kerb's z, which side of it the drain grates lie (+-1 in z) and their x; world m) and the boxes
// nothing goes in ([x0, y0, z0, x1, y1, z1] from its middle).
export const WC_BUILDINGS = [
  { name: 'town_bldg_2', kit: true, hx: 8, hz: 7, ductWest: -6.69, ivy: 'greenery', street: null, keepOut: [] },
  { name: 'town_bldg_4', kit: true, hx: 9, hz: 6, ductWest: -3.3, ivy: 'curtains', street: null,
    keepOut: [[-9.5, 0.2, 5.6, -3.5, 9, 18]] }, // (the bridge: off its south face, 6.5 m west of its middle, and the stone arch under it)
  // House models (world/houses.js): found by their model, their walls and roof by rays; `lip` the parapet over the
  // roof, `wallTop` how high the wall pieces go (the corner block: its shop floor only), `skip` parts that don't suit.
  // (BLDG 1, the garage and the corner block: kit buildings now, world/kit/, dressed like BLDG 2 and 4; `clear`: each
  // wall piece slid clear of the windows and doors as on a house model; the corner block's roof its own height)
  { name: 'town_bldg_1', kit: true, clear: true, hx: 7.5, hz: 6, ductWest: -6.2, ivy: 'curtains', skip: ['duct'], keepOut: [] },
  { name: 'town_garage', kit: true, clear: true, hx: 7.5, hz: 5.5, ductWest: -6.2, ivy: 'curtains', skip: ['duct'], keepOut: [] },
  { name: 'town_corner_block', kit: true, clear: true, hx: 6, hz: 6, ductWest: -5.2, roof: 7.56, wallTop: 3.4, ivy: 'curtains', skip: ['duct', 'ladder', 'wallAC', 'cables', 'sideDuct'], keepOut: [] },
];

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
const draw = (w, h, fn, rep) => { const c = canvas(w, h); fn(c.getContext('2d'), w, h); return tex(c, rep); };

// One 2 m tile of watercolour (the walls' UVs repeat every 2 m): blotches of pigment soft and irregular, each with a
// faint darker tide-line where it dried; pencil tiles; rain streaks; paper grain.
function wash(base, tints, tiles) {
  const S = 1024, c = canvas(S, S), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  const blob = (px, py, r) => { const pts = []; const n = 14; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, rr = r * (0.55 + rnd() * 0.6); pts.push([px + Math.cos(a) * rr, py + Math.sin(a) * rr * (0.6 + rnd() * 0.5)]); } return pts; };
  const path = (pts, ox, oy) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a + ox, b + oy) : x.moveTo(a + ox, b + oy))); x.closePath(); };
  for (let i = 0; i < 30; i++) {
    const px = rnd() * S, py = rnd() * S, r = 90 + rnd() * 230, col = tints[i % tints.length], a = 0.06 + rnd() * 0.09, pts = blob(px, py, r);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      if (px + ox + r * 1.3 < 0 || px + ox - r * 1.3 > S || py + oy + r * 1.3 < 0 || py + oy - r * 1.3 > S) continue;
      x.filter = 'blur(34px)'; x.fillStyle = col.replace('A', a); path(pts, ox, oy); x.fill();
      x.filter = 'blur(5px)'; x.strokeStyle = col.replace('A', a * 0.9); x.lineWidth = 5; path(pts, ox, oy); x.stroke();
    }
  }
  x.filter = 'none';
  if (tiles) {
    x.strokeStyle = 'rgba(90,80,90,0.18)'; x.lineWidth = 1.6;
    for (let y = 0; y < S; y += 46) { x.beginPath(); for (let t = 0; t <= S; t += 32) x.lineTo(t, y + Math.sin(t * 0.02 + y) * 1.5 + (rnd() - 0.5)); x.stroke(); }
    for (let y = 0; y < S; y += 46) for (let t = ((y / 46) % 2) * 46; t < S; t += 92) { x.beginPath(); x.moveTo(t + rnd() * 2, y); x.lineTo(t + rnd() * 2, y + 46); x.stroke(); }
  }
  for (let i = 0; i < 14; i++) { const px = rnd() * S, len = 120 + rnd() * 400, gr = x.createLinearGradient(0, 0, 0, len); gr.addColorStop(0, 'rgba(110,100,130,0.14)'); gr.addColorStop(1, 'rgba(110,100,130,0)'); x.fillStyle = gr; x.fillRect(px, 0, 4 + rnd() * 10, len); }
  const im = x.getImageData(0, 0, S, S), d = im.data;
  for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(im, 0, 0);
  return tex(c, true);
}

// A leaf texture as a cartoon: three flat greens by brightness, a dark ink rim round every leaf.
// A house model's material in the walls' watercolour palette, in its shader (its textures are compressed, so they
// can't be repainted on a canvas): each texel's lightness put to the palette (soft ink violet, lilac grey, peach,
// cream) with a little of its own colour kept (wood stays warm); its light parts washed with the walls' cream wash,
// laid on by world position (one tile per 2 m: the blotches run on across the walls, whatever the model's atlas);
// and a soft glow of its own colour, like the painted walls.
export function watercolourModel(m, lift = 0) {
  const n = m.clone(), wash = paints().wallTex;
  n.normalMap = null; n.bumpMap = null; n.color = new THREE.Color(0xffffff);
  if ('emissive' in n) { n.emissive = new THREE.Color(0x000000); n.emissiveMap = null; }
  n.onBeforeCompile = (sh) => {
    sh.uniforms.wcWash = { value: wash }; sh.uniforms.wcGlow = { value: WC.glow.wall * 0.75 }; sh.uniforms.wcLift = { value: lift };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWcPos;\nvarying vec3 vWcN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWcPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvWcN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform sampler2D wcWash; uniform float wcGlow; uniform float wcLift; varying vec3 vWcPos; varying vec3 vWcN;
vec3 wcLin(vec3 c) { return pow(c / 255.0, vec3(2.2)); }
vec3 wcPal(float l) {
  vec3 a = wcLin(vec3(70.0, 62.0, 92.0)), b = wcLin(vec3(128.0, 112.0, 132.0)), c = wcLin(vec3(214.0, 186.0, 170.0)), d = wcLin(vec3(240.0, 224.0, 204.0)), e = wcLin(vec3(248.0, 238.0, 222.0));
  if (l < 0.28) return mix(a, b, smoothstep(0.0, 0.28, l));
  if (l < 0.5) return mix(b, c, smoothstep(0.28, 0.5, l));
  if (l < 0.7) return mix(c, d, smoothstep(0.5, 0.7, l));
  return mix(d, e, smoothstep(0.7, 1.0, l));
}`).replace('#include <map_fragment>', `#include <map_fragment>
{
  vec3 c0 = diffuseColor.rgb, s0 = sqrt(max(c0, 0.0));
  float l = dot(s0, vec3(0.3, 0.55, 0.15)), mx = max(s0.r, max(s0.g, s0.b)), mn = min(s0.r, min(s0.g, s0.b)), sat = mx > 0.0 ? (mx - mn) / mx : 0.0;
  float lq = clamp(l * (0.98 + wcLift) + wcLift * 0.35, 0.0, 1.0); // (lift: a darker model brought up to the same cream)
  vec3 q = wcPal(lq);
  vec3 col = mix(q, c0 * (1.0 + wcLift * 1.5), max(0.0, 0.32 + sat * 0.4 - wcLift * 0.6));
  col *= mix(0.72, 1.0, smoothstep(0.2, 0.55, l)); // (its darks kept dark: glass, gaps, shade)
  vec3 an = abs(vWcN); vec2 wuv = an.y > 0.6 ? vWcPos.xz * 0.5 : vec2((an.x > an.z ? vWcPos.z : vWcPos.x) * 0.5, vWcPos.y * 0.5);
  float light = clamp((lq - 0.5) / 0.5, 0.0, 1.0);
  col = mix(col, texture2D(wcWash, wuv).rgb, light * 0.45);
  diffuseColor.rgb = col;
}`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * wcGlow;');
  };
  n.customProgramCacheKey = () => 'wc-model';
  n.needsUpdate = true;
  return n;
}

function cartoonLeaves(t) {
  const im = t.image; if (!im || !im.width) return null;
  const w = Math.min(512, im.width), h = Math.round((im.height * w) / im.width), c = canvas(w, h), x = c.getContext('2d');
  x.drawImage(im, 0, 0, w, h); const d = x.getImageData(0, 0, w, h), px = d.data, A = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) A[i] = px[i * 4 + 3];
  const tones = [[46, 112, 64], [88, 170, 84], [168, 216, 110]], ink = [24, 52, 40], N = [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]];
  for (let y = 0; y < h; y++) for (let k = 0; k < w; k++) {
    const i = y * w + k, o = i * 4; if (A[i] < 100) { px[o + 3] = 0; continue; }
    const edge = N.some(([dx, dy]) => { const xx = k + dx, yy = y + dy; return xx < 0 || yy < 0 || xx >= w || yy >= h || A[yy * w + xx] < 100; });
    const l = (px[o] * 0.3 + px[o + 1] * 0.6 + px[o + 2] * 0.1) / 255, c2 = edge ? ink : tones[l < 0.28 ? 0 : l < 0.5 ? 1 : 2];
    px[o] = c2[0]; px[o + 1] = c2[1]; px[o + 2] = c2[2]; px[o + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  const n = tex(c); n.wrapS = t.wrapS; n.wrapT = t.wrapT; n.repeat.copy(t.repeat); n.offset.copy(t.offset); n.flipY = t.flipY;
  return n;
}

// The two paints (made once, shared by every building and the bridge: world/wcBridge.js).
let paintCache = null;
export function paints() {
  if (!paintCache) { seed = 7; paintCache = { wallTex: wash('#f3e6d3', ['rgba(242,180,170,A)', 'rgba(170,200,230,A)', 'rgba(250,215,160,A)', 'rgba(200,180,220,A)'], true), trimTex: wash('#e9eef2', ['rgba(150,180,210,A)', 'rgba(220,200,230,A)'], false) }; }
  return paintCache;
}

export function buildWatercolourTown({ scene, town, solids = null }) {
  return WC_BUILDINGS.map((spec) => buildWatercolour({ scene, town, spec, solids })).filter(Boolean);
}
export const buildWatercolourBldg2 = ({ scene, town }) => buildWatercolour({ scene, town, spec: WC_BUILDINGS[0] });

export function buildWatercolour({ scene, town, spec, solids = null }) {
  const house = spec.house ? town?.houses?.find((h) => h.name === spec.house) : null;
  const bldg = spec.house ? house?.group : town?.root?.getObjectByName(spec.name);
  if (!bldg) return null;
  seed = 7;
  const ray = new THREE.Raycaster();
  let wp, hx = spec.hx, hz = spec.hz, roofY = spec.roof ?? WC.roof, parapetY = roofY + WC.parapet - WC.roof, wallTop = spec.wallTop ?? roofY - 0.4, seen = [];
  if (house) {
    // A house model (world/houses.js): its seen meshes; its south and east walls found by rays (the median depth in
    // from its box at head height: past eaves, beams and sills), its roof by rays down (the commonest height).
    bldg.updateMatrixWorld(true);
    bldg.traverse((o) => { if (o.isMesh && o.visible && o.name !== 'house_solid' && !o.name.startsWith('house_inside')) seen.push(o); });
    const bb = new THREE.Box3(); seen.forEach((o) => bb.expandByObject(o));
    wp = bb.getCenter(new THREE.Vector3()); wp.y = 0;
    const depth = (ns) => { const d = [], half = ns ? (bb.max.x - bb.min.x) / 2 : (bb.max.z - bb.min.z) / 2;
      for (let u = -half + 0.6; u < half - 0.6; u += 0.5) for (const y of [0.9, 1.5, 2.1]) {
        ray.set(ns ? new THREE.Vector3(wp.x + u, y, bb.max.z + 1) : new THREE.Vector3(bb.max.x + 1, y, wp.z + u), new THREE.Vector3(ns ? 0 : -1, 0, ns ? -1 : 0)); ray.far = 6;
        const h = ray.intersectObjects(seen, false)[0]; if (h) d.push(h.distance - 1); }
      d.sort((a, b) => a - b); return d.length ? d[Math.floor(d.length / 2)] : 0; };
    hz = bb.max.z - wp.z - depth(true); hx = bb.max.x - wp.x - depth(false);
    const tops = {};
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
      ray.set(new THREE.Vector3(wp.x + (i * hx) / 3, bb.max.y + 1, wp.z + (j * hz) / 3), new THREE.Vector3(0, -1, 0)); ray.far = bb.max.y + 2;
      const h = ray.intersectObjects(seen, false)[0]; if (h && h.point.y > 2) { const k = Math.round(h.point.y * 4) / 4; tops[k] = (tops[k] || 0) + 1; } }
    roofY = +(Object.entries(tops).sort((a, b) => b[1] - a[1])[0]?.[0] ?? bb.max.y);
    parapetY = roofY + (spec.lip ?? 0.5); wallTop = spec.wallTop ?? roofY - 0.4;
  } else {
    // (its centre: the openings world/town.js lists carry their building's centre; the one nearest the mesh's middle)
    const mid = new THREE.Box3().setFromObject(bldg).getCenter(new THREE.Vector3());
    const near = (town.openings ?? []).reduce((b, o) => (!b || Math.hypot(o.x - mid.x, o.z - mid.z) < Math.hypot(b.x - mid.x, b.z - mid.z) ? o : b), null);
    wp = near ? new THREE.Vector3(near.x, 0, near.z) : mid;
  }
  const skip = new Set(spec.skip ?? []);
  const root = new THREE.Group(); root.name = 'wc_' + spec.name; root.userData.ghost = true;
  root.userData.fit = { x: wp.x, z: wp.z, hx, hz, roof: roofY, wallTop }; // (what it was fitted to)
  scene.add(root);
  // The layout (drawn for BLDG 2) to this building: along a face scaled to its length, out from a face as it is;
  // up: the ground floor as it is, the wall above it into this building's wall (to wallTop), the roof onto its roof.
  const fit1 = (l, h2, h) => (Math.abs(l) <= h2 ? (l * h) / h2 : Math.sign(l) * (h + Math.abs(l) - h2));
  const FX = (x) => wp.x + fit1(x - WC.centre[0], 8, hx), FZ = (z) => wp.z + fit1(z - WC.centre[1], 7, hz);
  const R0 = WC.roof - 0.4, FY = (y) => (y <= 2.4 ? y : y < R0 ? 2.4 + ((y - 2.4) * (wallTop - 2.4)) / (R0 - 2.4) : y - WC.roof + roofY);

  // ---- the walls, trim and roof repainted ----
  const { wallTex, trimTex } = paints();
  const WALL = new THREE.MeshToonMaterial({ map: wallTex, color: 0xf2e2cc, emissive: 0xffe6c8, emissiveMap: wallTex, emissiveIntensity: WC.glow.wall });
  const isBrick = (m) => m && (m.customProgramCacheKey?.() === 'brick' || m.userData?.keepShader);
  const done = new Map(), box = new THREE.Box3();
  const repaint = (m, o) => {
    if (!m || m.transparent || !m.visible) return m;
    if (isBrick(m) || o.name === spec.name) return WALL;
    box.setFromObject(o);
    const roof = box.min.y > WC.roof - 0.3 && box.max.y < WC.parapet + 0.4 && box.max.y - box.min.y < 0.5;
    const key = m.uuid + (roof ? 'r' : '');
    if (done.has(key)) return done.get(key);
    const n = m.clone(), l = m.color ? m.color.getHSL({}).l : 0.5;
    n.bumpMap = null; n.normalMap = null; n.map = trimTex;
    n.color = l > 0.6 ? new THREE.Color(0xf4f1ea) : roof ? new THREE.Color(0xc9b9a8) : (m.color ? m.color.clone().lerp(new THREE.Color(0xe8d8c8), 0.6) : new THREE.Color(0xe8d8c8));
    if ('emissive' in n) { n.emissive = new THREE.Color(0xffe6c8); n.emissiveMap = trimTex; n.emissiveIntensity = WC.glow.trim; }
    n.needsUpdate = true; done.set(key, n); return n;
  };
  const walls = [], c = new THREE.Vector3(), sz = new THREE.Vector3();
  if (house) for (const o of seen) {
    const one = (m) => { if (!m?.map) return m; if (!done.has(m.uuid)) done.set(m.uuid, watercolourModel(m, spec.lift ?? 0)); return done.get(m.uuid); };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material); walls.push(o);
  }
  else town.root.traverse((o) => {
    if (!o.isMesh || o.userData.outline) return;
    box.setFromObject(o); box.getCenter(c); box.getSize(sz);
    if (Math.abs(c.x - wp.x) > hx + 0.4 || Math.abs(c.z - wp.z) > hz + 0.4 || box.max.y > parapetY + 1 || sz.x > 2 * hx + 1 || sz.z > 2 * hz + 1) return; // (BLDG 2's own pieces only)
    o.material = Array.isArray(o.material) ? o.material.map((m) => repaint(m, o)) : repaint(o.material, o);
    walls.push(o);
  });

  // ---- its ivy as cartoon leaves (the same material, so the wind sway stays) ----
  const leafDone = new Set();
  if (spec.ivy === 'greenery') town.greenery?.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (leafDone.has(m) || m.customProgramCacheKey?.() !== 'greenery-ivy' || !m.map) continue;
      const t = cartoonLeaves(m.map); if (t) { m.map = t; m.color?.set(0xffffff); m.needsUpdate = true; } leafDone.add(m);
    }
  });

  // ---- the shared materials ----
  const TM = (c, e = 0.3) => new THREE.MeshToonMaterial({ color: c, emissive: c, emissiveIntensity: e });
  const TX = (t, e = 0.28) => new THREE.MeshToonMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: e });
  const INK = new THREE.MeshBasicMaterial({ color: 0x262a33, side: THREE.BackSide });
  const FRAME = TM(0x2c3038, 0.15), STEEL = TM(0x4a525c, 0.2), CAB = TM(0x22262d, 0.1), BOXM = TM(0xa8aea6, 0.3);
  const ground = new THREE.Group(); ground.position.y = WC.pad; root.add(ground); // (things standing on the town's pad)
  const direct = new THREE.Group(); root.add(direct); // (placed straight at this building, not fitted)
  const fitted = (parent) => parent === root || parent === ground;
  const put = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, ink = false, parent = root) => {
    let sy = 1;
    if (fitted(parent)) {
      if (x === 0 && y === 0 && z === 0) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, FX(p.getX(i)), FY(p.getY(i)), FZ(p.getZ(i))); geo.computeBoundingSphere(); } // (a run drawn in world m: bent to fit)
      else {
        x = FX(x); z = FZ(z);
        const hh = geo.parameters?.height; // (an upright box or post over 1.2 m: its ends mapped, so it reaches as far)
        if (hh > 1.2 && !rx && !rz && geo.type === 'BoxGeometry') { const a = FY(y - hh / 2), b = FY(y + hh / 2); sy = (b - a) / hh; y = (a + b) / 2; } else y = FY(y);
      }
    }
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.scale.y = sy; parent.add(o);
    if (ink && x === 0 && y === 0 && z === 0) { // (a run drawn in world m: its outline swelled along its normals, not scaled about the world's origin)
      const g = geo.clone(), p = g.attributes.position, n = g.attributes.normal, d = (ink === true ? 0.05 : ink - 1) * 0.4;
      if (n) for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * d, p.getY(i) + n.getY(i) * d, p.getZ(i) + n.getZ(i) * d);
      parent.add(new THREE.Mesh(g, INK));
    } else if (ink) { const s = new THREE.Mesh(geo, INK); s.position.copy(o.position); s.rotation.copy(o.rotation); s.scale.setScalar(ink === true ? 1.05 : ink); s.scale.y *= sy; parent.add(s); }
    return o;
  };

  // ---- dark metal window frames: round the openings world/town.js cut (each face's u flipped if a ray says so) ----
  const blocked = (x, y, z, dx, dz) => { ray.set(new THREE.Vector3(x + dx, y, z + dz), new THREE.Vector3(-dx, 0, -dz).normalize()); ray.far = 1.3; return ray.intersectObjects(walls, false).length > 0; };
  const ops = spec.kit ? [] : (town.openings ?? []).filter((o) => Math.abs(o.x - wp.x) < 0.01 && Math.abs(o.z - wp.z) < 0.01); // (a kit building frames its own: world/kit/)
  const flip = {};
  for (const o of ops) {
    if (flip[o.face] !== undefined) continue;
    const u = (o.u0 + o.u1) / 2, y = (o.y0 + o.y1) / 2 + o.y, ns = o.face === 'n' || o.face === 's', n = { n: -1, s: 1, w: -1, e: 1 }[o.face];
    const at = (sg) => (ns ? [wp.x + sg * u, wp.z + o.out] : [wp.x + o.out, wp.z + sg * u]);
    const [x1, z1] = at(1); flip[o.face] = blocked(x1, y, z1, ns ? 0 : n, ns ? n : 0) && !blocked(...((p) => [p[0], y, p[1]])(at(-1)), ns ? 0 : n, ns ? n : 0) ? -1 : 1;
  }
  for (const o of ops) {
    const ns = o.face === 'n' || o.face === 's', n = { n: -1, s: 1, w: -1, e: 1 }[o.face], sg = flip[o.face];
    const a = sg * o.u0, b = sg * o.u1, cu = (a + b) / 2, w = Math.abs(b - a), y0 = o.y0 + o.y, y1 = o.y1 + o.y, cy = (y0 + y1) / 2, hh = y1 - y0, door = o.y0 < 0.25, T0 = 0.07;
    const out = o.out + n * 0.03;
    const bar = (bu, by, bw, bh) => put(new THREE.BoxGeometry(ns ? bw : 0.08, bh, ns ? 0.08 : bw), FRAME, ns ? wp.x + bu : wp.x + out, by, ns ? wp.z + out : wp.z + bu, 0, 0, 0, false, direct);
    bar(cu - w / 2, cy, T0, hh + T0); bar(cu + w / 2, cy, T0, hh + T0); bar(cu, y1, w + T0, T0);
    if (!door) { bar(cu, y0, w + T0, T0); bar(cu, cy, w, 0.04); bar(cu, cy, 0.04, hh); }
  }

  // Wall pieces slid along their face (up to 2.4 m) clear of its windows and doors: x z (fitted, world), the piece's
  // half width along the face, its bottom and top; back the x z to put it at (unfitted: put fits it again).
  const own = (town.openings ?? []).filter((o) => Math.abs(o.x - wp.x) < 0.01 && Math.abs(o.z - wp.z) < 0.01); // (all of them, framed here or not)
  const rects = own.map((o) => { const sg = flip[o.face] ?? 1; const a = sg * o.u0, b = sg * o.u1; return { face: o.face, u0: Math.min(a, b) - 0.15, u1: Math.max(a, b) + 0.15, y0: o.y0 + o.y - 0.15, y1: o.y1 + o.y + 0.15 }; });
  const clear = (x, z, half, y0, y1) => {
    y0 = FY(y0); y1 = FY(y1);
    const fx = FX(x), fz = FZ(z), face = Math.abs(fz - (wp.z + hz)) < 0.8 ? 's' : Math.abs(fx - (wp.x + hx)) < 0.8 ? 'e' : null;
    if (!face) return [x, z];
    const ns = face === 's', u = ns ? fx - wp.x : fz - wp.z, lim = (ns ? hx : hz) - half - 0.2;
    const flat = (uu) => { // (a house model: plain wall under the piece, nothing sunk in or standing out over 15 cm)
      for (const du of [-half, 0, half]) for (const yy of [y0, (y0 + y1) / 2, y1]) {
        const o = ns ? new THREE.Vector3(wp.x + uu + du, yy, wp.z + hz + 1.5) : new THREE.Vector3(wp.x + hx + 1.5, yy, wp.z + uu + du);
        ray.set(o, new THREE.Vector3(ns ? 0 : -1, 0, ns ? -1 : 0)); ray.far = 3;
        const h = ray.intersectObjects(seen, false)[0]; if (!h || Math.abs(h.distance - 1.5) > 0.15) return false; }
      return true; };
    const hit = house ? (uu) => !flat(uu) : (uu) => rects.some((r) => r.face === face && uu + half > r.u0 && uu - half < r.u1 && y1 > r.y0 && y0 < r.y1);
    for (const d of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9, 1.2, -1.2, 1.5, -1.5, 1.8, -1.8, 2.1, -2.1, 2.4, -2.4]) {
      const uu = u + d; if (Math.abs(uu) > lim || hit(uu)) continue;
      const back = (v, c, h2, h) => { const l = v - c; return WC.centre[ns ? 0 : 1] + (Math.abs(l) <= h ? (l * h2) / h : Math.sign(l) * (h2 + Math.abs(l) - h)); };
      return ns ? [back(wp.x + uu, wp.x, 8, hx), z] : [x, back(wp.z + uu, wp.z, 7, hz)];
    }
    return house ? null : [x, z];
  };

  const clearM = (x, z, ...a) => (house || spec.clear ? clear(x, z, ...a) : [x, z]); // (pieces BLDG 2 and 4 keep where they were)

  // ---- a metal fire-escape ladder with a safety cage, east face, north end ----
  if (!skip.has('ladder')) { const lz = -4.4, lx = WC.east + 0.32, top = WC.parapet + 1.0;
    for (const dz of [-0.24, 0.24]) put(new THREE.BoxGeometry(0.05, top - 0.5, 0.05), STEEL, lx, (top + 0.5) / 2, lz + dz, 0, 0, 0, true);
    for (let y = 0.7; y < top; y += 0.3) put(new THREE.CylinderGeometry(0.014, 0.014, 0.48, 6), STEEL, lx, y, lz, Math.PI / 2);
    for (let y = 2.3; y < top; y += 0.55) put(new THREE.TorusGeometry(0.36, 0.016, 5, 16, Math.PI), STEEL, lx, y, lz, Math.PI / 2, 0, -Math.PI / 2);
    for (const a of [-1.2, 0, 1.2]) put(new THREE.BoxGeometry(0.03, top - 2.3, 0.03), STEEL, lx + Math.cos(a) * 0.36, (top + 2.3) / 2, lz + Math.sin(a) * 0.36);
    for (const dz of [-0.24, 0.24]) put(new THREE.BoxGeometry(0.5, 0.04, 0.04), STEEL, lx - 0.25, WC.parapet + 0.95, lz + dz);
    for (let y = 1.2; y < top; y += 1.4) for (const dz of [-0.24, 0.24]) put(new THREE.BoxGeometry(0.3, 0.05, 0.05), STEEL, lx - 0.16, y, lz + dz); }

  // ---- silver HVAC ducts: along the front, dropping to a fan box, up over the parapet; a round one down the side ----
  const ductTex = draw(256, 64, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#e6eaee'); gr.addColorStop(0.18, '#b4bcc5'); gr.addColorStop(0.5, '#8e98a3'); gr.addColorStop(0.62, '#c9d0d7'); gr.addColorStop(1, '#6c7680');
    x.fillStyle = gr; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillRect(0, 13, w, 2);
    x.fillStyle = '#5f6872'; for (let i = 0; i < w; i += 128) x.fillRect(i, 0, 3, h); x.fillStyle = 'rgba(255,255,255,0.5)'; for (let i = 3; i < w; i += 128) x.fillRect(i, 0, 2, h);
    for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(80,70,60,0.08)'; x.fillRect(rnd() * w, h * 0.6, 20 + rnd() * 40, h * 0.4); }
  }, true);
  const DUCT = new THREE.MeshToonMaterial({ map: ductTex, color: 0xdfe6ee, emissive: 0xffffff, emissiveMap: ductTex, emissiveIntensity: 0.14 });
  const ductRun = (len, x, y, z, ry = 0, rz = 0, sx = 0.5, sy = 0.4, parent = root) => {
    const geo = new THREE.BoxGeometry(len, sy, sx), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len / 1.6);
    return put(geo, DUCT, x, y, z, 0, ry, rz, true, parent);
  };
  if (!skip.has('duct')) { const dy = WC.parapet - 0.75, face = wp.z + hz, dzS = face + 0.42, xw = wp.x + spec.ductWest, xe = wp.x + hx - 1.84, L = xe - xw;
    ductRun(L, (xw + xe) / 2, dy, dzS, 0, 0, 0.5, 0.4, direct); ductRun(dy - 0.9, xe, (dy + 0.9) / 2, dzS, 0, Math.PI / 2, 0.5, 0.4, direct);
    put(new THREE.BoxGeometry(0.9, 0.8, 0.7), TM(0xb8c0c8), xe, WC.pad + 0.49, dzS - 0.05, 0, 0, 0, true, direct);
    ductRun(1.6, xw, dy + 0.65, dzS, 0, Math.PI / 2, 0.5, 0.4, direct); ductRun(0.75, xw, WC.parapet + 0.55, face + 0.12, Math.PI / 2, 0, 0.5, 0.4, direct);
    put(new THREE.BoxGeometry(0.56, 0.46, 0.06), STEEL, xw, WC.parapet + 0.55, face - 0.27, 0, 0, 0, true, direct); // (it ends in a cap over the parapet, not out over the terrace: the stairs come up there)
    for (let x = xw + 0.5; x < xe; x += 1.5) put(new THREE.BoxGeometry(0.05, 0.05, 0.45), STEEL, x, dy - 0.24, face + 0.22, 0, 0, 0, false, direct); }
  if (!skip.has('sideDuct')) { const P = WC.parapet, rd = new THREE.CatmullRomCurve3([[8.4, P + 0.4, 1.8], [9.2, P + 0.3, 1.8], [9.25, P - 0.6, 1.9], [9.25, 2.2, 2.0], [9.3, 1.6, 2.6], [9.3, 0.6, 2.7]].map((p) => new THREE.Vector3(...p)));
    const geo = new THREE.TubeGeometry(rd, 60, 0.2, 14), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i));
    put(geo, DUCT, 0, 0, 0, 0, 0, 0, true); }

  // ---- vent grilles and an exhaust fan with its hood ----
  const louvre = draw(128, 128, (x, w, h) => { x.fillStyle = '#9aa2ab'; x.fillRect(0, 0, w, h); for (let y = 10; y < h; y += 14) { x.fillStyle = '#2c3138'; x.fillRect(8, y, w - 16, 7); x.fillStyle = '#d7dce1'; x.fillRect(8, y + 7, w - 16, 3); } x.strokeStyle = '#2c3138'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6); });
  const LOUV = TX(louvre, 0.25);
  for (const [x, y, z, ry] of [[WC.east + 0.03, 0.8, -1.4, Math.PI / 2], [WC.east + 0.03, 0.8, -7.0, Math.PI / 2], [-3.2, 3.4, WC.south + 0.03, 0], [4.3, 0.75, WC.south + 0.03, 0]]) { const cl = clearM(x, z, 0.3, y - 0.21, y + 0.21); if (cl) put(new THREE.BoxGeometry(0.55, 0.42, 0.04), LOUV, cl[0], y, cl[1], 0, ry); }
  { const cl = clearM(WC.east + 0.15, -2.0, 0.4, 2.8, 3.5); if (cl) { put(new THREE.BoxGeometry(0.6, 0.6, 0.3), LOUV, cl[0], 3.1, cl[1], 0, Math.PI / 2, 0, true);
    put(new THREE.BoxGeometry(0.75, 0.1, 0.5), STEEL, cl[0] + 0.13, 3.47, cl[1], 0, 0, -0.35, true); } }

  // ---- cables, conduits, junction boxes ----
  const jbox = (x, y, z, ry, w = 0.28, h = 0.34) => !skip.has('cables') && put(new THREE.BoxGeometry(w, h, 0.1), BOXM, x, y, z, 0, ry, 0, true);
  jbox(3.9, 2.3, WC.south + 0.06, 0); jbox(4.3, 2.3, WC.south + 0.06, 0, 0.2, 0.26); jbox(-2.2, 2.6, WC.south + 0.06, 0, 0.5, 0.6);
  jbox(WC.east + 0.06, 2.4, 3.0, Math.PI / 2); jbox(WC.east + 0.06, 2.4, 3.45, Math.PI / 2, 0.36, 0.5);
  const wire = (pts, r = 0.012) => !skip.has('cables') && put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), 40, r, 5), CAB, 0, 0, 0);
  { const P = WC.parapet;
    wire([[3.9, 2.5, 4.65], [3.9, P - 0.25, 4.7]], 0.02); jbox(3.9, P - 0.3, WC.south + 0.06, 0, 0.16, 0.18); // (up the wall to a box under the coping: nothing over the parapet)
    wire([[4.3, 2.15, 4.65], [3.6, 1.95, 4.72], [2.9, 2.6, 4.75], [2.8, 2.72, 4.72]]);
    wire([[-2.2, 2.3, 4.65], [-2.2, 0.08, 4.65]], 0.025);
    for (let k = 0; k < 3; k++) wire([[-2.0, 2.9, 4.65], [-1.0 + k * 0.1, 3.3 - k * 0.1, 4.8], [0.6, 3.15 + k * 0.05, 4.7], [3.8, 2.5, 4.65]]);
    wire([[8.85, 2.6, 3.0], [8.95, 3.3, 2.4], [8.9, P - 0.3, 2.2]]);
    const cab = new THREE.CatmullRomCurve3(Array.from({ length: 21 }, (_, i) => new THREE.Vector3(8.84, 4.6 - Math.sin((i / 20) * Math.PI) * 0.5, -9.2 + (i / 20) * 13.6)));
    put(new THREE.TubeGeometry(cab, 40, 0.015, 5), CAB, 0, 0, 0); }

  // ---- AC units: rounded casing, fan grille, side valves, brackets, taped copper pipes, drain hose, a damp streak ----
  const grille = draw(512, 384, (x) => {
    const gr = x.createLinearGradient(0, 0, 0, 384); gr.addColorStop(0, '#fbfaf5'); gr.addColorStop(1, '#e3e5df'); x.fillStyle = gr; x.fillRect(0, 0, 512, 384);
    x.fillStyle = '#3c4552'; x.beginPath(); x.arc(330, 192, 150, 0, 7); x.fill();
    x.fillStyle = '#56606e'; for (let i = 0; i < 3; i++) { x.save(); x.translate(330, 192); x.rotate(i * 2.09 + 0.3); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(80, -70, 130, -10); x.quadraticCurveTo(70, 10, 0, 0); x.fill(); x.restore(); }
    x.strokeStyle = '#f1f1ec'; x.lineWidth = 7; for (let r = 40; r <= 150; r += 22) { x.beginPath(); x.arc(330, 192, r, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(180, 192); x.lineTo(480, 192); x.moveTo(330, 42); x.lineTo(330, 342); x.stroke();
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(330, 192, 16, 0, 7); x.fill();
    x.strokeStyle = '#b9bdb6'; x.lineWidth = 4; for (let y = 50; y < 340; y += 18) { x.beginPath(); x.moveTo(26, y); x.lineTo(150, y); x.stroke(); }
    x.fillStyle = 'rgba(255,255,255,0.7)'; x.fillRect(14, 14, 484, 10);
    x.fillStyle = 'rgba(120,96,80,0.22)'; for (let i = 0; i < 6; i++) x.fillRect(20 + i * 80 + rnd() * 20, 360, 3, 22);
    x.strokeStyle = '#2b2f38'; x.lineWidth = 8; x.strokeRect(4, 4, 504, 376);
  });
  const CASE = new THREE.MeshToonMaterial({ color: 0xf1f1ea, emissive: 0xfff4e4, emissiveIntensity: 0.35 }), FRONT = TX(grille, 0.3);
  const METAL = TM(0x8b929c, 0.2), COPPER = new THREE.MeshToonMaterial({ color: 0xc9824e, emissive: 0x5a2e10, emissiveIntensity: 0.3 });
  const TAPE = new THREE.MeshToonMaterial({ color: 0xefe6d2, emissive: 0xfff0d8, emissiveIntensity: 0.3 }), BAND = TM(0xd6ccb6, 0.25), HOSE = TM(0x3d4450, 0.15);
  const streakTex = draw(32, 256, (x) => { const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(110,90,80,0.35)'); g.addColorStop(1, 'rgba(110,90,80,0)'); x.fillStyle = g; x.fillRect(6, 0, 20, 256); });
  const STREAK = new THREE.MeshBasicMaterial({ map: streakTex, transparent: true, depthWrite: false });
  const acUnit = (x, y, z, ry, drop) => {
    const cl = clear(x, z, 0.5, y - drop, y + 0.35); if (!cl || skip.has('wallAC')) return; [x, z] = cl;
    const u = new THREE.Group(); u.position.set(FX(x), FY(y), FZ(z)); u.rotation.y = ry; root.add(u);
    const W = 0.78, H = 0.56, D = 0.28, r = 0.035;
    put(new THREE.BoxGeometry(W, H, D - 2 * r), CASE, 0, 0, 0, 0, 0, 0, 1.04, u);
    put(new THREE.BoxGeometry(W - 2 * r, H - 2 * r + 0.001, D), CASE, 0, 0, 0, 0, 0, 0, false, u);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) put(new THREE.CylinderGeometry(r, r, W - 2 * r, 10), CASE, 0, sy * (H / 2 - r), sx * (D / 2 - r), 0, 0, Math.PI / 2, false, u);
    put(new THREE.PlaneGeometry(W - 0.04, H - 0.04), FRONT, 0, 0, D / 2 + 0.002, 0, 0, 0, false, u);
    put(new THREE.BoxGeometry(0.02, 0.18, 0.14), METAL, W / 2 + 0.01, -0.12, 0, 0, 0, 0, false, u);
    for (const vy of [-0.07, -0.16]) put(new THREE.CylinderGeometry(0.018, 0.018, 0.05, 10), COPPER, W / 2 + 0.04, vy, 0.02, 0, 0, Math.PI / 2, 1.2, u);
    for (const bx of [-0.28, 0.28]) put(new THREE.BoxGeometry(0.04, 0.04, D + 0.1), METAL, bx, -H / 2 - 0.02, -0.03, 0, 0, 0, 1.15, u);
    const run = new THREE.CatmullRomCurve3([[W / 2 + 0.06, -0.12, 0.02], [W / 2 + 0.16, -0.14, -0.05], [W / 2 + 0.18, -0.35, -D / 2 + 0.03], [W / 2 + 0.18, -drop, -D / 2 + 0.03]].map((p) => new THREE.Vector3(...p)));
    put(new THREE.TubeGeometry(run, 40, 0.032, 8), TAPE, 0, 0, 0, 0, 0, 0, false, u);
    put(new THREE.TubeGeometry(run, 40, 0.04, 8), INK, 0, 0, 0, 0, 0, 0, false, u);
    for (let i = 0; i < 8; i++) { const p = run.getPoint(0.15 + i * 0.1); put(new THREE.TorusGeometry(0.034, 0.005, 4, 12), BAND, p.x, p.y, p.z, Math.PI / 2, 0, 0, false, u); }
    const drain = new THREE.CatmullRomCurve3([[-W / 2 + 0.06, -H / 2, 0.05], [-W / 2 + 0.02, -H / 2 - 0.2, 0.12], [-W / 2 + 0.08, -H / 2 - 0.45, 0.06]].map((p) => new THREE.Vector3(...p)));
    put(new THREE.TubeGeometry(drain, 20, 0.012, 6), HOSE, 0, 0, 0, 0, 0, 0, false, u);
    put(new THREE.PlaneGeometry(0.18, 1.1), STREAK, -0.2, -H / 2 - 0.55, -D / 2 - 0.005, 0, 0, 0, false, u);
    u.userData.keep = true; wallUnits.push({ u, W, H, D });
  };
  const wallUnits = [];
  acUnit(WC.east + 0.35, 1.3, -3.0, Math.PI / 2, 1.0); acUnit(WC.east + 0.35, 4.0, -8.2, Math.PI / 2, 3.6);
  acUnit(2.8, 3.0, WC.south + 0.15, 0, 2.6); acUnit(-6.0, 1.35, WC.south + 0.15, 0, 1.0);
  // (each solid, and a piece that breaks: world/wallUnits.js, world/townBreak.js; the pipes stay on the wall)
  if (solids && wallUnits.length) {
    root.updateMatrixWorld(true);
    const coll = new THREE.Group(); coll.name = 'wc_wall_units'; const HIDE = new THREE.MeshBasicMaterial({ visible: false }), q = new THREE.Quaternion(), e = new THREE.Euler();
    for (const { u, W, H, D } of wallUnits) {
      const hb = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, H + 0.02, D + 0.02), HIDE); hb.matrixAutoUpdate = false; hb.matrix.copy(u.matrixWorld); coll.add(hb);
      const p = new THREE.Vector3().setFromMatrixPosition(u.matrixWorld), yaw = e.setFromQuaternion(u.getWorldQuaternion(q), 'YXZ').y;
      WALL_UNITS.push({ sub: 'wall', seen: u, solid: hb, pos: p.setY(p.y - H / 2), foot: [W / 2, D / 2, yaw], h: H, r: W / 2, yaw, color: 0xf1f1ea });
    }
    scene.add(coll); coll.updateMatrixWorld(true); solids.add(coll);
  }

  // (the roof's units, vents and pipes: laid out solid with the terrace, world/structures/terrace.js)

  // ---- on the ground: pallets, plastic crates, barrels, rubbish bags ----
  // (crates, barrels, bags and the A-frame are kickable: world/kickables.js shoves or tips them when walked into; each
  // gathered into a group of its own, its origin at its foot)
  const kickItem = (fn, opts = {}) => {
    const n0 = ground.children.length; fn(); const kids = ground.children.slice(n0); if (!kids.length) return null;
    root.updateMatrixWorld(true); const box = new THREE.Box3(); for (const k of kids) box.expandByObject(k);
    const size = box.getSize(new THREE.Vector3()), foot = ground.worldToLocal(new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2));
    const grp = new THREE.Group(); grp.name = 'wc_kick'; grp.userData.keep = true; grp.position.copy(foot); ground.add(grp);
    for (const k of kids) { ground.remove(k); k.position.sub(foot); grp.add(k); }
    return KICK.add(grp, { r: Math.max(size.x, size.z) / 2, h: size.y, ...opts });
  };
  const WOOD = TM(0xc49a68, 0.3), WOOD2 = TM(0xa77b4e, 0.25);
  const pallet = (x, y, z, ry) => { const p = new THREE.Group(); p.position.set(FX(x), y, FZ(z)); p.rotation.y = ry; ground.add(p);
    for (let i = 0; i < 5; i++) put(new THREE.BoxGeometry(1.2, 0.025, 0.14), i % 2 ? WOOD : WOOD2, 0, 0.13, -0.4 + i * 0.2, 0, 0, 0, 1.04, p);
    for (const z2 of [-0.4, 0, 0.4]) put(new THREE.BoxGeometry(1.2, 0.1, 0.1), WOOD2, 0, 0.06, z2, 0, 0, 0, false, p); };
  pallet(-6.6, 0, 5.4, 0.1); pallet(-6.6, 0.15, 5.4, 0.18); pallet(-6.6, 0.3, 5.4, 0.05); pallet(-7.6, 0.6, 5.0, 1.3);
  const crateMats = {};
  const crate = (x, y, z, ry, c) => { crateMats[c] ??= TX(draw(128, 96, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.35)'; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) g.fillRect(14 + i * 27, 22 + j * 34, 18, 22); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }), 0.3);
    put(new THREE.BoxGeometry(0.55, 0.32, 0.4), crateMats[c], x, y + 0.16, z, 0, ry, 0, true, ground); };
  { const low = kickItem(() => crate(-5.4, 0, 5.2, 0.2, '#3f7fc8'), { mass: 0.6 }); kickItem(() => crate(-5.4, 0.32, 5.2, -0.1, '#d9503f'), { mass: 0.5, on: low }); }
  for (const a of [[-4.8, 0, 5.5, 0.6, '#3f7fc8'], [7.8, 0, 5.3, -0.3, '#e7b93c'], [9.6, 0, 3.6, 0.5, '#d9503f']]) kickItem(() => crate(...a), { mass: 0.6 });
  const barrelMats = {};
  const barrel = (x, z, c) => { barrelMats[c] ??= TX(draw(256, 128, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 30, w, 6); g.fillRect(0, 92, w, 6); g.fillStyle = 'rgba(140,70,30,0.35)'; for (let i = 0; i < 10; i++) g.fillRect(rnd() * w, 0, 3 + rnd() * 6, 20 + rnd() * 80); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(40, 0, 10, h); }), 0.28);
    put(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 18), barrelMats[c], x, 0.44, z, 0, rnd() * 6, 0, true, ground); };
  for (const a of [[9.6, 1.0, '#2f6fb3'], [10.25, 1.35, '#c4612f'], [9.7, 0.3, '#2f6fb3'], [7.4, 6.0, '#5c8a44']]) kickItem(() => barrel(...a), { mode: 'tip', mass: 0.8 });
  const BAG = new THREE.MeshToonMaterial({ color: 0x272b36, emissive: 0x3a4152, emissiveIntensity: 0.25 }), BAG2 = TM(0x3b4a6b, 0.2);
  for (const [x, z, s, m] of [[0.9, 5.15, 0.34, BAG], [1.4, 5.25, 0.3, BAG2], [1.15, 5.6, 0.28, BAG], [1.8, 5.05, 0.26, BAG], [0.6, 5.55, 0.24, BAG2]]) {
    kickItem(() => { const geo = new THREE.SphereGeometry(s, 12, 9); geo.scale(1, 0.8, 0.95);
      put(geo, m, x, s * 0.72, z, 0, rnd() * 6, 0, true, ground); put(new THREE.ConeGeometry(s * 0.25, s * 0.45, 7), m, x, s * 1.4, z, 0, 0, 0, false, ground); }, { mass: 0.35 });
  }

  // ---- signs: Korean shop blades and boards, a kebab board, red lanterns, a kebab A-frame stand ----
  const signTex = (bg, fg, w, h, txt) => draw(w, h, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.08})`; x.beginPath(); x.arc(rnd() * w, rnd() * h, 20 + rnd() * 60, 0, 7); x.fill(); }
    x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; const ch = [...txt];
    if (h > w) { const sz = Math.min(w * 0.7, (h / ch.length) * 0.8); x.font = `bold ${sz}px ${WC.font}`; ch.forEach((c, i) => x.fillText(c, w / 2, ((i + 0.5) * h) / ch.length)); }
    else { x.font = `bold ${h * 0.6}px ${WC.font}`; x.fillText(txt, w / 2, h / 2, w * 0.92); }
    x.strokeStyle = 'rgba(60,50,70,0.55)'; x.lineWidth = 6; x.strokeRect(4, 4, w - 8, h - 8);
  });
  const EDGE = new THREE.MeshBasicMaterial({ color: 0xd8d8d8 });
  const blade = (x, y, z, ry, bg, txt) => { const cl = clear(x, z, 0.35, y - 0.9, y + 0.9); if (!cl) return; [x, z] = cl; const sm = new THREE.MeshBasicMaterial({ map: signTex(bg, '#fffaf0', 256, 840, txt) }); put(new THREE.BoxGeometry(0.08, 1.8, 0.55), [sm, sm, EDGE, EDGE, EDGE, EDGE], x, y, z, 0, ry); };
  blade(9.15, 3.0, -6.5, 0, '#e2726a', '분식'); blade(9.15, 2.8, 0.5, 0, '#5c8fc4', '세탁소');
  blade(-4.5, 2.9, 4.95, Math.PI / 2, '#f0b54e', '약국'); blade(5.5, 2.8, 4.95, Math.PI / 2, '#7cb38a', '식당');
  { const cl = clearM(-0.6, WC.south + 0.03, 1.6, 2.4, 3.2); if (cl) { const dx = cl[0] + 0.6;
    put(new THREE.BoxGeometry(3.2, 0.06, 0.9), TM(0x6f9fd0, 0.3), -0.6 + dx, 2.45, 5.0, 0.18);
    put(new THREE.PlaneGeometry(3.0, 0.55), new THREE.MeshBasicMaterial({ map: signTex('#fff3df', '#d0584f', 900, 165, '맛집 · 식당') }), -0.6 + dx, 2.9, 4.6); } }
  { const cl = clearM(WC.east + 0.06, -1.4, 1.5, 1.7, 2.65); if (cl) { const dz = cl[1] + 1.4;
    put(new THREE.PlaneGeometry(2.0, 0.55), new THREE.MeshBasicMaterial({ map: signTex('#c8352c', '#fff4dc', 900, 250, '케밥 KEBAB') }), WC.east + 0.06, 2.35, -1.4 + dz, 0, Math.PI / 2);
    const LANTERN = new THREE.MeshBasicMaterial({ color: 0xe8483a });
    for (const z of [-2.6, -0.2]) { put(new THREE.CylinderGeometry(0.004, 0.004, 0.3, 4), CAB, 9.15, 2.2, z + dz); const g = new THREE.SphereGeometry(0.16, 12, 10); g.scale(1, 1.25, 1); put(g, LANTERN, 9.15, 1.95, z + dz); } } }
  const kebabFace = draw(400, 600, (x, w, h) => {
    x.fillStyle = '#fff4dc'; x.fillRect(0, 0, w, h); x.fillStyle = '#c8352c'; x.fillRect(0, 0, w, 150); x.fillStyle = '#fff4dc'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `bold 110px ${WC.font}`; x.fillText('케밥', w / 2, 80);
    x.fillStyle = '#c8352c'; x.font = 'bold 54px sans-serif'; x.fillText('KEBAB', w / 2, 200);
    x.strokeStyle = '#7a5a3a'; x.lineWidth = 8; x.beginPath(); x.moveTo(70, 380); x.lineTo(330, 300); x.stroke();
    for (const [c, cx, cy] of [['#8a4a2a', 110, 368], ['#e9e2c8', 150, 356], ['#8a4a2a', 190, 344], ['#4a9a4a', 230, 332], ['#8a4a2a', 270, 320]]) { x.fillStyle = c; x.beginPath(); x.ellipse(cx, cy, 24, 30, -0.3, 0, 7); x.fill(); x.strokeStyle = '#2b2020'; x.lineWidth = 4; x.stroke(); }
    x.fillStyle = '#3a3030'; x.font = `bold 48px ${WC.font}`; x.fillText('치킨 · 양고기', w / 2, 460); x.fillStyle = '#c8352c'; x.font = `bold 60px ${WC.font}`; x.fillText('6,000원', w / 2, 540);
    x.strokeStyle = '#2b2020'; x.lineWidth = 10; x.strokeRect(5, 5, w - 10, h - 10);
  });
  kickItem(() => { const KF = new THREE.MeshBasicMaterial({ map: kebabFace }), AF = TM(0xc8352c, 0.25), stand = new THREE.Group();
    stand.position.set(FX(10.2), 0, FZ(-1.6)); stand.rotation.y = Math.PI / 2 - 0.35; ground.add(stand);
    for (const sg of [-1, 1]) { const p = new THREE.Group(); p.rotation.x = sg * 0.2; stand.add(p);
      put(new THREE.BoxGeometry(0.62, 0.95, 0.03), AF, 0, 0.55, sg * 0.11, 0, 0, 0, 1.04, p);
      put(new THREE.PlaneGeometry(0.56, 0.84), KF, 0, 0.56, sg * 0.128, 0, sg > 0 ? 0 : Math.PI, 0, false, p); } }, { mode: 'tip', mass: 0.4 });

  // ---- graffiti tags and handwritten markings ----
  const decal = (w, h, fn) => new THREE.MeshBasicMaterial({ map: draw(w, h, fn), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const tag = decal(512, 256, (x, w, h) => { x.lineCap = 'round'; x.lineJoin = 'round'; x.font = 'bold 150px "Comic Sans MS", "Chalkboard SE", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 26; x.strokeStyle = '#2a2140'; x.strokeText('MOZU', w / 2, h / 2); x.fillStyle = '#ff8ab0'; x.fillText('MOZU', w / 2, h / 2); x.lineWidth = 6; x.strokeStyle = '#7fe0ff'; x.strokeText('MOZU', w / 2 - 6, h / 2 - 6);
    x.fillStyle = '#ffe27a'; x.beginPath(); x.moveTo(440, 40); x.lineTo(470, 90); x.lineTo(420, 70); x.fill(); });
  const scrawl = decal(512, 256, (x) => { x.fillStyle = '#d23a32'; x.font = `bold 70px ${WC.font}`; x.fillText('주차금지', 20, 90); x.font = 'bold 40px sans-serif'; x.fillStyle = '#2a2a33'; x.fillText('NO PARKING →', 24, 160); x.strokeStyle = '#2a2a33'; x.lineWidth = 5; for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(360 + i * 18, 200); x.lineTo(360 + i * 18, 245); x.stroke(); } x.beginPath(); x.moveTo(350, 240); x.lineTo(450, 205); x.stroke(); });
  const squiggle = decal(512, 256, (x) => { x.lineCap = 'round'; x.lineWidth = 14; x.strokeStyle = '#3fae6a'; x.beginPath(); for (let i = 0; i < 7; i++) { x.moveTo(40 + i * 62, 200); x.bezierCurveTo(60 + i * 62, 40, 90 + i * 62, 60, 80 + i * 62, 210); } x.stroke(); x.lineWidth = 5; x.strokeStyle = '#1d2030'; x.stroke(); x.fillStyle = '#1d2030'; x.font = 'italic 34px sans-serif'; x.fillText('sk8 or die  2026', 140, 240); });
  const wallDecal = (w, hh, m, x, y, z, ry = 0) => { const cl = clear(x, z, w / 2, y - hh / 2, y + hh / 2); if (!cl) return; [x, z] = cl; put(new THREE.PlaneGeometry(w, hh), m, x, y, z, 0, ry); };
  wallDecal(2.0, 1.0, tag, 3.2, 0.85, WC.south + 0.02);
  wallDecal(1.8, 0.9, scrawl, -4.0, 1.0, WC.south + 0.02);
  wallDecal(2.2, 1.1, squiggle, WC.east + 0.02, 0.85, -5.6, Math.PI / 2);
  wallDecal(1.6, 0.8, tag, WC.east + 0.02, 1.0, 1.0, Math.PI / 2);

  // ---- the street edge: a kerb and drain grates (just above the town's pad; no road). None now: the town's own street
  // has them (world/street/surface.js) ----
  if (spec.street) { const R = spec.street, len = R.x[1] - R.x[0], mx = (R.x[0] + R.x[1]) / 2, y = WC.pad;
    put(new THREE.BoxGeometry(len, 0.16, 0.3), TM(0xcfcac0, 0.3), mx, y + 0.08, R.kerb, 0, 0, 0, true, direct);
    const GRATE = new THREE.MeshToonMaterial({ map: draw(128, 64, (x, w, h) => { x.fillStyle = '#3a3d44'; x.fillRect(0, 0, w, h); x.fillStyle = '#101216'; for (let i = 10; i < w - 6; i += 12) x.fillRect(i, 8, 6, h - 16); x.strokeStyle = '#6b707a'; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6); }) });
    const gz = R.kerb + R.side * 0.38;
    for (const x of R.grates) put(new THREE.PlaneGeometry(0.9, 0.42), GRATE, x, y + 0.014, gz, -Math.PI / 2, 0, 0, false, direct); }

  // ---- cartoon ivy curtains over the parapet (a building without world/greenery.js ivy) ----
  if (spec.ivy === 'curtains') {
    const vine = draw(256, 512, (x) => {
      const leaf = (px, py, s, col) => { x.save(); x.translate(px, py); x.rotate((rnd() - 0.5) * 1.6); x.beginPath(); x.moveTo(0, -s); x.quadraticCurveTo(s, -s * 0.2, 0, s); x.quadraticCurveTo(-s, -s * 0.2, 0, -s); x.closePath(); x.fillStyle = col; x.fill(); x.lineWidth = 3; x.strokeStyle = '#18342a'; x.stroke(); x.restore(); };
      const tones = ['#2e7040', '#58aa54', '#a8d86e'];
      for (let k = 0; k < 7; k++) { let px = 20 + k * 34 + rnd() * 10, py = 0; const len = 160 + rnd() * 320, pts = [];
        x.strokeStyle = '#2e5a3a'; x.lineWidth = 3; x.beginPath(); x.moveTo(px, 0);
        while (py < len) { py += 12; px += Math.sin(py * 0.05 + k) * 2; x.lineTo(px, py); pts.push([px, py]); } x.stroke();
        pts.forEach(([a, b], i) => { if (!(i % 2)) leaf(a + (rnd() - 0.5) * 14, b, 9 + rnd() * 6, tones[Math.floor(rnd() * 3)]); }); }
      for (let i = 0; i < 40; i++) leaf(rnd() * 256, rnd() * 50, 12 + rnd() * 6, tones[i % 3]);
    });
    const IVY = new THREE.MeshToonMaterial({ map: vine, alphaTest: 0.5, side: THREE.DoubleSide, emissive: 0x1e3a22, emissiveIntensity: 0.5 });
    const top = (house ? roofY + Math.min(0.4, parapetY - roofY) : WC.parapet) - 0.06;
    for (const [u, w] of [[-1.5, 1.6], [3.5, 2.0], [7.2, 1.3]]) put(new THREE.PlaneGeometry(w, w * 2), IVY, wp.x + u, top - w, wp.z + hz + 0.07, 0, 0, 0, false, direct);
    for (const [u, w] of [[-4.0, 1.5], [0.5, 1.8], [4.2, 1.4]]) put(new THREE.PlaneGeometry(w, w * 2), IVY, wp.x + hx + 0.07, top - w, wp.z + u, 0, Math.PI / 2, 0, false, direct);
  }

  // ---- nothing in its keepOut boxes, nor in the stairwell up to the roof or on the landing at its top ----
  const stairBoxes = (town.stairs ?? []).filter((s) => Math.abs(s.x - wp.x) < hx && Math.abs((s.z0 + s.z1) / 2 - wp.z) < hz && s.y1 > roofY - 0.6).map((s) => {
    const zl = Math.min(s.z0, s.z1) - 0.9, zh = Math.max(s.z0, s.z1) + 0.9, T = 0.3;
    return new THREE.Box3(new THREE.Vector3(Math.max(s.x - 1.3, wp.x - hx + T), s.y0 + 0.5, Math.max(zl, wp.z - hz + T)), new THREE.Vector3(Math.min(s.x + 1.3, wp.x + hx - T), s.y1 + 3, Math.min(zh, wp.z + hz - T)));
  });
  if (spec.keepOut.length || stairBoxes.length) {
    root.updateMatrixWorld(true);
    const ko = [...spec.keepOut.map(([x0, y0, z0, x1, y1, z1]) => new THREE.Box3(new THREE.Vector3(wp.x + x0, y0, wp.z + z0), new THREE.Vector3(wp.x + x1, y1, wp.z + z1))), ...stairBoxes];
    const gone = []; root.traverse((o) => { if (o.isMesh && ko.some((k) => k.intersectsBox(box.setFromObject(o)))) gone.push(o); });
    gone.forEach((o) => o.removeFromParent());
  }

  mergeByMaterial(root);
  root.traverse((o) => { o.userData.ghost = true; o.userData.noAO = true; });
  return root;
}

// Every plain mesh under root baked into one mesh per material (multi-material meshes left as they are).
export function mergeByMaterial(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map(), old = [];
  const kept = (o) => { for (let q = o; q && q !== root; q = q.parent) if (q.userData.keep) return true; return false; }; // (pieces that move or break: their own)
  root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material) || kept(o)) return;
    const g = o.geometry.index ? o.geometry.clone() : o.geometry.clone();
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.index) { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); }
    (groups.get(o.material) ?? groups.set(o.material, []).get(o.material)).push(g); old.push(o);
  });
  for (const o of old) { o.removeFromParent(); o.geometry.dispose(); }
  for (const [m, gs] of groups) { const g = mergeGeometries(gs, false); gs.forEach((x) => x.dispose()); if (!g) continue; const mesh = new THREE.Mesh(g, m); mesh.name = 'bldg2_wc_' + (m.name || m.type); root.add(mesh); }
  // (the empty groups left behind)
  const empty = []; root.traverse((o) => { if (o !== root && !o.isMesh && o.children.length === 0 && !kept(o)) empty.push(o); });
  empty.forEach((o) => o.removeFromParent());
}
