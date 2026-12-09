// Dessert, Phase 4: the wells' shafts go down through the ground, so the ground (terrain.js) and the lanes
// over it (roads.js) are cut away round each well. A triangle is dropped when a corner or its middle is
// within the well's outer radius (dia / 2): that clears the whole opening and stays within about 1.5 m of the
// middle, which the well's stone ring (public.js, out to 1.8 m) covers.
import * as P from './masterplan.js';

export function wellCentres(scaleName = P.SITE.use) {
  return P.WELLS.map((w) => ({ id: w.id, at: P.toWorld(w.px, P.SCALES[scaleName]), r: w.dia / 2 }));
}

// Drops the triangles of an indexed three.js geometry (laid out as plan x, height, -plan y) that reach into a
// well. Changes the geometry's index in place; returns how many triangles were dropped.
export function cutWellHoles(g, scaleName = P.SITE.use) {
  const wells = wellCentres(scaleName), pos = g.attributes.position, idx = g.index.array, keep = [];
  const near = (x, y) => wells.some((w) => Math.hypot(x - w.at[0], y - w.at[1]) < w.r);
  for (let i = 0; i < idx.length; i += 3) {
    let cx = 0, cy = 0, hit = false;
    for (let k = 0; k < 3; k++) {
      const v = idx[i + k], x = pos.getX(v), y = -pos.getZ(v);
      cx += x / 3; cy += y / 3;
      if (near(x, y)) hit = true;
    }
    if (!hit && !near(cx, cy)) keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  const dropped = (idx.length - keep.length) / 3;
  if (dropped) g.setIndex(keep);
  return dropped;
}
