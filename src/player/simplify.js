// A mesh simplifier for the CPU soldiers' far detail (player/soldierlod.js): the JavaScript twin of
// tools/simplify/simplify.cpp. Quadric-error edge collapse (Garland & Heckbert 1997) on the mesh welded by
// position, so texture seams move as one and never crack open. Half-edge collapses: a point moves onto a
// neighbouring point, and each of its texture-coordinate copies ("wedges") goes to the neighbour's wedge it
// shares a face with. Unlike the C++ tool (trees seen far off), a copy with no such wedge on the neighbour
// isn't sent to the nearest one in the texture: the collapse is refused, as it would drag another part of the
// texture across the faces round it (a point on a seam only moves along that seam). So every vertex left is one of the original vertices, where it was: the
// result is only a new, shorter triangle list for the same vertices, and a skinned mesh keeps its skin weights,
// texture coordinates and normals as they are. Open edges (true borders) are guarded; collapses that would flip
// a face are refused.
//   simplify(pos (Float32Array, xyz per vertex), uv (Float32Array, uv per vertex, or null), index (Uint32Array),
//            target triangles, { guard, seam }) -> Uint32Array: the new triangle list (original vertex ids).

class Heap { // a binary min-heap on cost
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(e) {
    const a = this.a; a.push(e);
    let i = a.length - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p].c <= e.c) break; a[i] = a[p]; i = p; }
    a[i] = e;
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      let i = 0; const n = a.length;
      for (;;) {
        let m = 2 * i + 1; if (m >= n) break;
        if (m + 1 < n && a[m + 1].c < a[m].c) m++;
        if (a[m].c >= last.c) break;
        a[i] = a[m]; i = m;
      }
      a[i] = last;
    }
    return top;
  }
}

