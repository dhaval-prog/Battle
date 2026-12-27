// The town's street (world/street/): its ground, the dirt where things meet it, what stands along it, its light, and
// what of it breaks. Built after the town (world/town.js, which builds the containers: street/containers.js) and the
// kit buildings, before their probes are read.
// Its character street by street (world/street/ground.js zoneAt): the port yard round the containers (bays, a
// crane), the main road (a bus shelter, roadworks, a billboard over it), the market lane (stalls, flags), the narrow
// alleys (damp, laundry, vents, the cat). At dusk (world/timeOfDay.js LIGHTS) its signs, lit faces and puddles glow.
//   buildStreet({ scene, solids, town, lite, on }) -> { layout, surface, ground, contact, props, fronts, fabric,
//     furniture, life, marks, light, breaker, probes, outline (meshes to outline), update(camera, dt, sun, movers),
//     shot, blast, reset, zoneAt(x, z), calm }
//   on: { metal, glass, clang, fall, creak, spray, surface(at, dir) -> { normal, kind } }
import { streetLayout } from './layout.js';
import { buildSurface } from './surface.js';
import { buildContact } from './contact.js';
import { buildProps } from './props.js';
import { buildStreetLight } from './light.js';
import { StreetBreak } from './break.js';
import { buildGroundDetail, createStreetMarks, zoneAt } from './ground.js';
import { buildFronts } from './fronts.js';
import { Fabric } from './fabric.js';
import { buildFurniture } from './furniture.js';
import { buildLife } from './life.js';
import { SHOPS } from './props.js';
import { STREET } from './layout.js';
import { LIGHTS } from '../timeOfDay.js';
import * as THREE from 'three';

// What dusk does to the street's lights (times LIGHTS.k: 0 by day, 1 at dusk)
export const STREET_NIGHT = { signs: 0.6, faces: 0.7, puddles: 1.6 };

export function buildStreet({ scene, solids, town, lite = false, obstacles = [], on = {} }) {
  const t0 = performance.now();
  const layout = streetLayout(town, { extra: obstacles }); // (the barriers on the open floor too: kept clear of)
  const surface = buildSurface(scene, solids, layout, { lite });
  const ground = buildGroundDetail(scene, layout, town, { lite });
  const props = buildProps(scene, solids, layout, town, { lite });
  const contact = buildContact(scene, layout, town, { extra: props.footprints, lite });
  const light = buildStreetLight(scene, solids, layout, town, props, { lite });
  const breaker = new StreetBreak({ scene, props, yard: town.yard, layout, on });
  // (built after the props, so the props' places, and their solids, stay as they were: the server's map grows)
  const fronts = buildFronts(scene, solids, layout, town, { lite });
  const fabric = new Fabric({ lite });
  fabric.build(scene, layout, town);
  const furniture = buildFurniture(scene, solids, layout, town, { lite, fabric, taken: props.footprints, on });
  fabric.finish(scene);
  const life = buildLife(scene, layout, town, { lite, wires: props.wires, stalls: furniture.items.filter((i) => i.kind === 'stall').map((i) => i.pos) });
  const marks = createStreetMarks(scene, { lite });
  // the lit things the puddles show: the signs (their shop's colour), the vending machines, the billboard
  const hex = (h) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const lit = [...props.signs.map((sg) => ({ pos: sg.centre.clone().applyMatrix4(sg.m), col: hex(SHOPS[sg.shop][1]) })), ...fronts.glow, ...furniture.glow];
  surface.puddles?.userData.reflect?.(lit);
  // dusk
  const k = LIGHTS.k ?? 0;
  if (k > 0) {
    props.signFaces?.material.color.setScalar(1 + STREET_NIGHT.signs * k);
    furniture.faces?.material.color.setScalar(1 + STREET_NIGHT.faces * k);
    fronts.board?.material.color.setScalar(1 + STREET_NIGHT.faces * k);
    if (surface.puddles) surface.puddles.material.uniforms.signK.value *= 1 + STREET_NIGHT.puddles * k;
  }
  // a pock or a scorch kept where a shot or a blast met the town's ground or walls
  const inTown = (p) => p.x > -34 && p.x < 46 && p.z > -27.5 && p.z < 35.5 && p.y < 14;
  const _at = new THREE.Vector3();
  const mark = (from, dir, t) => {
    let tt = t, n = null, kind = 'stone';
    if (dir.y < -1e-3) { const tg = (STREET.pad - from.y) / dir.y; if (tg > 0 && tg < tt) { tt = tg; n = new THREE.Vector3(0, 1, 0); } }
    if (!(tt < 250)) return;
    _at.copy(from).addScaledVector(dir, tt);
    if (!inTown(_at)) return;
    if (n && puddleAt(_at.x, _at.z)) { _at.y = STREET.pad + 0.01; furniture.splash(_at); on.splash?.(_at); return; } // (into a puddle: a splash, no mark)
    if (n) _at.y = layout.groundY(_at.x, _at.z);
    else { const s = on.surface?.(_at, dir); if (!s?.normal || s.kind === 'fabric' || s.kind === 'grass' || s.kind === 'dirt') return; n = s.normal; kind = s.kind; }
    marks.add(_at.clone(), n, kind);
  };
  // what's underfoot at p (for the footsteps), or null off the town's open ground
  const puddleAt = (x, z) => (surface.puddles?.userData.spots ?? []).some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r);
  const groundKind = (p) => {
    if (!inTown(p) || layout.inBuilding(p.x, p.z, 0) || p.y - layout.groundY(p.x, p.z) > 0.4) return null;
    if (puddleAt(p.x, p.z)) return 'puddle';
    if (surface.grates.some(([gx, gz]) => Math.abs(gx - p.x) < 0.5 && Math.abs(gz - p.z) < 0.5)) return 'grate';
    return layout.groundY(p.x, p.z) > STREET.pad + 0.04 ? 'slab' : 'asphalt';
  };
  const ms = performance.now() - t0;
  return {
    layout, surface, ground, contact, props, fronts, fabric, furniture, life, marks, light, breaker, probes: light.probes, ms,
    outline: [...props.outline, surface.kerb, ...fronts.outline, ...furniture.outline].filter(Boolean),
    get calm() { return life.calm; },
    zoneAt: (x, z) => zoneAt(layout, town, x, z),
    groundKind,
    update(camera, dt, sun, movers) { surface.update(camera, sun); breaker.update(dt); breaker.flicker(dt); fabric.update(dt); furniture.update(dt); life.update(dt, camera, movers); },
    shot(from, dir, t) {
      const hit = breaker.shot(from, dir, t) || furniture.shot(from, dir, t);
      fabric.shot(from, dir, t);
      if (!hit) mark(from, dir, t);
      life.alarm(from);
      return hit;
    },
    blast(at, r) {
      breaker.blast(at, r); furniture.blast(at, r); fabric.blast(at, 6); life.alarm(at);
      if (inTown(at) && at.y - layout.groundY(at.x, at.z) < 1.5) marks.scorch(at, layout.groundY(at.x, at.z) + 0.005);
    },
    reset() { breaker.reset(); fabric.reset(); furniture.reset(); life.reset(); marks.reset(); },
  };
}
