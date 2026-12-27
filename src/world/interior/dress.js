// What the kit buildings' rooms hold (world/interior/indoor.js draws it; world/interior/physics.js moves it), laid
// out from each building's layout (world/kit/layouts.js) and what kit/assemble.js made of it, by what each room is
// for: a dining room's or bar's tables set with cups, plates, bottles, sauce and napkin holders; pans and a pot on
// the kitchen's stove, sacks of rice and a mop bucket on its floor; books and a mug on an office desk; tins and
// bottles on a shop's counter and on top of its shelving; bins in the corners; stools at a bar; pictures and a
// clock on the walls. Plus the fittings: the ceiling lamps, a ceiling fan in each main room, the partitions'
// doors (a leaf that swings, or plastic strips in a kitchen's doorway), and what makes a room's sound (a fridge's
// hum, a dripping tap, a clock's tick). The same for everyone (seeded), in world metres.
//   dressKit(kit: { name, x, y, z, out }, L, { loot: [[x, z]] }) -> { items, lamps, fans, doors, tones, sinks, booths }
//     items: physics specs (createPropPhysics add()); lamps: { x, y, z, ceil, warm, flicker }; fans: { x, y, z };
//     doors: { kind: 'leaf' | 'strips', hinge [x, z], along [x, z], w, h, y, out [x, z] }; tones: { kind, x, y, z }
import { propBox } from '../kit/metrics.js';
import { KIT_SINK } from '../kit/assemble.js';

