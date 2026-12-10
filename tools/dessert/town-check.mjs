// Prints the town's plan (src/world/dessert/town.js): how many of each, by quarter. Usage: node tools/dessert/town-check.mjs
import { townPlan } from '../../src/world/dessert/town.js';
const t0 = Date.now(), p = townPlan();
const by = {}; for (const b of p.buildings) by[b.quarter] = (by[b.quarter] ?? 0) + 1;
console.log({ ms: Date.now() - t0, buildings: p.buildings.length, byQuarter: by, lanes: p.lanes.map((l) => l.id), trees: p.trees.length, wells: p.wells.length, spaces: p.spaces.map((s) => s.id), walls: p.objects.length, decor: p.decor.length });
console.log([...new Set(p.buildings.map((b) => b.type))]);
