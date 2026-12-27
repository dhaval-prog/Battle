// Light at street level (world/street/layout.js, props.js for where):
//  - Warm light spilling out of the ground-floor shop fronts and doorways onto the pavement in front (soft pools,
//    added over the ground), and a pool of each lit sign's own colour under it.
//  - Light probes outdoors (kit/probes.js reads them after the buildings' and the open containers'): a grid over
//    the pad at the ground and at the rooftops, each an ambient cube (the six directions), from how much open sky
//    each direction sees past the buildings, containers, awnings and props (rays through the scene's collision, and
//    the kit buildings' awnings, which don't collide). So a soldier stepping under an awning, into an alley or
//    between two containers goes darker, as the ground there does.
//   buildStreetLight(scene, solids, layout, town, props, { lite }) -> { group, probes: [field] }
import * as THREE from 'three';
import { Builder, seeded, canvas, canvasTex } from './build.js';
import { STREET } from './layout.js';
import { SHOPS } from './props.js';
import { PROBE } from '../kit/bake.js';
import { KIT_LAYOUTS } from '../kit/layouts.js';

export const STREET_LIGHT = {
  spill: { depth: 1.9, colour: [1.0, 0.66, 0.36], a: 0.32 },
  sign: { r: 1.3, a: 0.22 },
  probe: { step: 2, levels: [0, 4.7], rays: 10, far: 14, min: 0.42, k: 0.75, ground: [0.52, 0.4] },
};

let POOL = null;
function poolTex() {
  if (POOL) return POOL;
  const S = 256, c = canvas(S, S), x = c.getContext('2d');
  // brightest along the cell's bottom (the wall), fading out, soft at the sides
  const g = x.createLinearGradient(0, S, 0, 0); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'destination-in';
  const h = x.createLinearGradient(0, 0, S, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.22, 'rgba(0,0,0,1)'); h.addColorStop(0.78, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = h; x.fillRect(0, 0, S, S);
  POOL = canvasTex(c);
  return POOL;
}

// The kit buildings' awnings as boxes (world): the shade they cast for the probes (kit/assemble.js draws them)
function awnings(town, layout) {
  const out = [];
  for (const b of layout.bld) {
    const L = KIT_LAYOUTS[b.name], aw = L?.outside?.awning; if (!aw) continue;
    const [f, u] = aw, along = f === 'n' || f === 's';
    const op = (town.openings ?? []).find((o) => o.face === f && o.y0 < 0.3 && Math.abs((o.u0 + o.u1) / 2 - u) < 0.6 && Math.abs(o.x - b.x) < 0.01 && Math.abs(o.z - b.z) < 0.01);
    if (!op) continue;
    const w = op.u1 - op.u0 + 0.8, y = 0.06 + op.y1 + 0.32, deep = 1.1, mid = (along ? b.x : b.z) + (op.u0 + op.u1) / 2;
    const wall = f === 'n' ? b.z0 : f === 's' ? b.z1 : f === 'w' ? b.x0 : b.x1, s = f === 'n' || f === 'w' ? -1 : 1;
    const [o0, o1] = [wall, wall + s * deep].sort((p, q) => p - q);
    out.push(along ? [mid - w / 2, y - 0.05, o0, mid + w / 2, y + 0.05, o1] : [o0, y - 0.05, mid - w / 2, o1, y + 0.05, mid + w / 2]);
  }
  return out;
}
function hitBox(o, d, b, far) {
  let t0 = 0, t1 = far;
  for (let a = 0; a < 3; a++) {
    const oa = a === 0 ? o.x : a === 1 ? o.y : o.z, da = a === 0 ? d.x : a === 1 ? d.y : d.z, lo = b[a], hi = b[a + 3];
    if (Math.abs(da) < 1e-9) { if (oa < lo || oa > hi) return Infinity; continue; }
    let ta = (lo - oa) / da, tb = (hi - oa) / da; if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta; if (tb < t1) t1 = tb; if (t0 > t1) return Infinity;
  }
  return t0;
}

// The outdoor probes: { P (as kit/bake.js bakeProbes makes), at, soft }
export function outdoorProbes(solids, layout, town) {
  const L = STREET_LIGHT.probe, x0 = -33.5, x1 = 45.6, z0 = -27, z1 = 27.6;
  const nx = Math.round((x1 - x0) / L.step) + 1, nz = Math.round((z1 - z0) / L.step) + 1, sx = (x1 - x0) / (nx - 1), sz = (z1 - z0) / (nz - 1);
  const aw = awnings(town, layout);
  // rays: a fixed spiral over a hemisphere, turned to each direction; never below the horizon (the open pad: 1)
  const HEMI = []; for (let i = 0; i < L.rays; i++) { const r = Math.sqrt((i + 0.5) / L.rays), a = i * 2.39996; HEMI.push([r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - r * r)]); }
  const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
  const frames = DIRS.map((d) => { const n = new THREE.Vector3(...d), t = new THREE.Vector3(Math.abs(n.x) < 0.9 ? 1 : 0, Math.abs(n.x) < 0.9 ? 0 : 1, 0).cross(n).normalize(), b = new THREE.Vector3().crossVectors(n, t); return HEMI.map(([hx, hy, hz]) => { const v = t.clone().multiplyScalar(hx).addScaledVector(b, hy).addScaledVector(n, hz); if (d[1] === 0) v.y = Math.abs(v.y) + 0.05; return v.normalize(); }); });
  const data = new Float32Array(L.levels.length * nz * nx * 18), p = new THREE.Vector3();
  const floors = [], tops = [];
  let k = 0;
  const t0 = performance.now();
  for (const [li, lv] of L.levels.entries()) {
    floors.push(STREET.pad + lv); tops.push(li + 1 < L.levels.length ? STREET.pad + L.levels[li + 1] - 0.4 : 40);
    for (let iz = 0; iz < nz; iz++) for (let ix = 0; ix < nx; ix++) {
      const px = x0 + ix * sx, pz = z0 + iz * sz;
      p.set(px, (li === 0 ? layout.groundY(px, pz) : STREET.pad + lv) + PROBE.y, pz);
      const vis = [];
      for (let di = 0; di < 6; di++) {
        if (di === 3) { vis.push(0); continue; }
        let open = 0;
        for (const v of frames[di]) {
          const t = solids.ray(p, v, L.far, 'see');
          let blocked = t < L.far;
          if (!blocked) for (const b of aw) if (hitBox(p, v, b, L.far) < L.far) { blocked = true; break; }
          if (!blocked) open++;
        }
        vis.push(open / frames[di].length);
      }
      const side = (vis[0] + vis[1] + vis[4] + vis[5]) / 4;
      vis[3] = L.ground[0] + L.ground[1] * side; // (below: the ground's bounce, as lit as what's round it)
      for (let di = 0; di < 6; di++) {
        const b = di === 3 ? vis[3] : L.min + (1 - L.min) * Math.pow(vis[di], L.k);
        for (let c = 0; c < 3; c++) data[k++] = b * PROBE.day[c] / PROBE.day[1]; // (open sky: about 1, as with no probe)
      }
    }
  }
  const P = { step: L.step, inX: (x1 - x0) / 2, inZ: (z1 - z0) / 2, x0: x0 - (x0 + x1) / 2, z0: z0 - (z0 + z1) / 2, sx, sz, nx, nz, floors, tops, data };
  return { P, at: new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2), soft: true, ms: performance.now() - t0 };
}

