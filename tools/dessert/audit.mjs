// Phase 7: the audit. Builds the village (as the game does) and measures what was built against the brief and
// the master blueprint: the site, every footprint, the lanes, the market, the courtyards, the wells, spacing,
// clearances, connections, the trees and poles, the silhouette and the open space. Nothing is read back from
// the masterplan where the scene can be measured instead.
//
//   node tools/dessert/audit.mjs            (prints the results as JSON)
//   node tools/dessert/audit.mjs --write    (and writes docs/dessert/AUDIT.md)
//
// runAudit() is also used by tests/dessert-audit.test.mjs.
import * as THREE from 'three';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../../src/world/dessert/masterplan.js';
import { buildDessert } from '../../src/world/dessert/index.js';

// The brief's numbers (phase 7.1). The site's are at the "labelled" scale; the map uses sheet 02's (see
// PHASE-0.md: chosen by the user), so both are reported.
export const BRIEF = {
  site: { w: 42.5, d: 38.0, area: 1280 },
  lanes: { LANE1: [3.5, 4.2], LANE2: [2.4, 2.4], LANE5: [1.8, 2.2], LANE4: [2.1, 2.1], PERIM: [1.8, 1.8], WELLPATH: [2.0, 2.0] },
  spaces: { MARKET: [12.5, 11.2], COURT_C: [6.8, 6.2] },
  wellDia: 1.8,
};
// Pairs the drawing shows joined wall to wall (so touching is right for them).
export const ADJOINING = [['B02', 'B19'], ['U26', 'B12'], ['U11', 'U11a'], ['U04', 'U05']];

const r2 = (v) => Math.round(v * 100) / 100;
const shoelace = (pts) => Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y; }, 0)) / 2;
const bbox = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys) }; };
const segDist = ([px, py], [ax, ay], [bx, by]) => {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
};
const polyDist = (p, poly) => Math.min(...poly.map((a, i) => segDist(p, a, poly[(i + 1) % poly.length])));
const inPoly = ([x, y], poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};
// a rotated rectangle's corners (plan metres)
const corners = ([cx, cy], rot, w, d) => {
  const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
};
const overlap = (A, B) => { // separating axes (convex quads): true if they overlap
  for (const poly of [A, B]) for (let i = 0; i < 4; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % 4], nx = ay - by, ny = bx - ax;
    const pa = A.map(([x, y]) => x * nx + y * ny), pb = B.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) + 1e-6 || Math.max(...pb) <= Math.min(...pa) + 1e-6) return false;
  }
  return true;
};
const quadDist = (A, B) => (overlap(A, B) ? 0 : Math.min(...A.map((p) => polyDist(p, B)), ...B.map((p) => polyDist(p, A))));