// Each loose thing: half its size, mass (kg), what it's made of, whether it breaks (glass or china: shot, landing
// hard, close to a blast) or takes a few hits (hp), how it's coloured.
export const PROP_TYPES = {
  cup: { half: [0.04, 0.05, 0.04], mass: 0.25, mat: 'ceramic', breaks: 'ceramic', colours: [[0.93, 0.91, 0.86], [0.55, 0.7, 0.72], [0.82, 0.42, 0.3]] },
  plate: { half: [0.11, 0.012, 0.11], mass: 0.4, mat: 'ceramic', breaks: 'ceramic', colours: [[0.95, 0.94, 0.9]] },
  bowl: { half: [0.08, 0.04, 0.08], mass: 0.3, mat: 'ceramic', breaks: 'ceramic', colours: [[0.92, 0.9, 0.84], [0.42, 0.58, 0.66]] },
  bottle: { half: [0.035, 0.13, 0.035], mass: 0.5, mat: 'glass', breaks: 'glass', liquid: true, colours: [[0.22, 0.42, 0.25], [0.45, 0.28, 0.14], [0.75, 0.82, 0.8]] },
  sauce: { half: [0.03, 0.09, 0.03], mass: 0.3, mat: 'plastic', colours: [[0.78, 0.16, 0.12], [0.92, 0.72, 0.18]] },
  can: { half: [0.033, 0.06, 0.033], mass: 0.35, mat: 'metal', colours: [[0.75, 0.15, 0.15], [0.2, 0.45, 0.7], [0.85, 0.85, 0.82], [0.3, 0.6, 0.3]] },
  napkin: { half: [0.05, 0.06, 0.04], mass: 0.2, mat: 'metal', colours: [[0.78, 0.78, 0.8]] },
  book: { half: [0.11, 0.02, 0.15], mass: 0.5, mat: 'paper', colours: [[0.55, 0.2, 0.18], [0.2, 0.32, 0.5], [0.85, 0.7, 0.3], [0.25, 0.42, 0.3]] },
  box: { half: [0.18, 0.13, 0.15], mass: 1.2, mat: 'paper', colours: [[0.72, 0.56, 0.38], [0.66, 0.5, 0.33]] },
  pan: { half: [0.13, 0.03, 0.13], mass: 1, mat: 'metal', colours: [[0.18, 0.18, 0.2]] },
  pot: { half: [0.12, 0.08, 0.12], mass: 1.5, mat: 'metal', colours: [[0.72, 0.73, 0.75]] },
  sack: { half: [0.22, 0.3, 0.14], mass: 8, mat: 'fabric', spill: true, colours: [[0.86, 0.82, 0.7], [0.8, 0.74, 0.6]] },
  bucket: { half: [0.14, 0.14, 0.14], mass: 1.5, mat: 'plastic', colours: [[0.2, 0.45, 0.75], [0.85, 0.35, 0.2]] },
  bin: { half: [0.18, 0.28, 0.18], mass: 3, mat: 'metal', colours: [[0.55, 0.57, 0.58], [0.3, 0.45, 0.35]] },
  stool: { half: [0.17, 0.33, 0.17], mass: 3, mat: 'wood', hp: 3, colours: [[0.5, 0.33, 0.2]] },
  chair: { half: [0.22, 0.45, 0.22], mass: 5, mat: 'wood', hp: 3, colours: [[0.52, 0.34, 0.2], [0.42, 0.27, 0.16]] },
  clock: { half: [0.15, 0.15, 0.025], mass: 0.6, mat: 'plastic', colours: [[0.95, 0.94, 0.9]] },
  picture: { half: [0.26, 0.2, 0.02], mass: 1, mat: 'wood', colours: [[0.75, 0.5, 0.3], [0.3, 0.45, 0.6], [0.5, 0.65, 0.4], [0.8, 0.7, 0.45]] },
  plank: { half: [0.5, 0.5, 0.5], mass: 1, mat: 'wood', colours: [[0.55, 0.37, 0.22]] }, // (the pieces broken furniture falls into: scaled each)
};
// What each kind of room puts on its tables, its counters, its floor.
const ROOMS = {
  dining: { table: ['plate', 'cup', 'bottle', 'sauce', 'napkin'], counter: ['bottle', 'cup', 'napkin'], floor: ['bin'] },
  bar: { table: ['bottle', 'cup', 'bottle', 'napkin'], counter: ['bottle', 'bottle', 'cup', 'can'], floor: ['bin', 'box'], stools: true },
  kitchen: { counter: ['pot', 'pan', 'bottle', 'can', 'bowl'], island: ['pan', 'bowl', 'plate'], floor: ['sack', 'sack', 'bucket', 'bin'] },
  store: { floor: ['sack', 'box', 'box'], top: ['box', 'can'] },
  office: { table: ['book', 'book', 'cup'], floor: ['bin', 'box'], top: ['box', 'book'] },
  shop: { counter: ['can', 'bottle', 'box'], floor: ['box', 'bin'], top: ['can', 'can', 'bottle'] },
  pharmacy: { counter: ['box', 'bottle', 'book'], table: ['book', 'cup'], floor: ['bin'], top: ['box', 'bottle'] },
  consulting: { table: ['book', 'cup'], island: ['bowl', 'bottle'], floor: ['bin'] },
  workshop: { table: ['can', 'box', 'pan'], floor: ['bucket', 'box', 'bin'], top: ['can', 'box'] },
  living: { table: ['cup', 'book', 'plate'], floor: ['bin'] },
  bedroom: { table: ['book', 'cup'], floor: ['box'] },
  corridor: { floor: ['bin'] },
};
const ON = { table: 'table', counter: 'counter', kcounter: 'counter', island: 'island', shelf: 'top' };

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }
const hash = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const pick = (r, a) => a[Math.floor(r() * a.length)];

