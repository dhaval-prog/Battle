// The town's street (world/street/): its ground, the dirt where things meet it, what stands along it, its light, and
// what of it breaks. Built after the town (world/town.js, which builds the containers: street/containers.js) and the
// kit buildings, before their probes are read.
//   buildStreet({ scene, solids, town, lite, on }) -> { layout, surface, contact, props, light, breaker, probes,
//     outline (meshes to outline), update(camera, dt, sun), shot, blast, reset }
import { streetLayout } from './layout.js';
import { buildSurface } from './surface.js';
import { buildContact } from './contact.js';
import { buildProps } from './props.js';
import { buildStreetLight } from './light.js';
import { StreetBreak } from './break.js';

export function buildStreet({ scene, solids, town, lite = false, obstacles = [], on = {} }) {
  const t0 = performance.now();
  const layout = streetLayout(town, { extra: obstacles }); // (the barriers on the open floor too: kept clear of)
  const surface = buildSurface(scene, solids, layout, { lite });
  const props = buildProps(scene, solids, layout, town, { lite });
  const contact = buildContact(scene, layout, town, { extra: props.footprints, lite });
  const light = buildStreetLight(scene, solids, layout, town, props, { lite });
  const breaker = new StreetBreak({ scene, props, yard: town.yard, layout, on });
  const ms = performance.now() - t0;
  return {
    layout, surface, contact, props, light, breaker, probes: light.probes, ms,
    outline: [...props.outline, surface.kerb].filter(Boolean),
    update(camera, dt, sun) { surface.update(camera, sun); breaker.update(dt); },
    shot: (from, dir, t) => breaker.shot(from, dir, t),
    blast: (at, r) => breaker.blast(at, r),
    reset: () => breaker.reset(),
  };
}