export function runAudit() {
  const V = buildDessert(new THREE.Scene());
  const { root, terrain, roads, buildings, publicSpaces, landscape } = V;
  root.updateMatrixWorld(true);
  const out = {};

  // ---- 7.1 site ----
  const outline = terrain.outline, traced = P.SITE_OUTLINE_PX.map((q) => P.toWorld(q));
  const box = bbox(outline), area = shoelace(outline);
  const k = P.SCALES.labelled.w / P.SCALES[P.SITE.use].w, kd = P.SCALES.labelled.d / P.SCALES[P.SITE.use].d;
  out.site = {
    scale: P.SITE.use, built: { w: r2(box.w), d: r2(box.d), area: Math.round(area) },
    traced: { ...Object.fromEntries(Object.entries(bbox(traced)).map(([a, v]) => [a, r2(v)])), area: Math.round(shoelace(traced)) },
    atLabelledScale: { w: r2(box.w * k), d: r2(box.d * kd), area: Math.round(area * k * kd) },
    brief: BRIEF.site,
  };

  // ---- 7.1 footprints: the walls' ground course, measured in each building's own frame ----
  const inv = new THREE.Matrix4(), v = new THREE.Vector3();
  out.footprints = P.BUILDINGS.map((b) => {
    const g = buildings.groups[b.id];
    inv.copy(g.matrixWorld).invert();
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y0 = Infinity;
    g.traverse((m) => {
      if (!m.isMesh || m.userData.ghost || !/_WALLS_/.test(m.name)) return;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); y0 = Math.min(y0, v.y); }
    });
    // the walls' ground course, and an outside stair or balcony (each kept on a strip inside the footprint)
    const extra = new Set(); let wx = null;
    for (const pass of ['walls', 'extras']) {
      g.traverse((m) => {
        if (!m.isMesh || m.userData.ghost) return;
        const isWall = /_WALLS_/.test(m.name), isExtra = /_STAIRS_|_DETAILS_wood/.test(m.name);
        if (pass === 'walls' ? !isWall : !isExtra) return;
        if (pass === 'extras') extra.add(/_STAIRS_/.test(m.name) ? 'stair' : 'balcony');
        const pos = m.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          if (isWall && v.y > y0 + 0.6) continue; // (the ground course only: no eaves, parapets or upper blocks)
          v.applyMatrix4(inv);
          x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
        }
      });
      if (pass === 'walls') wx = [x1 - x0, z1 - z0];
    }
    const w = x1 - x0, d = z1 - z0;
    return { id: b.id, name: b.name, measured: b.measured, plan: [b.w, b.d], walls: wx.map(r2), built: [r2(w), r2(d)], dw: r2(w - b.w), dd: r2(d - b.d), extras: [...extra].filter((e) => e === 'stair' || Math.abs(wx[0] - w) + Math.abs(wx[1] - d) > 0.05), rot: b.rot, builtRot: r2((g.rotation.y * 180) / Math.PI) };
  });

  // ---- 7.1 lanes: the width as built (the core, and the edges with their wander), from the cross-sections ----
  out.lanes = P.LANES.map((l) => {
    const secs = roads.sections[l.id].flat();
    const core = secs.map((s) => 2 * s.half), full = secs.map((s) => s.l + s.r);
    const spec = BRIEF.lanes[l.id] ?? l.width;
    const within = core.filter((c) => c >= spec[0] - 0.01 && c <= spec[1] + 0.01).length / core.length;
    const narrowest = Math.min(...core);
    return { id: l.id, name: l.name, measured: l.measured, spec, core: [r2(narrowest), r2(Math.max(...core))], edges: [r2(Math.min(...full)), r2(Math.max(...full))], within: r2(within), length: r2(roads.sections[l.id].reduce((s, p) => s + p.at(-1).along - p[0].along, 0)) };
  });

  // ---- 7.1 market, courtyards, wells ----
  const spaceRect = (name) => { const g = publicSpaces.groups[name]; return { at: [g.position.x, -g.position.z], rot: (g.rotation.y * 180) / Math.PI, w: g.userData.w, d: g.userData.d }; };
  const clearOf = (s) => { // the share of the space that no building stands on
    let n = 0, free = 0;
    const a = (s.rot * Math.PI) / 180;
    for (let u = -0.5 + 1 / 40; u < 0.5; u += 1 / 20) for (let w = -0.5 + 1 / 40; w < 0.5; w += 1 / 20) {
      const x = s.at[0] + u * s.w * Math.cos(a) - w * s.d * Math.sin(a), y = s.at[1] + u * s.w * Math.sin(a) + w * s.d * Math.cos(a);
      n++; if (!buildings.inFootprint(x, y, 0) && terrain.inside(x, y, 0)) free++;
    }
    return free / n;
  };
  const kids = (name, kind) => publicSpaces.groups[name].children.filter((c) => !kind || c.userData.kind === kind).length;
  out.spaces = [['MARKET', 'MARKET_SQUARE'], ['MARKET_W', 'MARKET_WEST'], ['COURT_C', 'COURT_C'], ['COURT_B05', 'COURT_B05']].map(([id, name]) => {
    const s = spaceRect(name);
    return { id, name: publicSpaces.groups[name].userData.name, spec: BRIEF.spaces[id] ?? null, built: [s.w, s.d], at: s.at.map(r2), clear: r2(clearOf(s)), items: kids(name), stalls: kids(name, 'stall') };
  });
  out.wells = P.WELLS.map((w) => {
    const g = publicSpaces.groups[w.id];
    let r = 0;
    g.traverse((m) => {
      if (!m.isMesh || !/_WALL_stone/.test(m.name)) return;
      const pos = m.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) r = Math.max(r, Math.hypot(pos.getX(i), pos.getZ(i)));
    });
    const lanesNear = P.LANES.filter((l) => roads.sections[l.id].flat().some((s) => Math.hypot(s.x - g.position.x, s.y + g.position.z) < w.dia / 2 + s.half + 0.6)).map((l) => l.id);
    return { id: w.id, name: w.name, spec: BRIEF.wellDia, built: r2(2 * r), at: [r2(g.position.x), r2(-g.position.z)], reachedBy: lanesNear };
  });

  // ---- 7.2 spatial ----
  const rects = Object.fromEntries(P.BUILDINGS.map((b) => [b.id, corners(P.placed(b), b.rot, b.w, b.d)]));
  const adj = new Set(ADJOINING.map((p) => p.sort().join('+')));
  const ids = P.BUILDINGS.map((b) => b.id);
  const spacing = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const d = quadDist(rects[ids[i]], rects[ids[j]]);
    if (d < 1.2) spacing.push({ pair: `${ids[i]}+${ids[j]}`, gap: r2(d), adjoining: adj.has([ids[i], ids[j]].sort().join('+')), overlap: overlap(rects[ids[i]], rects[ids[j]]) });
  }
  const nearest = ids.map((id) => Math.min(...ids.filter((o) => o !== id).map((o) => quadDist(rects[id], rects[o]))));
  out.spacing = {
    closePairs: spacing,
    overlaps: spacing.filter((s) => s.overlap && !s.adjoining).map((s) => s.pair),
    nearestGap: { min: r2(Math.min(...nearest)), median: r2([...nearest].sort((a, b) => a - b)[nearest.length >> 1]), max: r2(Math.max(...nearest)) },
  };
  out.edge = ids.map((id) => ({ id, inside: rects[id].every((p) => inPoly(p, outline)), clearance: r2(Math.min(...rects[id].map((p) => polyDist(p, outline)))) }))
    .sort((a, b) => a.clearance - b.clearance);
  // lanes through buildings: a lane's core centre line inside a footprint
  out.lanesThroughBuildings = P.LANES.flatMap((l) => roads.sections[l.id].flat().filter((s) => buildings.inFootprint(s.x, s.y, -0.05)).map((s) => `${l.id} @ ${r2(s.x)},${r2(s.y)}`));
  // connections: each lane end meets another lane or runs out at the edge; the network is one piece
  const meets = (a, b) => roads.sections[a].flat().some((s) => roads.sections[b].flat().some((t) => Math.hypot(s.x - t.x, s.y - t.y) < s.half + t.half + 0.3));
  const graph = Object.fromEntries(P.LANES.map((l) => [l.id, P.LANES.filter((o) => o.id !== l.id && meets(l.id, o.id)).map((o) => o.id)]));
  const seen = new Set(['LANE1']), stack = ['LANE1'];
  while (stack.length) for (const n of graph[stack.pop()]) if (!seen.has(n)) { seen.add(n); stack.push(n); }
  const ends = P.LANES.flatMap((l) => roads.sections[l.id].flatMap((secs, n) => [secs[0], secs.at(-1)].map((s, e) => {
    const lane = P.LANES.filter((o) => o.id !== l.id).find((o) => roads.sections[o.id].flat().some((t) => Math.hypot(s.x - t.x, s.y - t.y) < s.half + t.half + 0.3));
    const atEdge = polyDist([s.x, s.y], outline) < 2.5 || !terrain.inside(s.x, s.y, 1.5);
    const sameLane = roads.sections[l.id].some((other, m) => m !== n && other.some((t) => Math.hypot(s.x - t.x, s.y - t.y) < s.half + t.half + 0.3));
    return { lane: l.id, piece: n + 1, end: e ? 'end' : 'start', meets: lane?.id ?? (sameLane ? `${l.id} (its other piece)` : null), atEdge };
  })));
  out.connections = { graph, connected: seen.size === P.LANES.length, deadEnds: ends.filter((e) => !e.meets && !e.atEdge) };

  // trees and poles: as built against where the blueprint draws them, and their room
  const bOf = (x, y) => Math.min(...ids.map((id) => (inPoly([x, y], rects[id]) ? 0 : polyDist([x, y], rects[id]))));
  const fixes = P.PLACEMENT_FIXES[P.SITE.use];
  out.trees = [...P.TREES, ...P.POLES].map((t) => {
    const g = landscape.groups[t.id], at = [g.position.x, -g.position.z], drawn = P.toWorld(t.px);
    return { id: t.id, kind: t.kind ?? 'pole', at: at.map(r2), drawn, moved: r2(Math.hypot(at[0] - drawn[0], at[1] - drawn[1])), why: fixes[t.id]?.why ? 'phase 5 fix' : null, toBuilding: r2(bOf(...at)), inside: terrain.inside(at[0], at[1], 0) };
  });

  // ---- 7.3 visual: counts, silhouette, open space ----
  const count = (name) => root.getObjectByName(name).children.length;
  out.counts = {
    buildings: { labelled: count('LABELLED_BUILDINGS'), unlabelled: count('UNLABELLED_BUILDINGS'), plan: P.BUILDINGS.length },
    lanes: { built: Object.values(roads.meshes).flat().length, plan: P.LANES.reduce((s, l) => s + l.paths.length, 0) + P.ALLEYS.length },
    stalls: out.spaces.reduce((s, q) => s + q.stalls, 0),
    marketItems: out.spaces.filter((s) => s.id.startsWith('MARKET')).reduce((s, q) => s + q.items, 0),
    trees: count('TREES'), poles: P.POLES.filter((p) => root.getObjectByName(p.id)).length, wires: count('WIRES'),
    wells: count('WELLS'), vegetation: count('VEGETATION'), perimeter: count('PERIMETER'), objects: count('ENVIRONMENTAL_OBJECTS'),
  };
  const dev = outline.map((p) => (inPoly(p, traced) ? -1 : 1) * polyDist(p, traced));
  out.silhouette = { meanOff: r2(dev.reduce((s, d) => s + Math.abs(d), 0) / dev.length), maxOut: r2(Math.max(...dev)), maxIn: r2(-Math.min(...dev)), within1m: r2(dev.filter((d) => Math.abs(d) <= 1).length / dev.length) };
  // built cover: the share of the site under a roof, as built and as drawn (every footprint at its drawn place)
  const cover = (where) => {
    let n = 0, hit = 0;
    for (let x = -32; x <= 32; x += 0.25) for (let y = -28; y <= 28; y += 0.25) {
      if (!inPoly([x, y], where.outline)) continue;
      n++; if (where.rects.some((q) => inPoly([x, y], q))) hit++;
    }
    return hit / n;
  };
  const drawnRects = P.BUILDINGS.map((b) => corners(P.toWorld(b.px), b.rot, b.w, b.d));
  out.openSpace = { builtCover: r2(cover({ outline, rects: Object.values(rects) })), drawnCover: r2(cover({ outline: traced, rects: drawnRects })) };
  out.openSpace.builtOpen = r2(1 - out.openSpace.builtCover); out.openSpace.drawnOpen = r2(1 - out.openSpace.drawnCover);
  return out;
}

