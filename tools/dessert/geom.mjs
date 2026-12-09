// 2D helpers for the Dessert masterplan tools (metres, X east, Y north).

// A rotated rectangle's corners: middle [cx, cy], rot (degrees CCW), w along its X, d along its Y.
export function rectAt([cx, cy], rot, w, d) {
  const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [cx + u * c - v * s, cy + u * s + v * c]);
}

// Separating axes: the smallest push [dx, dy] that moves A off B (null if they don't overlap).
export function mtv(A, B) {
  let best = null, min = Infinity;
  for (const poly of [A, B]) for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
    let nx = y0 - y1, ny = x1 - x0;
    const l = Math.hypot(nx, ny); nx /= l; ny /= l;
    const pr = (Q) => Q.map(([x, y]) => x * nx + y * ny);
    const a = pr(A), b = pr(B);
    const aMin = Math.min(...a), aMax = Math.max(...a), bMin = Math.min(...b), bMax = Math.max(...b);
    const o = Math.min(aMax, bMax) - Math.max(aMin, bMin);
    if (o <= 0) return null;
    if (o < min) {
      min = o;
      const sgn = (aMin + aMax) / 2 < (bMin + bMax) / 2 ? -1 : 1;
      best = [nx * o * sgn, ny * o * sgn];
    }
  }
  return best;
}
export const overlapDepth = (A, B) => { const m = mtv(A, B); return m ? Math.hypot(...m) : 0; };

export function closestOnSeg([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
  return [ax + t * dx, ay + t * dy];
}
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function insidePoly([x, y], poly) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}

// How far a polyline (its centre line) comes inside a polygon's edge: the nearest distance between them, 0 if
// they cross or the line runs inside. Returns { d, at: [point on the line], on: [point on the polygon] }.
export function lineToPoly(pts, poly) {
  let best = { d: Infinity };
  const segs = [];
  for (let k = 0; k + 1 < pts.length; k++) segs.push([pts[k], pts[k + 1]]);
  const edges = poly.map((p, i) => [p, poly[(i + 1) % poly.length]]);
  const cr = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (const [a, b] of segs) {
    for (const [c, e] of edges) {
      if (cr(a, b, c) * cr(a, b, e) < 0 && cr(c, e, a) * cr(c, e, b) < 0) return { d: 0, at: closestOnSeg(centroid(poly), a, b), on: centroid(poly) };
      for (const [p, s0, s1, onLine] of [[a, c, e, false], [b, c, e, false], [c, a, b, true], [e, a, b, true]]) {
        const q = closestOnSeg(p, s0, s1), dd = dist(p, q);
        if (dd < best.d) best = onLine ? { d: dd, at: q, on: p } : { d: dd, at: p, on: q };
      }
    }
    if (insidePoly(a, poly)) return { d: 0, at: a, on: centroid(poly) };
  }
  return best;
}
export const centroid = (poly) => [poly.reduce((s, p) => s + p[0], 0) / poly.length, poly.reduce((s, p) => s + p[1], 0) / poly.length];
export const polyArea = (poly) => Math.abs(poly.reduce((s, [x, y], i) => { const [x2, y2] = poly[(i + 1) % poly.length]; return s + x * y2 - x2 * y; }, 0)) / 2;