export function buildStreetLight(scene, solids, layout, town, props, { lite = false } = {}) {
  const SL = STREET_LIGHT, group = new THREE.Group(); group.name = 'street_light';
  const B = new Builder(), rnd = seeded(37);
  // spill from the ground-floor windows and doors (all faces: the shops are lit inside)
  for (const o of town.openings ?? []) {
    if (o.y0 > 1.6) continue;
    const along = o.face === 'n' || o.face === 's', s = o.face === 'n' || o.face === 'w' ? -1 : 1;
    const w = o.u1 - o.u0 + 0.9, mid = (along ? o.x : o.z) + (o.u0 + o.u1) / 2, wall = (along ? o.z : o.x) + o.out;
    const d = SL.spill.depth * (o.y0 < 0.3 ? 1.15 : 0.85);
    const cx = along ? mid : wall + s * d / 2, cz = along ? wall + s * d / 2 : mid;
    if (!layout.free(cx, cz, 0) && layout.groundY(cx, cz) <= STREET.pad) continue;
    // (Builder.ground: the cell's bottom, the bright edge, on the +d side: turned to face the wall)
    const yaw = along ? (s > 0 ? Math.PI : 0) : (s > 0 ? Math.PI / 2 : -Math.PI / 2);
    const k = (o.y0 < 0.3 ? 1 : 0.7) * (0.8 + rnd() * 0.4), [r, g, b] = SL.spill.colour;
    B.colour(r * SL.spill.a * k, g * SL.spill.a * k, b * SL.spill.a * k, 1);
    B.ground(cx, cz, w, d, yaw, layout.groundY(cx, cz) + 0.006, [0, 0, 1, 1]);
  }
  // a pool of each sign's colour on the ground under it
  for (const sg of props?.signs ?? []) {
    const c = sg.centre.clone().applyMatrix4(sg.m), col = new THREE.Color(SHOPS[sg.shop][1]);
    const r = SL.sign.r, y = layout.groundY(c.x, c.z) + 0.007;
    B.colour(col.r * SL.sign.a, col.g * SL.sign.a, col.b * SL.sign.a, 1);
    // (a round pool: the same texture across both ways, made from two crossed halves)
    const out = new THREE.Vector3(0, 0, 1).transformDirection(sg.m), yaw = Math.atan2(out.x, out.z);
    B.ground(c.x - out.x * r * 0.2, c.z - out.z * r * 0.2, r * 1.6, r * 1.2, yaw + Math.PI, y, [0, 0, 1, 1]);
  }
  if (B.count) {
    const m = new THREE.MeshBasicMaterial({ map: poolTex(), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const mesh = new THREE.Mesh(B.geometry(), m); mesh.name = 'street_light_spill'; mesh.renderOrder = 3; group.add(mesh);
  }
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);
  const probes = lite ? [] : [outdoorProbes(solids, layout, town)];
  return { group, probes };
}
