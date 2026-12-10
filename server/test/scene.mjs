// A small made-up map for the tests: a wall across z = -10 (x -5..5, 3 m high), a grille across z = -5, a pane
// of glass across z = -7, a low wall (1.5 m) across z = -15, a platform 3 m up (x 10..14, z -2..2) and a climb path (6 m up) at x = 20.
import { packMap } from '../../src/net/mapdata.js';
import { MapCollision } from '../src/map.js';

const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
const across = (z, x0, x1, h) => quad([x0, 0, z], [x1, 0, z], [x1, h, z], [x0, h, z]);
export function scene() {
  const pos = [
    ...across(-10, -5, 5, 3), // wall
    ...across(-5, -5, 5, 3), // grille
    ...across(-7, -5, 5, 3), // glass
    ...quad([10, 3, -2], [14, 3, -2], [14, 3, 2], [10, 3, 2]), // platform
    ...across(-15, -5, 5, 1.5), // a low wall
  ];
  const see = [0, 0, 1, 1, 2, 2, 0, 0, 0, 0];
  const paths = [{ y0: 0, top: 6, over: 0, stand: { x: 20, y: 0, z: 0 }, via: [{ x: 20, y: 6.5, z: 0.5 }], exit: { x: 20, y: 6, z: 1 } }];
  return new MapCollision(packMap({ pos, see, paths }));
}
