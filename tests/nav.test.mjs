import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NavGrid, NAV } from '../src/ai/navgrid.js';

// A little world on paper: '#' a wall, '.' the field (height 0), digits a floor that high (in metres / 4).
function world(rows) {
  const nz = rows.length, nx = rows[0].length;
  const g = new NavGrid({ x0: 0, z0: 0, nx, nz, cell: 1 });
  const sample = (x, z, from) => {
    const ch = rows[Math.floor(z)][Math.floor(x)];
    if (ch === '#') return NaN;
    const y = ch === '.' ? 0 : Number(ch) / 4;
    return y - from > NAV.up ? NaN : y; // (a ledge too high: its side stops the body)
  };
  for (const _ of g.build(sample, { chunk: 7 })); // (all the frames at once)
  return g;
}
const len = (pts, sx, sz) => { let l = 0, x = sx, z = sz; for (const [a, b] of pts) { l += Math.hypot(a - x, b - z); x = a; z = b; } return l; };

test('nav: a straight way across the open is one leg', () => {
  const g = world(['..........', '..........', '..........']);
  const p = g.findPath(0.5, 1.5, 9.5, 1.5);
  assert.deepEqual(p.map(([x, z]) => [x, z]), [[9.5, 1.5]]);
});

test('nav: round a wall, not through it, and through the gap', () => {
  const g = world([
    '..........',
    '..........',
    '#####.####',
    '..........',
    '..........',
  ]);
  const p = g.findPath(1.5, 0.5, 1.5, 4.5);
  assert.ok(p, 'a way');
  // It goes through the gap at x 5..6, row 2.
  assert.ok(p.some(([x, z]) => x > 4.9 && x < 6.1 && z > 1.4 && z < 3.6), JSON.stringify(p));
  for (const [x, z] of p) assert.ok(g.walkable(g.at(x, z)));
  // Each leg is clear (so a soldier walking straight between the points doesn't meet the wall).
  let prev = g.at(1.5, 0.5);
  for (const [x, z] of p) { const i = g.at(x, z); assert.ok(g.clear(prev, i), `leg to ${x},${z}`); prev = i; }
  assert.ok(len(p, 1.5, 0.5) < 11, 'not far round');
});

test('nav: no way into a closed room; the nearest spot outside instead', () => {
  const g = world([
    '.......',
    '.#####.',
    '.#...#.',
    '.#####.',
    '.......',
  ]);
  assert.equal(g.walkable(g.at(3.5, 2.5)), false, 'not reached by the fill');
  const p = g.findPath(0.5, 0.5, 3.5, 2.5);
  const [x, z] = p[p.length - 1];
  assert.ok(Math.hypot(x - 3.5, z - 2.5) <= 2.1, `ends beside it: ${x},${z}`);
});

test('nav: steps up a little at a time, not up a ledge; drops down', () => {
  // A raised floor (height 1 m) along the top, reached only by the stairs on the right (0.25 m steps).
  const g = world([
    '4444444444',
    '4444444444',
    '.........3',
    '.........2',
    '.........1',
    '..........',
  ]);
  const up = g.findPath(1.5, 4.5, 1.5, 0.5, 0, 1);
  assert.ok(up, 'a way up');
  assert.ok(up.some(([x]) => x > 8.9), 'by the stairs: ' + JSON.stringify(up));
  const down = g.findPath(1.5, 0.5, 1.5, 4.5, 1, 0);
  assert.ok(down && len(down, 1.5, 0.5) < 5, 'straight down off the edge: ' + JSON.stringify(down));
});

test('nav: keeps off walls where it can, no corners cut', () => {
  const g = world([
    '...........',
    '...........',
    '...#####...',
    '...........',
    '...........',
  ]);
  const p = g.findPath(1.5, 2.5, 9.5, 2.5);
  // No leg cuts through the wall's corner cells.
  let prev = g.at(1.5, 2.5);
  for (const [x, z] of p) { assert.ok(g.clear(prev, g.at(x, z))); prev = g.at(x, z); }
  assert.ok(g.near[g.at(3.5, 1.5)] === 1 && g.near[g.at(3.5, 0.5)] === 0);
});

test('nav: the build yields along the way (spread over frames)', () => {
  const g = new NavGrid({ x0: 0, z0: 0, nx: 40, nz: 40, cell: 1 });
  let yields = 0;
  for (const _ of g.build(() => 0, { chunk: 100 })) yields++;
  assert.ok(yields >= 10 && g.ready);
});

