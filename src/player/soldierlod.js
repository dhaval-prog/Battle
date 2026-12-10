// The CPU soldiers' far detail: a lighter body, face and gun for a soldier more than a few metres away.
// Each heavy mesh (FROM triangles or more) gets a simplified triangle list for the same vertices
// (player/simplify.js, worked out once per model in a worker, player/simplify.worker.js, shared by every
// soldier wearing it), so the skin weights, the texture and the outline all stay as they are; only fewer
// triangles are drawn, for the picture, the outline and the shadow. Until a model's list is ready its
// soldiers keep the full detail.
//   detail(meshes of a soldier) -> { set(low) }: low true draws the light version (once it's ready).
import * as THREE from 'three';

// How much of a soldier is drawn and worked out, by its distance from the camera (m; the room is about 38 m
// across) and whether it is in view (main.js soldierDetail). Estimated, not measured on a phone.
export const DETAIL = {
  low: 7, // beyond: the light body, face and gun
  mid: 13, // beyond: animated every 2nd frame, without the fine touches (Character lite)
  far: 22, // beyond: every 3rd frame (out of view: every 4th)
  outline: 12, // beyond (or out of view): no cartoon outline
  shadow: 16, // only soldiers this near cast a shadow...
  shadows: 3, // ...and only the nearest this many
};
const FROM = 3000; // triangles: lighter meshes are left as they are
// The far version's triangles: 40% (at most 20 000). Fewer, and the skin under the trousers and the feet inside the
// boots begin to show through the coarser cloth (seen in side-by-side pictures, a few poses; 20% did).
export const LOW_TRIS = (n) => Math.round(Math.min(20000, Math.max(1500, n * 0.4)));

const lows = new WeakMap(); // full geometry -> its light version (BufferGeometry), or null while it's worked out / if it can't be
let worker = null, nextId = 0;
const jobs = new Map(); // job id -> full geometry
const queue = []; // geometries waiting for the worker (one job at a time keeps the phone's other cores free)
let busy = false;

function startWorker() {
  if (worker !== null) return worker;
  try {
    worker = new Worker(new URL('./simplify.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, out } }) => {
      const g = jobs.get(id); jobs.delete(id); busy = false;
      if (g && out) lows.set(g, lightCopy(g, out));
      next();
    };
    worker.onerror = (e) => { console.warn('soldier detail worker', e.message); worker = false; };
  } catch { worker = false; } // (no workers: every soldier stays at full detail)
  return worker;
}
function next() {
  if (busy || !worker || !queue.length) return;
  const g = queue.shift(), id = nextId++;
  const p = g.attributes.position, uv = g.attributes.uv, n = p.count;
  const pos = new Float32Array(n * 3), tex = uv ? new Float32Array(n * 2) : null;
  for (let i = 0; i < n; i++) { pos[i * 3] = p.getX(i); pos[i * 3 + 1] = p.getY(i); pos[i * 3 + 2] = p.getZ(i); if (tex) { tex[i * 2] = uv.getX(i); tex[i * 2 + 1] = uv.getY(i); } }
  const index = Uint32Array.from(g.index.array);
  jobs.set(id, g); busy = true;
  worker.postMessage({ id, pos, uv: tex, index, target: LOW_TRIS(index.length / 3) }, [pos.buffer, index.buffer, ...(tex ? [tex.buffer] : [])]);
}
// The light version: the same vertex buffers (shared on the graphics card too), a shorter triangle list.
function lightCopy(g, idx) {
  const l = new THREE.BufferGeometry();
  for (const k in g.attributes) l.setAttribute(k, g.attributes[k]);
  l.morphAttributes = g.morphAttributes; l.morphTargetsRelative = g.morphTargetsRelative;
  l.setIndex(new THREE.BufferAttribute(g.attributes.position.count < 65536 ? Uint16Array.from(idx) : idx, 1));
  if (!g.boundingSphere) g.computeBoundingSphere();
  l.boundingSphere = g.boundingSphere.clone();
  if (g.boundingBox) l.boundingBox = g.boundingBox.clone();
  l.userData.lowOf = g;
  return l;
}
// Is this mesh worth a light version? (indexed, one material, heavy)
// (Not one with see-through parts, such as the face's beard and lashes: thin cards come apart.)
const heavy = (o) => o.isMesh && o.geometry.index && o.geometry.groups.length <= 1 && o.geometry.index.count / 3 >= FROM &&
  ![].concat(o.material).some((m) => m.transparent || m.alphaTest > 0 || m.alphaToCoverage);
function want(g) {
  if (lows.has(g)) return;
  lows.set(g, null);
  if (!startWorker()) return;
  queue.push(g);
  next();
}

export function detail(root) {
  const meshes = [];
  const ok = new Set();
  root.traverse((o) => { if (!o.userData.outline && heavy(o)) ok.add(o.geometry); });
  root.traverse((o) => { if (ok.has(o.geometry)) { meshes.push({ o, full: o.geometry }); want(o.geometry); } }); // (a cartoon outline with its mesh)
  let state = null; // 'full' or 'low' once fully shown
  return {
    get low() { return state === 'low'; },
    // Called every frame: nothing to do once the state holds. Asked for low before a model's light version is
    // ready, it shows what it can and tries again next frame.
    set(on) {
      const key = on ? 'low' : 'full';
      if (state === key) return;
      let done = true;
      for (const m of meshes) {
        const l = on ? lows.get(m.full) : null;
        if (on && !l) done = false;
        const g = l ?? m.full;
        if (m.o.geometry !== g) m.o.geometry = g;
      }
      state = done ? key : null;
    },
  };
}
