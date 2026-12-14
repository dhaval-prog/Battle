// What a hole blown in the furniture shows of its insides (fx/blastMarks.js makes the hole): only to be seen,
// none of it is in the way (the collision is the hollow's wall, Solids.carve).
//  - the hollow's wall: a sofa's foam (yellowish, full of pores), a board's chipboard (pressed chips) or the
//    TV's plastic,
//    sooty and dark at the opening and paler further in, in uneven patches (scorched by the blast);
//  - round the opening: the cover's edge (a band of the sofa's fabric, or the board's chipboard) and, torn,
//    flaps of fabric hanging in, or splinters of the board (shards of plastic) bent the way the blast went:
//    in on the side it hit, peeled out on a board's far side;
//  - in a sofa: two broken frame slats across the top of the hollow and a few springs poking out of the back;
//  - embers glowing on the wall for a few seconds, flickering and dying away.
//  - rips running out over the face from the opening: tears in the cover, cracks in a board.
//   wallMesh(wall, h, kind) / rim(h, kind, color, floorAt) / rips(h, kind, rayAt) / innards(h) / embers(wall, h)
//   -> Object3D; h: world/blastHole.js findHole's; kind: 'fabric', 'wood' or 'plastic'; wall: Solids.carve's.
import * as THREE from 'three';