export function simplify(pos, uv, index, target, { guard = 1, seam = 0.05 } = {}) {
  const nv = pos.length / 3, nf = index.length / 3;
  if (nf <= target) return Uint32Array.from(index);
  // Scaled to 1 tall (the C++ tool's input is), so the seam weight means the same on every model.
  let lo = Infinity, hi = -Infinity;
  for (let i = 1; i < pos.length; i += 3) { if (pos[i] < lo) lo = pos[i]; if (pos[i] > hi) hi = pos[i]; }
  const k = 1 / (hi - lo || 1);
  // Weld by position: cls[v] is the point a vertex (wedge) belongs to.
  const cls = new Uint32Array(nv), bits = new Uint32Array(pos.buffer, pos.byteOffset, pos.length);
  const m = new Map(); let nc = 0;
  for (let v = 0; v < nv; v++) {
    const key = bits[v * 3] + ',' + bits[v * 3 + 1] + ',' + bits[v * 3 + 2];
    const c = m.get(key);
    if (c === undefined) { m.set(key, nc); cls[v] = nc++; } else cls[v] = c;
  }
  const CP = new Float64Array(nc * 3), wedges = Array.from({ length: nc }, () => []);
  for (let v = 0; v < nv; v++) { const c = cls[v]; CP[c * 3] = pos[v * 3] * k; CP[c * 3 + 1] = pos[v * 3 + 1] * k; CP[c * 3 + 2] = pos[v * 3 + 2] * k; wedges[c].push(v); }
  const W = Uint32Array.from(index), alive = new Uint8Array(nf).fill(1), cf = Array.from({ length: nc }, () => []);
  const q = new Float64Array(nc * 10);
  const addPlane = (x, a, b, c, d, w) => {
    const o = x * 10;
    q[o] += w * a * a; q[o + 1] += w * a * b; q[o + 2] += w * a * c; q[o + 3] += w * a * d; q[o + 4] += w * b * b;
    q[o + 5] += w * b * c; q[o + 6] += w * b * d; q[o + 7] += w * c * c; q[o + 8] += w * c * d; q[o + 9] += w * d * d;
  };
  for (let t = 0; t < nf; t++) {
    const a = cls[W[t * 3]], b = cls[W[t * 3 + 1]], c = cls[W[t * 3 + 2]];
    if (a === b || b === c || a === c) { alive[t] = 0; continue; }
    const ux = CP[b * 3] - CP[a * 3], uy = CP[b * 3 + 1] - CP[a * 3 + 1], uz = CP[b * 3 + 2] - CP[a * 3 + 2];
    const wx = CP[c * 3] - CP[a * 3], wy = CP[c * 3 + 1] - CP[a * 3 + 1], wz = CP[c * 3 + 2] - CP[a * 3 + 2];
    let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-20) { cf[a].push(t); cf[b].push(t); cf[c].push(t); continue; }
    nx /= l; ny /= l; nz /= l;
    const d = -(nx * CP[a * 3] + ny * CP[a * 3 + 1] + nz * CP[a * 3 + 2]);
    for (const x of [a, b, c]) { addPlane(x, nx, ny, nz, d, l * 0.5); cf[x].push(t); }
  }
  // Open edges of the welded mesh (true borders): a guard plane through the edge, upright to its face.
  const ekey = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
  if (guard > 0) {
    const cnt = new Map();
    for (let t = 0; t < nf; t++) if (alive[t]) for (let j = 0; j < 3; j++) { const e = ekey(cls[W[t * 3 + j]], cls[W[t * 3 + (j + 1) % 3]]); cnt.set(e, (cnt.get(e) ?? 0) + 1); }
    for (let t = 0; t < nf; t++) if (alive[t]) for (let j = 0; j < 3; j++) {
      const a = cls[W[t * 3 + j]], b = cls[W[t * 3 + (j + 1) % 3]], c = cls[W[t * 3 + (j + 2) % 3]];
      if (cnt.get(ekey(a, b)) !== 1) continue;
      const ex = CP[b * 3] - CP[a * 3], ey = CP[b * 3 + 1] - CP[a * 3 + 1], ez = CP[b * 3 + 2] - CP[a * 3 + 2];
      const wx = CP[c * 3] - CP[a * 3], wy = CP[c * 3 + 1] - CP[a * 3 + 1], wz = CP[c * 3 + 2] - CP[a * 3 + 2];
      const fx = ey * wz - ez * wy, fy = ez * wx - ex * wz, fz = ex * wy - ey * wx;
      let gx = ey * fz - ez * fy, gy = ez * fx - ex * fz, gz = ex * fy - ey * fx;
      const gl = Math.hypot(gx, gy, gz); if (gl < 1e-20) continue;
      gx /= gl; gy /= gl; gz /= gl;
      const d = -(gx * CP[a * 3] + gy * CP[a * 3 + 1] + gz * CP[a * 3 + 2]), w = guard * (ex * ex + ey * ey + ez * ez);
      addPlane(a, gx, gy, gz, d, w); addPlane(b, gx, gy, gz, d, w);
    }
  }
  const rep = new Uint32Array(nc); for (let i = 0; i < nc; i++) rep[i] = i;
  const find = (c) => { while (rep[c] !== c) c = rep[c] = rep[rep[c]]; return c; };
  const stamp = new Uint32Array(nc);
  const heap = new Heap();
  // Moving a point on a texture seam (several wedges) costs extra, by the square of the move: seams move last.
  const cost = (a, b) => {
    const oa = a * 10, ob = b * 10, x = CP[b * 3], y = CP[b * 3 + 1], z = CP[b * 3 + 2];
    const s = (i) => q[oa + i] + q[ob + i];
    let c = s(0) * x * x + 2 * s(1) * x * y + 2 * s(2) * x * z + 2 * s(3) * x + s(4) * y * y + 2 * s(5) * y * z + 2 * s(6) * y + s(7) * z * z + 2 * s(8) * z + s(9);
    if (wedges[a].length > 1) { const dx = CP[a * 3] - x, dy = CP[a * 3 + 1] - y, dz = CP[a * 3 + 2] - z; c += seam * (dx * dx + dy * dy + dz * dz); }
    return c;
  };
  const push = (a, b) => {
    const c1 = cost(a, b), c2 = cost(b, a);
    heap.push(c1 <= c2 ? { c: c1, from: a, to: b, sf: stamp[a], st: stamp[b] } : { c: c2, from: b, to: a, sf: stamp[b], st: stamp[a] });
  };
  for (let t = 0; t < nf; t++) if (alive[t]) for (let j = 0; j < 3; j++) { const a = cls[W[t * 3 + j]], b = cls[W[t * 3 + (j + 1) % 3]]; if (a < b) push(a, b); }
  let live = 0; for (let t = 0; t < nf; t++) live += alive[t];
  const pc = (t, j) => find(cls[W[t * 3 + j]]);
  const n0 = [0, 0, 0], n1 = [0, 0, 0];
  const normal = (t, from, to, n) => {
    const p = [0, 0, 0];
    for (let j = 0; j < 3; j++) { let c = pc(t, j); if (c === from) c = to; p[j] = c * 3; }
    const ux = CP[p[1]] - CP[p[0]], uy = CP[p[1] + 1] - CP[p[0] + 1], uz = CP[p[1] + 2] - CP[p[0] + 2];
    const wx = CP[p[2]] - CP[p[0]], wy = CP[p[2] + 1] - CP[p[0] + 1], wz = CP[p[2] + 2] - CP[p[0] + 2];
    n[0] = uy * wz - uz * wy; n[1] = uz * wx - ux * wz; n[2] = ux * wy - uy * wx;
    const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-24) return false;
    n[0] /= l; n[1] /= l; n[2] /= l; return true;
  };
  while (live > target && heap.size) {
    const e = heap.pop(), a = e.from, b = e.to;
    if (a === b || find(a) !== a || find(b) !== b || stamp[a] !== e.sf || stamp[b] !== e.st) continue;
    let ok = true;
    for (const t of cf[a]) {
      if (!alive[t]) continue;
      let hasB = false; for (let j = 0; j < 3; j++) if (pc(t, j) === b) hasB = true;
      if (hasB) continue;
      if (!normal(t, -1, -1, n0)) continue;
      if (!normal(t, a, b, n1)) { ok = false; break; }
      if (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2] < 0.2) { ok = false; break; }
    }
    if (!ok) continue;
    // a's wedges -> b's: the one sharing a face with it, else the nearest in texture coordinates
    const wmap = new Map();
    for (const t of cf[a]) {
      if (!alive[t]) continue;
      let ka = -1, kb = -1;
      for (let j = 0; j < 3; j++) { const c = pc(t, j); if (c === a) ka = j; else if (c === b) kb = j; }
      if (ka >= 0 && kb >= 0 && !wmap.has(W[t * 3 + ka])) wmap.set(W[t * 3 + ka], W[t * 3 + kb]);
    }
    for (const wa of wedges[a]) if (!wmap.has(wa)) {
      let best = Infinity, bw = wedges[b][0];
      if (uv) for (const wb of wedges[b]) { const du = uv[wa * 2] - uv[wb * 2], dv = uv[wa * 2 + 1] - uv[wb * 2 + 1], d = du * du + dv * dv; if (d < best) { best = d; bw = wb; } }
      if (uv && best > 1e-10) { ok = false; break; } // (strict: no copy of b at the same place in the texture)
      wmap.set(wa, bw);
    }
    if (!ok) continue;
    rep[a] = b; for (let i = 0; i < 10; i++) q[b * 10 + i] += q[a * 10 + i]; stamp[b]++;
    for (const t of cf[a]) {
      if (!alive[t]) continue;
      for (let j = 0; j < 3; j++) { const w = wmap.get(W[t * 3 + j]); if (w !== undefined && pc(t, j) === b) W[t * 3 + j] = w; }
      const x = pc(t, 0), y = pc(t, 1), z = pc(t, 2);
      if (x === y || y === z || x === z) { alive[t] = 0; live--; } else cf[b].push(t);
    }
    cf[a] = []; wedges[a] = [];
    if (cf[b].length > 48) cf[b] = [...new Set(cf[b].filter((t) => alive[t]))].sort((x, y) => x - y);
    const nb = new Set();
    for (const t of cf[b]) if (alive[t]) for (let j = 0; j < 3; j++) { const c = pc(t, j); if (c !== b) nb.add(c); }
    for (const c of nb) push(b, c);
  }
  // Out: the faces left, by their (original) wedges.
  const out = new Uint32Array(live * 3); let o = 0;
  for (let t = 0; t < nf; t++) if (alive[t]) { out[o++] = W[t * 3]; out[o++] = W[t * 3 + 1]; out[o++] = W[t * 3 + 2]; }
  return out;
}
