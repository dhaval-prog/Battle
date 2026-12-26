// The soldiers' walking grid (ai/navgrid.js) worked out off the main thread: the world's live collision triangles
// come in once, a Solids is made of them here, the same build() runs to the end, and the grid's arrays go back.
// On a phone the build used to take up to NAV_BUDGET.play ms of every frame until it was done (a minute or more on
// a slow device); here it costs the game's frames nothing. (main.js falls back to the old way if this fails.)
import { Solids } from '../world/solids.js';
import { NavGrid, solidsSampler } from './navgrid.js';

self.onmessage = ({ data }) => {
  const t0 = performance.now();
  try {
    const { pos, see, furn, grid, seeds } = data;
    const solids = new Solids();
    solids.addTriangles(pos, see, furn);
    const nav = new NavGrid(grid);
    const it = nav.build(solidsSampler(solids), { seeds, chunk: 1e9 });
    let r; do r = it.next(); while (!r.done);
    const { h, state, near, region } = nav;
    self.postMessage({ ok: true, h, state, near, region, ms: performance.now() - t0, cells: r.value }, [h.buffer, state.buffer, near.buffer, region.buffer]);
  } catch (e) {
    self.postMessage({ ok: false, error: String(e?.stack || e) });
  }
};