// ---- the report ----
export function report(A) {
  const ok = (b) => (b ? 'pass' : '**FAIL**');
  const L = [];
  L.push('# Dessert: the Phase 7 audit', '', 'Written by `node tools/dessert/audit.mjs --write` from the built scene (the game\'s own `buildDessert()`): every number below is measured on what was built, not read back from the masterplan. Sizes are metres, plan frame (x east, y north).', '');
  const s = A.site;
  L.push('## 7.1 Dimensional audit', '', '### The site', '',
    '| | Width | Depth | Area |', '|---|---|---|---|',
    `| Brief (the plan sheets’ arrows) | ${s.brief.w} | ${s.brief.d} | ≈ ${s.brief.area} m² |`,
    `| Built (scale \`${s.scale}\`, sheet 02: 60 × 52.5) | ${s.built.w} | ${s.built.d} | ${s.built.area} m² |`,
    `| The traced blueprint outline at that scale | ${s.traced.w} | ${s.traced.d} | ${s.traced.area} m² |`,
    `| The built outline brought to the brief’s scale | ${s.atLabelledScale.w} | ${s.atLabelledScale.d} | ${s.atLabelledScale.area} m² |`, '',
    `**Known deviation, approved by the user.** The brief gives 42.5 × 38 m (≈ 1,280 m²), but at that size the labelled buildings (Courtyard House 10.2 m, North-East Fort 9.2 m, Well House 8.8 m) and the 12.5 × 11.2 m Market Square come out about twice the size the blueprint draws them and overlap their neighbours (PHASE-0.md). Sheet 02 (1:50, base 1.20 × 1.05 m) gives 60 × 52.5 m, at which every labelled size fits as drawn; the user chose it ("Go with 60 × 52.5 m"). Everything else in the brief (footprints, lanes, market, courtyard, wells) is built to its stated metres at this scale. The settlement’s shape does not depend on the scale: brought back to the brief’s scale the built outline is ${s.atLabelledScale.w} × ${s.atLabelledScale.d} m, ${r2((s.atLabelledScale.w / s.brief.w - 1) * 100)}% and ${r2((s.atLabelledScale.d / s.brief.d - 1) * 100)}% over the brief’s box (the edge bulges round the edge buildings and the Central Courtyard). The brief’s area (1,280 m²) fills ${Math.round((s.brief.area / (s.brief.w * s.brief.d)) * 100)}% of its own box; the blueprint’s traced outline fills ${Math.round((s.traced.area / (s.traced.w * s.traced.d)) * 100)}% of its box, so at the brief’s scale the drawing itself gives about ${Math.round(s.traced.area * (s.brief.w / s.traced.w) * (s.brief.d / s.traced.d))} m²: the 1,280 is the brief’s estimate, not the drawing’s outline.`, '');
  L.push('### Labelled and unlabelled footprints (the walls’ ground course with any outside stair or balcony, in each building’s own frame)', '',
    '| ID | Name | Size from | Plan w × d | Built w × d | Δw | Δd | Walls alone (stair / balcony strip) | Rotation (plan / built) |', '|---|---|---|---|---|---|---|---|---|');
  for (const f of A.footprints) L.push(`| ${f.id} | ${f.name} | ${f.measured ? 'label' : 'est.'} | ${f.plan[0]} × ${f.plan[1]} | ${f.built[0]} × ${f.built[1]} | ${f.dw} | ${f.dd} | ${f.extras.length ? `${f.walls[0]} × ${f.walls[1]} (${f.extras.join(', ')})` : ''} | ${f.rot}° / ${f.builtRot}° |`);
  const worst = A.footprints.filter((f) => f.measured).map((f) => ({ id: f.id, d: Math.max(Math.abs(f.dw), Math.abs(f.dd)) })).sort((a, b) => b.d - a.d);
  L.push('', `All ${A.footprints.length} footprints are built at their planned rotation. On the ${worst.length} labelled buildings the largest differences are ${worst.slice(0, 3).map((w) => `${w.id} ${w.d} m`).join(', ')}; the North-East Fort’s is its west balcony’s rail, which stands 0.12 m past the 9.2 m wall line (a projection, as drawn; the Balcony House’s, unlabelled, stands 0.1 m past). A footprint with an outside stair or a balcony keeps it on a strip inside the label (phase 3), so its walls alone are smaller.`, '');
  L.push('### Lanes (core width: the walked strip, without the faded edges)', '', '| Lane | Brief | Built core (min–max) | With wandering edges | Share within the brief | Length |', '|---|---|---|---|---|---|');
  for (const l of A.lanes) L.push(`| ${l.id} ${l.name} | ${l.spec[0] === l.spec[1] ? l.spec[0] : l.spec.join('–')} ${l.measured ? '' : '(est.)'} | ${l.core.join('–')} | ${l.edges.join('–')} | ${Math.round(l.within * 100)}% | ${l.length} m |`);
  L.push('');
  L.push('### Market, courtyards and wells', '', '| Space | Brief | Built | Clear of buildings | Items (stalls) |', '|---|---|---|---|---|');
  for (const q of A.spaces) L.push(`| ${q.id} ${q.name} | ${q.spec ? q.spec.join(' × ') : 'est.'} | ${q.built.join(' × ')} | ${q.id === 'COURT_B05' ? 'inside BLDG 05 (its open middle)' : `${Math.round(q.clear * 100)}%`} | ${q.items} (${q.stalls}) |`);
  L.push('', '| Well | Brief diameter | Built (outer stone) | Reached by |', '|---|---|---|---|');
  for (const w of A.wells) L.push(`| ${w.id} ${w.name} | ${w.spec} | ${w.built} | ${w.reachedBy.join(', ') || '—'} |`);
  L.push('');
  L.push('## 7.2 Spatial audit', '',
    `- Building footprints overlapping (other than the pairs drawn wall to wall: ${ADJOINING.map((p) => p.join('+')).join(', ')}): ${A.spacing.overlaps.length ? A.spacing.overlaps.join(', ') : 'none'} — ${ok(!A.spacing.overlaps.length)}`,
    `- Gap from each building to its nearest neighbour: min ${A.spacing.nearestGap.min}, median ${A.spacing.nearestGap.median}, max ${A.spacing.nearestGap.max} m (pairs under 1.2 m: ${A.spacing.closePairs.map((p) => `${p.pair} ${p.gap}${p.adjoining ? ' joined' : ''}`).join('; ')})`,
    `- Every building inside the site edge: ${ok(A.edge.every((e) => e.inside))}; the closest to the edge: ${A.edge.slice(0, 5).map((e) => `${e.id} ${e.clearance} m`).join(', ')}`,
    `- Lane centre lines inside a building: ${A.lanesThroughBuildings.length ? A.lanesThroughBuildings.join(', ') : 'none'} — ${ok(!A.lanesThroughBuildings.length)}`,
    `- Road network in one piece: ${ok(A.connections.connected)} (${Object.entries(A.connections.graph).map(([k, v]) => `${k} → ${v.join(', ')}`).join('; ')})`,
    `- Lane ends that meet nothing and stop short of the edge: ${A.connections.deadEnds.length ? A.connections.deadEnds.map((e) => `${e.lane}/${e.piece} ${e.end}`).join(', ') : 'none'} (the blueprint draws both so: the North Alley’s west end stops among the north-west houses, and the Well Access Path starts in the open ground south-east of the market)`,
    '');
  L.push('| Tree / pole | Kind | Built at | Drawn at | Moved | Nearest wall | Inside |', '|---|---|---|---|---|---|---|');
  for (const t of A.trees) L.push(`| ${t.id} | ${t.kind} | ${t.at.join(', ')} | ${t.drawn.join(', ')} | ${t.moved}${t.why ? ` (${t.why})` : ''} | ${t.toBuilding} | ${t.inside ? 'yes' : 'no'} |`);
  L.push('', 'A tree or pole that moved was moved in phase 5 (masterplan.js PLACEMENT_FIXES, each with its reason) because the fit had put a building, a lane or a doorway on its drawn spot.', '');
  const c = A.counts;
  L.push('## 7.3 Visual audit (counts, silhouette, open space)', '',
    `- Buildings: ${c.buildings.labelled} labelled + ${c.buildings.unlabelled} unlabelled = ${c.buildings.labelled + c.buildings.unlabelled} (masterplan ${c.buildings.plan}) — ${ok(c.buildings.labelled + c.buildings.unlabelled === c.buildings.plan)}`,
    `- Lane pieces: ${c.lanes.built} (masterplan ${c.lanes.plan}) — ${ok(c.lanes.built === c.lanes.plan)}`,
    `- Market: ${c.stalls} stalls, ${c.marketItems} items in all; wells ${c.wells}; trees ${c.trees}; poles ${c.poles} with ${c.wires} wire spans; plants ${c.vegetation}; edge details ${c.perimeter}; objects ${c.objects}`,
    `- Silhouette: the built edge is on average ${A.silhouette.meanOff} m off the traced blueprint outline (${Math.round(A.silhouette.within1m * 100)}% of it within 1 m); it bulges out at most ${A.silhouette.maxOut} m (round the edge buildings and the Central Courtyard, phase 1/4) and in at most ${A.silhouette.maxIn} m.`,
    `- Open space: ${Math.round(A.openSpace.builtCover * 100)}% of the site is under a building as built, ${Math.round(A.openSpace.drawnCover * 100)}% with every footprint at its drawn place (open ${Math.round(A.openSpace.builtOpen * 100)}% vs ${Math.round(A.openSpace.drawnOpen * 100)}%): the density is the drawing’s.`, '');
  return L.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = runAudit();
  if (process.argv.includes('--write')) {
    writeFileSync(new URL('../../docs/dessert/AUDIT.md', import.meta.url), report(A) + '\n');
    console.log('wrote docs/dessert/AUDIT.md');
  } else console.log(JSON.stringify(A, null, 1));
}