// A seeded random (the same pieces for the same blast, here and for whoever else sees it).
export function seeded(seed) {
  let s = Math.floor(Math.abs(seed) * 1e6) % 2147483646 + 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

const tex = {};
function canvasTexture(key, draw) {
  if (tex[key]) return tex[key];
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  draw(c.getContext('2d'), S, seeded(key.length * 7.3));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return (tex[key] = t);
}
// Foam: pale yellow, soft blotches, lots of small dark pores.
// Foam: pale yellow, torn into soft lumps (light tops, shaded hollows), a fine grain of pores.
const foam = () => canvasTexture('foam', (g, S, rnd) => {
  g.fillStyle = '#d8c48a'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * S, y = rnd() * S, r = 6 + rnd() * 18, gr = g.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
    gr.addColorStop(0, 'rgba(240,228,180,0.22)'); gr.addColorStop(0.7, 'rgba(205,185,125,0.08)'); gr.addColorStop(1, 'rgba(150,125,75,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  }
  for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(130,105,60,${0.12 + rnd() * 0.2})`; g.fillRect(rnd() * S, rnd() * S, 1, 1); }
});
// Chipboard: tan, crowded with lighter and darker flat chips.
const board = () => canvasTexture('board', (g, S, rnd) => {
  g.fillStyle = '#b4935f'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) {
    const v = rnd(), c = v < 0.33 ? '140,108,62' : v < 0.66 ? '205,178,128' : '170,138,90';
    g.fillStyle = `rgba(${c},0.8)`;
    g.save(); g.translate(rnd() * S, rnd() * S); g.rotate(rnd() * 3.14); g.fillRect(0, 0, 2 + rnd() * 7, 1 + rnd() * 3); g.restore();
  }
});
export const insideColor = { fabric: new THREE.Color(0.85, 0.78, 0.55), wood: new THREE.Color(0.66, 0.52, 0.32), plastic: new THREE.Color(0.16, 0.16, 0.17) }; // (crumbs, splinters, shards)

const mats = {};
function mat(kind) {
  return (mats[kind] ??= new THREE.MeshStandardMaterial({ map: kind === 'wood' ? board() : kind === 'fabric' ? foam() : null, color: kind === 'plastic' ? 0x3c3e42 : 0xffffff, vertexColors: true, roughness: kind === 'plastic' ? 0.6 : 1, side: THREE.DoubleSide }));
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), _v = new THREE.Vector3();

// The hollow's wall: its texture laid on from the side each triangle faces most (it has no UVs of its own),
// darkened with soot by how near the opening it is, in patches.
export function wallMesh(wall, h, kind) {
  const n = wall.length / 3, uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
  const rnd = seeded(h.seed * 3.1), R = h.r * 1.8, S = 0.6; // (texture: 0.6 m across)
  for (let i = 0; i < n; i += 3) {
    _a.fromArray(wall, i * 3); _b.fromArray(wall, i * 3 + 3); _c.fromArray(wall, i * 3 + 6);
    _n.subVectors(_b, _a).cross(_v.subVectors(_c, _a));
    const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
    for (let k = 0; k < 3; k++) {
      const q = k === 0 ? _a : k === 1 ? _b : _c, j = i + k;
      if (ax >= ay && ax >= az) uv.set([q.z / S, q.y / S], j * 2);
      else if (ay >= az) uv.set([q.x / S, q.z / S], j * 2);
      else uv.set([q.x / S, q.y / S], j * 2);
      // How far in from the face: sooty at the opening, paler deeper in; uneven.
      const deep = Math.min(1, Math.max(0, _v.subVectors(q, h.p).dot(h.n) / -R));
      const patch = 0.5 + 0.5 * Math.sin(q.x * 3.1 + h.seed) * Math.cos(q.y * 2.7 - q.z * 1.9);
      const s = Math.min(0.92, 0.08 + deep * 0.9 * (0.6 + 0.4 * patch) + (rnd() - 0.5) * 0.08);
      col.set([0.1 + 0.9 * s, 0.07 + 0.93 * s * s, 0.05 + 0.95 * s * s], j * 3); // (towards black-brown)
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(wall, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, mat(kind));
  m.receiveShadow = true;
  return m;
}

// The opening's edge, as far round as it goes above the floor: how far out from p it is that way (u, v: the
// face's own two ways along it): where the hollow (centre c, its lumps) meets the face, a little further.
function basis(n) {
  const e1 = Math.abs(n.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(n).normalize() : new THREE.Vector3(1, 0, 0).cross(n).normalize();
  return [e1, n.clone().cross(e1).normalize()];
}
// fp, fn: a face's point and outward normal (the face the blast met, or the far side of a board).
function edgeAt(h, d, extra = 1.05, fp = h.p, fn = h.n) {
  const b = _v.subVectors(fp, h.c).dot(fn); // (the middle this far out from the face: below 0, behind it)
  let R = h.r;
  for (let i = 0; i < 3; i++) {
    const rho = Math.sqrt(Math.max(0.01, R * R - b * b));
    _a.copy(d).multiplyScalar(rho).addScaledVector(fn, b);
    R = h.r * h.bump(_a.x, _a.z, _a.y) * extra;
  }
  return Math.sqrt(Math.max(0.01, R * R - b * b));
}

// The cover's edge round the opening and what's torn off it: fabric flaps hanging in, or splinters (of the
// board, or shards of the TV's plastic) bent the way the blast went: on the side it hit, into the hole; on a
// board's far side, out and away (the back breaks away, peeling open).
export function rim(h, kind, color, floorAt) {
  const g = new THREE.Group(), rnd = seeded(h.seed * 5.7), N = 40, small = Math.min(1.3, h.r / 1.9), hard = kind !== 'fabric';
  const through = h.kind === 'through', T = through ? 2 * _v.subVectors(h.p, h.c).dot(h.n) : 0;
  const lipMat = new THREE.MeshStandardMaterial({ color: hard ? insideColor[kind] : color.clone().multiplyScalar(0.55), map: kind === 'wood' ? board() : null, roughness: 1, side: THREE.DoubleSide });
  const bitMat = hard ? new THREE.MeshStandardMaterial({ color: insideColor[kind].clone().multiplyScalar(0.9), roughness: 1, side: THREE.DoubleSide }) : lipMat;
  const faces = [{ fp: h.p, fn: h.n, exit: false }];
  if (through) faces.push({ fp: h.p.clone().addScaledVector(h.n, -T), fn: h.n.clone().negate(), exit: true });
  const down = new THREE.Vector3(0, -1, 0), pos = [], bits = [];
  for (const { fp, fn, exit } of faces) {
    const [e1, e2] = basis(fn), ring = [];
    const lipD = through ? T / 2 : hard ? 0.05 : 0.07; // (how deep the edge shows)
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, d = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
      const q = fp.clone().addScaledVector(d, edgeAt(h, d, 1.05, fp, fn));
      const fl = floorAt(q.x + fn.x * 0.5, q.z + fn.z * 0.5, q.y + 2);
      ring.push({ q, d, ok: q.y > fl + 0.02 });
    }
    // The band: from the face in to lipD, facing the middle.
    for (let i = 0; i < N; i++) {
      const A = ring[i], B = ring[i + 1];
      if (!A.ok || !B.ok) continue;
      const a0 = A.q.clone().addScaledVector(fn, 0.004), b0 = B.q.clone().addScaledVector(fn, 0.004);
      const a1 = A.q.clone().addScaledVector(fn, -lipD), b1 = B.q.clone().addScaledVector(fn, -lipD);
      pos.push(...a0.toArray(), ...b0.toArray(), ...b1.toArray(), ...a0.toArray(), ...b1.toArray(), ...a1.toArray());
    }
    if (!hard) {
      // Flaps: a tongue of the cover from the edge, folded in and drooping, in two bends.
      for (let i = 0; i < N; i += 2 + Math.floor(rnd() * 3)) {
        const A = ring[i], B = ring[Math.min(N, i + 1 + Math.floor(rnd() * 2))];
        if (!A.ok || !B.ok || rnd() < 0.25) continue;
        const len = (0.12 + rnd() * 0.3) * small, mid = A.q.clone().lerp(B.q, 0.5);
        const inward = mid.clone().sub(fp).normalize().negate();
        const way1 = inward.clone().multiplyScalar(0.6).addScaledVector(fn, -0.5).addScaledVector(down, 0.3).normalize();
        const way2 = way1.clone().addScaledVector(down, 0.9).normalize();
        const m1 = mid.clone().addScaledVector(way1, len * 0.55), tip = m1.clone().addScaledVector(way2, len * 0.5).addScaledVector(inward.clone().cross(fn), (rnd() - 0.5) * 0.08);
        const a1 = A.q.clone().lerp(m1, 0.5), b1 = B.q.clone().lerp(m1, 0.5);
        bits.push(A.q, B.q, b1, A.q, b1, a1, a1, b1, tip);
      }
      continue;
    }
    // Splinters: long thin wedges from the edge, bent the way the blast went (-h.n): into the hole on the
    // side it hit, peeled out and away on the far side.
    for (let i = 0; i < N; i++) {
      const A = ring[i];
      if (!A.ok || rnd() < (exit ? 0.3 : 0.5)) continue;
      const len = (0.08 + rnd() * (exit ? 0.45 : 0.3)) * small, w = (kind === 'plastic' ? 0.03 : 0.015) + rnd() * 0.035;
      const side = A.d.clone().cross(fn).normalize().multiplyScalar(w);
      const way = h.n.clone().multiplyScalar(-(0.6 + rnd() * 0.3)).addScaledVector(A.d, exit ? 0.5 + rnd() * 0.4 : -0.2 - rnd() * 0.3).normalize();
      const base = A.q.clone().addScaledVector(fn, -rnd() * lipD), tip = base.clone().addScaledVector(way, len);
      bits.push(base.clone().sub(side), base.clone().add(side), tip, base.clone().add(side), base.clone().addScaledVector(fn, -0.02), tip);
    }
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const uv = []; for (let i = 0; i < pos.length / 3; i++) uv.push(pos[i * 3] + pos[i * 3 + 2], pos[i * 3 + 1] * 4);
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, lipMat));
  }
  if (bits.length) {
    const geo = new THREE.BufferGeometry().setFromPoints(bits);
    geo.computeVertexNormals();
    g.add(new THREE.Mesh(geo, bitMat));
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Rips running out from the opening over the face: in a sofa's cover, ragged tears 0.3 to 1 m long, gaping
// near the hole and closing to nothing; in a board or the TV's plastic, thinner cracks. Each laid on the
// surface (rayAt(from, dir): how far to it, or Infinity) a little off it, zigzagging.
const ripMat = new THREE.MeshBasicMaterial({ color: 0x0c0907, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
export function rips(h, kind, rayAt) {
  const rnd = seeded(h.seed * 4.4), [e1, e2] = basis(h.n), pts = [], hard = kind !== 'fabric';
  const n = h.kind === 'dent' ? 3 + Math.floor(rnd() * 2) : hard ? 8 + Math.floor(rnd() * 4) : 6 + Math.floor(rnd() * 3);
  const back = h.n.clone().negate(), o = new THREE.Vector3();
  const onFace = (q) => { o.copy(q).addScaledVector(h.n, 0.5); const t = rayAt(o, back); return t < 1 ? o.addScaledVector(back, t - 0.012).clone() : null; };
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.6, d = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    const len = (hard ? 0.2 + rnd() * 0.5 : 0.3 + rnd() * 0.7) * Math.min(1.3, h.r / 1.5), w0 = hard ? 0.012 + rnd() * 0.012 : 0.04 + rnd() * 0.04, steps = 7;
    let q = h.p.clone().addScaledVector(d, edgeAt(h, d, 1.0) * 0.98), dir = d.clone(), prev = null;
    for (let i = 0; i <= steps; i++) {
      const w = w0 * (1 - i / steps), side = dir.clone().cross(h.n).normalize().multiplyScalar(w);
      const L = onFace(q.clone().add(side)), R = onFace(q.clone().sub(side));
      if (!L || !R) break;
      if (prev) pts.push(prev[0], prev[1], R, prev[0], R, L);
      prev = [L, R];
      dir.addScaledVector(dir.clone().cross(h.n), (rnd() - 0.5) * 1.1).normalize(); // (zigzag)
      q.addScaledVector(dir, len / steps);
    }
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const m = new THREE.Mesh(geo, ripMat);
  m.renderOrder = 2;
  return m;
}

// In a sofa: its frame, two slats broken across the top of the hollow, and springs out of the back.
export function innards(h) {
  const g = new THREE.Group(), rnd = seeded(h.seed * 9.1), R = h.r;
  const up = new THREE.Vector3(0, 1, 0), side = up.clone().cross(h.n).normalize();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 }), steel = new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.4, metalness: 0.8 });
  for (const s of [1, -1]) {
    const y = R * (0.6 + rnd() * 0.12), L = R * (0.4 + rnd() * 0.2);
    const back = -R * (0.1 + rnd() * 0.3), q = Math.sqrt(Math.max(0, R * R - y * y - back * back)); // (where the wall is that way)
    const dir = side.clone().multiplyScalar(s * q).addScaledVector(up, y).addScaledVector(h.n, back), out = h.bump(dir.x, dir.z, dir.y);
    const from = h.c.clone().addScaledVector(side, s * q * out + s * 0.08).addScaledVector(up, y).addScaledVector(h.n, back);
    const way = side.clone().multiplyScalar(-s).addScaledVector(up, -0.25 - rnd() * 0.2).normalize();
    const geo = new THREE.BoxGeometry(L, 0.06, 0.1);
    // The broken end: its far corners pulled in, ragged.
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) p.setX(i, p.getX(i) - rnd() * 0.12);
    geo.translate(L / 2, 0, 0);
    const m = new THREE.Mesh(geo, wood);
    m.position.copy(from);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), way);
    g.add(m);
  }
  for (let i = 0; i < 3; i++) {
    // (from just inside the back wall: where the hollow reaches that way, its lumps and all)
    const dir = h.n.clone().negate().addScaledVector(side, (i - 1) * 0.42 + (rnd() - 0.5) * 0.15).addScaledVector(up, 0.25 + rnd() * 0.3).normalize();
    const base = h.c.clone().addScaledVector(dir, R * h.bump(dir.x, dir.z, dir.y) + 0.06);
    const way = h.n.clone().addScaledVector(up, -0.2 - rnd() * 0.4).addScaledVector(side, (rnd() - 0.5) * 0.6).normalize();
    const turns = 4 + Math.floor(rnd() * 2), len = 0.4 + rnd() * 0.2, rad = 0.06;
    const pts = [];
    for (let k = 0; k <= turns * 12; k++) { const a = (k / 12) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * rad, (k / (turns * 12)) * len, Math.sin(a) * rad)); }
    const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 12, 0.01, 5), steel);
    m.position.copy(base);
    m.quaternion.setFromUnitVectors(up, way);
    g.add(m);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Embers: glowing specks on the wall near the opening, flickering and dying away (update: age in s).
export function embers(wall, h) {
  const rnd = seeded(h.seed * 2.3), pts = [], n = wall.length / 9;
  for (let k = 0; k < 40 && n; k++) {
    const i = Math.floor(rnd() * n) * 9;
    _a.fromArray(wall, i); _b.fromArray(wall, i + 3); _c.fromArray(wall, i + 6);
    _v.copy(_a).add(_b).add(_c).multiplyScalar(1 / 3);
    if (_n.subVectors(_v, h.p).dot(h.n) < -h.r * 1.2) continue; // (only near the opening: where it burnt)
    _v.lerp(h.c, 0.015);
    pts.push(_v.x, _v.y, _v.z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const m = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xff7a24, size: 0.05, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.userData.life = 9;
  m.userData.update = (age) => { const f = Math.max(0, 1 - age / m.userData.life); m.material.opacity = f * (0.7 + 0.3 * Math.sin(age * 23) * Math.sin(age * 7.7)); m.material.size = 0.03 + 0.03 * f; return f > 0; };
  return m;
}