// Line of sight on paper: from the shooter's cell to (x, z), blocked by '#' cells, and by 'L' (a low wall)
// only below 1.2 m.
function sightOn(rows, sx, sz) {
  return (x, y, z) => {
    const n = Math.ceil(Math.hypot(x - sx, z - sz) * 4);
    for (let k = 1; k < n; k++) {
      const t = k / n, ch = rows[Math.floor(sz + (z - sz) * t)][Math.floor(sx + (x - sx) * t)];
      if (ch === '#' || (ch === 'L' && y < 1.2)) return true;
    }
    return false;
  };
}

test('cover: the nearest spot behind something, not towards the shooter', () => {
  const rows = [
    '..............',
    '..............',
    '.....###......',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
    '..............',
  ];
  const g = world(rows);
  // The shooter at the bottom (6.5, 9.5); the soldier out in the open at (3.5, 4.5).
  const hidden = sightOn(rows, 6.5, 9.5);
  const c = g.findCover(3.5, 4.5, 6.5, 9.5, hidden, { maxR: 8, minD: 3, stride: 1 });
  assert.ok(c, 'found');
  assert.ok(c.z < 2, `behind the wall (above it on the paper): ${c.x},${c.z}`);
  assert.ok(hidden(c.x, c.y + 1, c.z));
  assert.equal(c.low, false, 'a tall wall');
});

test('cover: a low wall is cover to peek over; none at all in the open', () => {
  const rows = [
    '............',
    '............',
    '....LLLL....',
    '............',
    '............',
    '............',
    '............',
  ];
  const g = world(rows);
  const c = g.findCover(5.5, 4.5, 5.5, 6.5, sightOn(rows, 5.5, 6.5), { maxR: 6, minD: 2, stride: 1 });
  assert.ok(c && c.low, JSON.stringify(c));
  const open = world(['........', '........', '........', '........']);
  assert.equal(open.findCover(2.5, 1.5, 6.5, 2.5, sightOn(['........', '........', '........', '........'], 6.5, 2.5), { maxR: 4, minD: 1, stride: 1 }), null);
});

test('nav: a goal in a part that cannot be reached: the nearest reachable spot, found at once', () => {
  // The right half is walled off (no gap): a goal there ends beside the wall, on this side.
  const rows = ['.....#.....', '.....#.....', '.....#.....', '.....#.....'];
  const g = new NavGrid({ x0: 0, z0: 0, nx: 11, nz: 4, cell: 1 });
  for (const _ of g.build((x, z) => (rows[Math.floor(z)][Math.floor(x)] === '#' ? NaN : 0), { seeds: [[0.5, 0.5, 0], [10.5, 0.5, 0]] }));
  assert.notEqual(g.region[g.at(0.5, 0.5)], g.region[g.at(10.5, 0.5)]);
  const p = g.findPath(0.5, 1.5, 7.5, 1.5);
  const [x] = p[p.length - 1];
  assert.ok(x < 5, `stays on its side: ${x}`);
});

test('nav: a door broken open: the room behind it reopens, and a way leads in', () => {
  const rows = [
    '..........',
    '..........',
    '####D#####',
    '#........#',
    '##########',
  ];
  let open = false;
  const nz = rows.length, nx = rows[0].length;
  const g = new NavGrid({ x0: 0, z0: 0, nx, nz, cell: 1 });
  const sample = (x, z) => { const ch = rows[Math.floor(z)][Math.floor(x)]; return ch === '#' || (ch === 'D' && !open) ? NaN : 0; };
  for (const _ of g.build(sample, { chunk: 7 }));
  const end = (q) => q?.at(-1);
  assert.ok(!(end(g.findPath(0.5, 0.5, 6.5, 3.5))?.[1] > 3), 'shut: no way in (only as near as it gets)');
  open = true;
  assert.ok(g.reopen(4, 2, 5, 3, sample) >= 9, 'the door and the room behind it');
  const p = g.findPath(0.5, 0.5, 6.5, 3.5);
  assert.ok(end(p)?.[1] > 3, 'a way in now');
  assert.equal(g.reopen(4, 2, 5, 3, sample), 0, 'nothing more to open');
});