export function dressKit(kit, L, { loot = [] } = {}) {
  const out = kit.out, rnd = rng(hash(kit.name)), items = [], lamps = [], fans = [], doors = [], tones = [], sinks = [], booths = [];
  const W = (x, y, z) => [kit.x + x, kit.y + y, kit.z + z];
  const inX = L.hx - L.wall, inZ = L.hz - L.wall, storeys = L.storeys ?? [L];
  const spec = (type, x, y, z, yaw = rnd() * 6.28, extra = {}) => {
    const T = PROP_TYPES[type];
    items.push({ type, half: T.half, mass: T.mass, mat: T.mat, breaks: T.breaks ?? null, hp: T.hp, pos: W(x, y + T.half[1] + 0.003, z), yaw, colour: pick(rnd, T.colours), data: { liquid: !!T.liquid, spill: !!T.spill }, ...extra });
  };
  storeys.forEach((S, si) => {
    const fl = out.floors[si] ?? { F: L.floor, ceil: L.roof - L.slab }, F = fl.F;
    const roomOf = (x, z) => (S.rooms ?? []).find((r) => x >= r.box[0] && x <= r.box[2] && z >= r.box[1] && z <= r.box[3]) ?? S.rest ?? { name: 'dining' };
    const kindOf = (name) => ROOMS[name] ?? ROOMS.dining;
    const solid = (S.props ?? []).filter((p) => p.kind !== 'chair').map((p) => propBox(p)), tall = (S.props ?? []).filter((p) => (p.h ?? 1) > 1.2).map((p) => propBox(p));
    const strip = S.stairStrip ?? L.stairStrip;
    const doorsHere = [...(si === 0 ? (L.doors ?? []).map(([f, u]) => (f === 'n' ? [u, -inZ] : f === 's' ? [u, inZ] : f === 'w' ? [-inX, u] : [inX, u])) : []),
      ...(out.doors ?? []).filter((d) => d.si === si).map((d) => (d.alongZ ? [d.c, (d.u0 + d.u1) / 2] : [(d.u0 + d.u1) / 2, d.c]))];
    const free = (x, z, r) => Math.abs(x) < inX - r && Math.abs(z) < inZ - r
      && !solid.some(([a, b, c, d]) => x > a - r && x < c + r && z > b - r && z < d + r)
      && !(strip && x > strip[0] - r && x < strip[2] + r && z > strip[1] - r && z < strip[3] + r)
      && !doorsHere.some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 1.3)
      && !loot.some(([lx, lz]) => si === 0 && Math.hypot(x - lx, z - lz) < 1.1)
      && !(S.walls ?? []).some((w) => (w.a[0] === w.b[0] ? Math.abs(x - w.a[0]) < r + 0.1 && z > Math.min(w.a[1], w.b[1]) - r && z < Math.max(w.a[1], w.b[1]) + r : Math.abs(z - w.a[1]) < r + 0.1 && x > Math.min(w.a[0], w.b[0]) - r && x < Math.max(w.a[0], w.b[0]) + r))
      && !items.some((it) => Math.hypot(it.pos[0] - kit.x - x, it.pos[2] - kit.z - z) < r + 0.25 && Math.abs(it.pos[1] - kit.y - F) < 1);
    // on the props' tops
    for (const p of S.props ?? []) {
      const where = ON[p.kind]; if (!where) continue;
      const [x0, z0, x1, z1] = propBox(p), room = roomOf((x0 + x1) / 2, (z0 + z1) / 2), list = kindOf(room.name)[where];
      if (!list) continue;
      const n = where === 'top' ? 2 : p.kind === 'kcounter' ? 4 : where === 'counter' ? 3 : 2 + (rnd() < 0.5 ? 1 : 0), y = F + (p.h ?? 1);
      const used = [];
      for (let k = 0; k < n * 3 && used.length < n; k++) {
        const type = list[used.length % list.length], T = PROP_TYPES[type], m = Math.max(T.half[0], T.half[2]) + 0.06;
        if (x1 - x0 < 2 * m || z1 - z0 < 2 * m) continue;
        const x = x0 + m + rnd() * (x1 - x0 - 2 * m), z = z0 + m + rnd() * (z1 - z0 - 2 * m);
        if (used.some(([ux, uz, ur]) => Math.hypot(ux - x, uz - z) < ur + m)) continue;
        used.push([x, z, m]); spec(type, x, y, z);
      }
    }
    for (const p of (S.props ?? []).filter((q) => q.kind === 'fridge')) { const [x0, z0, x1, z1] = propBox(p); tones.push({ kind: 'fridge', pos: W((x0 + x1) / 2, F + 1, (z0 + z1) / 2) }); }
    // a kitchen counter's sink (kit/assemble.js KIT_SINK: its tap drips; its pipe under the counter sprays when shot)
    for (const p of (S.props ?? []).filter((q) => q.kind === 'kcounter')) {
      const [x0, z0, x1, z1] = propBox(p), wide = x1 - x0 >= z1 - z0, h = p.h ?? 0.9;
      const x = wide ? x0 + KIT_SINK.at : (x0 + x1) / 2, z = wide ? (z0 + z1) / 2 : z0 + KIT_SINK.at;
      const out = wide ? [0, (z0 + z1) / 2 > 0 ? -1 : 1] : [(x0 + x1) / 2 > 0 ? -1 : 1, 0]; // (its front: into the room)
      tones.push({ kind: 'drip', pos: W(x, F + h + 0.05, z) });
      sinks.push({ pos: W(x, F + h * 0.5, z), top: kit.y + F + h, out, box: [kit.x + x0, kit.y + F, kit.z + z0, kit.x + x1, kit.y + F + h, kit.z + z1] });
    }
    // the booths' padded seats and backs (stuffing bursts out where they're shot)
    for (const p of (S.props ?? []).filter((q) => q.kind === 'booth')) { const [x0, z0, x1, z1] = propBox(p); booths.push({ box: [kit.x + x0, kit.y + F, kit.z + z0, kit.x + x1, kit.y + F + (p.h ?? 1), kit.z + z1], hits: 0 }); }
    // on the floors: near the walls, clear of the doors, stairs, props and loot
    for (const room of [...(S.rooms ?? []), { ...(S.rest ?? { name: 'dining' }), box: [-inX, -inZ, inX, inZ], rest: true }]) {
      const list = kindOf(room.name).floor ?? [];
      for (const type of list) {
        const T = PROP_TYPES[type], r = Math.max(T.half[0], T.half[2]) + 0.05;
        for (let k = 0; k < 40; k++) {
          const [a0, b0, a1, b1] = room.box, side = Math.floor(rnd() * 4), t = rnd();
          const x = side < 2 ? a0 + r + 0.05 + t * (a1 - a0 - 2 * r - 0.1) : side === 2 ? a0 + r + 0.08 : a1 - r - 0.08;
          const z = side >= 2 ? b0 + r + 0.05 + t * (b1 - b0 - 2 * r - 0.1) : side === 0 ? b0 + r + 0.08 : b1 - r - 0.08;
          if (room.rest && (S.rooms ?? []).some((q) => x > q.box[0] - r && x < q.box[2] + r && z > q.box[1] - r && z < q.box[3] + r)) continue;
          if (!free(x, z, r)) continue;
          spec(type, x, F, z); break;
        }
      }
      // stools along a bar's counter, on its room side
      if (kindOf(room.name).stools) for (const p of (S.props ?? []).filter((q) => q.kind === 'counter')) {
        const [x0, z0, x1, z1] = propBox(p), wide = x1 - x0 > z1 - z0, side = wide ? (Math.abs(z0) > Math.abs(z1) ? 1 : -1) : (Math.abs(x0) > Math.abs(x1) ? 1 : -1);
        for (let u = 0.5; u < (wide ? x1 - x0 : z1 - z0) - 0.3; u += 0.85) {
          const x = wide ? x0 + u : side > 0 ? x1 + 0.4 : x0 - 0.4, z = wide ? (side > 0 ? z1 + 0.4 : z0 - 0.4) : z0 + u;
          if (free(x, z, 0.2)) spec('stool', x, F, z, 0);
        }
      }
    }
    // the chairs (seen only before: now moved about)
    for (const c of out.chairs.filter((q) => q.si === si)) { const T = PROP_TYPES.chair; items.push({ type: 'chair', half: T.half, mass: T.mass, mat: T.mat, hp: T.hp, pos: W(c.at[0], c.y + T.half[1] + 0.003, c.at[1]), yaw: -(c.rot * Math.PI) / 180, colour: pick(rnd, T.colours), data: {} }); }
    // on the walls: a picture or two in each room, a clock in the main one (clear of windows and doors)
    const openings = (out.openings ?? []).filter((o) => o.c.y > F && o.c.y < fl.ceil);
    const wallFree = (axis, c, u) => !openings.some((o) => (axis === 'z' ? Math.abs(o.c.z - c) < 0.5 && Math.abs(o.c.x - u) < o.w / 2 + 0.55 : Math.abs(o.c.x - c) < 0.5 && Math.abs(o.c.z - u) < o.w / 2 + 0.55))
      && !doorsHere.some(([dx, dz]) => Math.hypot((axis === 'z' ? u : c) - dx, (axis === 'z' ? c : u) - dz) < 1.2)
      && !(strip && (axis === 'z' ? u > strip[0] - 0.5 && u < strip[2] + 0.5 && c > strip[1] - 0.5 && c < strip[3] + 0.5 : c > strip[0] - 0.5 && c < strip[2] + 0.5 && u > strip[1] - 0.5 && u < strip[3] + 0.5))
      && !tall.some(([a, b, cc, d]) => (axis === 'z' ? u > a - 0.4 && u < cc + 0.4 && b < c + 0.7 && d > c - 0.7 : u > b - 0.4 && u < d + 0.4 && a < c + 0.7 && cc > c - 0.7)) // (shelving and fridges against the wall)
      && !items.some((it) => it.hung && Math.hypot(it.pos[0] - kit.x - (axis === 'z' ? u : c), it.pos[2] - kit.z - (axis === 'z' ? c : u)) < 1.2);
    const hangOn = (type, room, y) => {
      const [a0, b0, a1, b1] = room.box ?? [-inX, -inZ, inX, inZ];
      const walls = [['z', -inZ, 1, a0, a1], ['z', inZ, -1, a0, a1], ['x', -inX, 1, b0, b1], ['x', inX, -1, b0, b1]].filter(([ax, c]) => (ax === 'z' ? (c < 0 ? b0 <= -inZ + 0.01 : b1 >= inZ - 0.01) : (c < 0 ? a0 <= -inX + 0.01 : a1 >= inX - 0.01)));
      for (let k = 0; k < 30 && walls.length; k++) {
        const [axis, c, s, u0, u1] = pick(rnd, walls), u = u0 + 0.6 + rnd() * Math.max(0, u1 - u0 - 1.2);
        if (!wallFree(axis, c, u)) continue;
        const T = PROP_TYPES[type], d = c + s * (T.half[2] + 0.005), [x, z] = axis === 'z' ? [u, d] : [d, u];
        const yaw = axis === 'z' ? (s > 0 ? 0 : Math.PI) : (s > 0 ? Math.PI / 2 : -Math.PI / 2), nrm = axis === 'z' ? [0, 0, s] : [s, 0, 0];
        items.push({ type, half: T.half, mass: T.mass, mat: T.mat, pos: W(x, y, z), yaw, colour: pick(rnd, T.colours), hung: { normal: nrm }, data: {} });
        if (type === 'clock') tones.push({ kind: 'clock', pos: W(x, y, z), item: items.length - 1 });
        return;
      }
    };
    for (const room of [...(S.rooms ?? []), S.rest ?? {}]) if (room.name !== 'corridor') hangOn('picture', room, F + 1.55 + rnd() * 0.2);
    if (si === 0) { hangOn('clock', S.rest ?? {}, F + 2.1); hangOn('picture', S.rest ?? {}, F + 1.6); }
    // the lamps: warm, but a cold fluorescent white in kitchens, workshops and stores; one in each building flickers
    const hang = out.hang.filter((h) => h.si === si);
    const flick = hang.length ? Math.floor(rnd() * hang.length) : -1;
    hang.forEach((h, i) => lamps.push({ pos: W(h.x, h.y, h.z), ceil: kit.y + h.ceil, warm: !/kitchen|workshop|store|consulting/.test(h.room), flicker: si === 0 && i === flick }));
    // a ceiling fan in the main room: the point furthest from the lamps, clear of the stairs and the rooms
    if (si === 0) {
      let best = null, bd = 0;
      for (let x = -inX + 1.2; x < inX - 1.2; x += 0.4) for (let z = -inZ + 1.2; z < inZ - 1.2; z += 0.4) {
        if ((S.rooms ?? []).some((q) => x > q.box[0] - 0.8 && x < q.box[2] + 0.8 && z > q.box[1] - 0.8 && z < q.box[3] + 0.8)) continue;
        if (strip && x > strip[0] - 1 && x < strip[2] + 1 && z > strip[1] - 1 && z < strip[3] + 1) continue;
        const d = Math.min(...hang.map((h) => Math.hypot(h.x - x, h.z - z)), 9);
        if (d > bd) { bd = d; best = [x, z]; }
      }
      if (best && bd > 1.1) fans.push({ pos: W(best[0], fl.ceil - 0.32, best[1]), ceil: kit.y + fl.ceil });
    }
    // the partitions' doors: a leaf hinged at one jamb, swinging away from whoever comes through; a kitchen's
    // doorway hung with plastic strips instead
    for (const d of (out.doors ?? []).filter((q) => q.si === si && !q.locked)) {
      const w = d.u1 - d.u0, hinge = d.alongZ ? [d.c, d.u0] : [d.u0, d.c], along = d.alongZ ? [0, 1] : [1, 0], nrm = d.alongZ ? [1, 0] : [0, 1];
      doors.push({ kind: d.kitchen ? 'strips' : 'leaf', hinge: [kit.x + hinge[0], kit.z + hinge[1]], along, nrm, w, h: d.hh, y: kit.y + d.F });
    }
  });
  return { items, lamps, fans, doors, tones, sinks, booths };
}
