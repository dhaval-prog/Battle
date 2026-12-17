// The look's own meshes (player/look.js dressUp): hair, headwear, glasses, a face cover, a watch, dog tags, a
// shirt's collar and rolled cuffs. All made here in code, small (each under about 2,000 triangles), built on the
// model's rest pose (cm: x to its left, y up, z forward) round what's measured off the model, then fixed to a bone
// (moved into that bone's own frame: its bind inverse x the mesh's bind matrix), so they go where it goes.
//
// The hair is strands: ribbons of hair-textured cards (a texture made once in code: fine strands, soft at the
// ends), each grown from a point on the scalp and combed over the head's shape the style's way, falling free below
// the ears; a cap of the same colour under them, so no scalp shows between. They sway: the further along a strand,
// the more it follows a spring that lags the head (moveHair), and a little wave when running.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ---- measuring the head ----------------------------------------------------------------------------------------
export function skull(body) {
  const P = body.geometry.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (v.y > 165 && Math.abs(v.x) < 16) b.expandByPoint(v); }
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  return { c, rx: s.x / 2, ry: b.max.y - c.y, rz: s.z / 2, top: b.max.y };
}
// The point on the head's shell (the skull's ellipsoid, pushed out by lift cm) in direction d (a unit vector).
const shell = (S, d, lift = 0) => new THREE.Vector3(S.c.x + d.x * (S.rx + lift), S.c.y + d.y * (S.ry + lift), S.c.z - 0.6 + d.z * (S.rz + lift));
// Its outward direction at a point (from the middle, the ellipsoid's own scale taken out).
const outward = (S, p) => new THREE.Vector3((p.x - S.c.x) / S.rx, (p.y - S.c.y) / S.ry, (p.z - S.c.z + 0.6) / S.rz).normalize();
// Bone frame: a rest-pose geometry moved into a bone's own space.
export function toBone(geo, body, bone) {
  const i = body.skeleton.bones.indexOf(bone);
  geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(body.skeleton.boneInverses[i], body.bindMatrix));
  return geo;
}

// ---- the hair's texture and materials ----------------------------------------------------------------------------
let strandTex = null;
function hairTexture() {
  if (strandTex) return strandTex;
  const w = 128, h = 256, cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  // Fine strands, each its own brightness (alpha), most going the whole way, some stopping short.
  for (let i = 0; i < 150; i++) {
    const x = Math.random() * w, len = h * (0.55 + Math.random() * 0.45), a = 0.55 + Math.random() * 0.45;
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, `rgba(255,255,255,${a})`); grad.addColorStop(0.8, `rgba(255,255,255,${a * 0.85})`); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = grad; g.lineWidth = 1 + Math.random() * 1.6;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (Math.random() - 0.5) * 6, len * 0.4, x + (Math.random() - 0.5) * 8, len * 0.7, x + (Math.random() - 0.5) * 10, len); g.stroke();
  }
  strandTex = new THREE.CanvasTexture(cv);
  strandTex.wrapS = THREE.RepeatWrapping;
  strandTex.colorSpace = THREE.NoColorSpace;
  return strandTex;
}
// Each soldier's hair has its own materials (its sway is its own); they all share one compiled shader.
export function hairMaterials() {
  const U = { uSway: { value: new THREE.Vector3() }, uWave: { value: new THREE.Vector3() }, uT: { value: 0 } };
  const sway = (m) => {
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = 'uniform vec3 uSway, uWave; uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float k = uv.y * uv.y; transformed += uSway * k + uWave * k * sin(uT * 9.0 + position.y * 0.4 + position.x * 0.3); }`);
    };
    m.customProgramCacheKey = () => 'look-hair';
    return m;
  };
  const strands = sway(new THREE.MeshStandardMaterial({ alphaMap: hairTexture(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.5, metalness: 0 }));
  strands.alphaToCoverage = true;
  const cap = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  const solid = sway(new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide }));
  return {
    U, strands, cap, solid,
    color(hex) { const c = new THREE.Color(hex); strands.color.copy(c); solid.color.copy(c).multiplyScalar(0.9); cap.color.copy(c).multiplyScalar(0.7); },
  };
}

// ---- strands ----------------------------------------------------------------------------------------------------
// One strand: a ribbon along a path (points), w cm wide tapering to tip x w at the end; uv.y along it (0 at the
// root: it doesn't sway), uv.x across (a random band of the texture).
function ribbon(points, w, tip, out) {
  const n = points.length, u0 = Math.random();
  for (let i = 0; i < n; i++) {
    const p = points[i], q = points[Math.min(n - 1, i + 1)], o = points[Math.max(0, i - 1)];
    const along = new THREE.Vector3().subVectors(q, o).normalize();
    const side = new THREE.Vector3().crossVectors(along, out(p)).normalize();
    const t = i / (n - 1), half = (w * (1 - (1 - tip) * t)) / 2;
    ribbon.pos.push(p.x - side.x * half, p.y - side.y * half, p.z - side.z * half, p.x + side.x * half, p.y + side.y * half, p.z + side.z * half);
    const nn = out(p);
    ribbon.nor.push(nn.x, nn.y, nn.z, nn.x, nn.y, nn.z);
    ribbon.uv.push(u0, t, u0 + 0.35, t);
    if (i < n - 1) { const b = ribbon.count + i * 2; ribbon.idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  ribbon.count += n * 2;
}
function ribbonStart() { ribbon.pos = []; ribbon.nor = []; ribbon.uv = []; ribbon.idx = []; ribbon.count = 0; }
function ribbonGeo() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(ribbon.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(ribbon.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(ribbon.uv, 2));
  g.setIndex(ribbon.idx);
  return g;
}
// Points spread evenly over the head's shell where hair grows: the top and back, not the face or under the ears.
function scalpRoots(S, n, { front = 0.5, low = -0.15, back = -0.6 } = {}) {
  const out = [], golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n * 3 && out.length < n; i++) {
    const y = 1 - (i / (n * 3 - 1)) * 1.6, r = Math.sqrt(Math.max(0, 1 - y * y)), th = i * golden;
    const d = new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r);
    if (d.y < back) continue;
    if (d.y < low && d.z > -0.35) continue; // (under the ears' tops, only the back of the head)
    if (d.z > front && d.y < 0.55) continue; // (the forehead)
    out.push(d);
  }
  return out;
}
// A strand combed over the head: from root direction d, steps of `step` cm along comb(p) held on the shell
// (lifted by lift), until it reaches fall (y) and then hangs down free to drop cm below it, or runs out of len.
function comb(S, d, comb, { len, lift = 0.6, steps = 6, fall = -Infinity, drop = 0, back = 0 }) {
  const pts = [shell(S, d, lift * 0.4)];
  let p = pts[0].clone(), left = len;
  const step = len / steps;
  for (let i = 0; i < steps && left > 0; i++) {
    let dir = comb(p).clone();
    if (p.y <= fall) dir.set(0, -1, -back).normalize(); // (hanging free)
    const n = outward(S, p);
    if (p.y > fall) dir.addScaledVector(n, -dir.dot(n)).normalize(); // (along the head)
    p = p.clone().addScaledVector(dir, step);
    const o = outward(S, p), onShell = shell(S, o, lift);
    if (p.y > fall || p.distanceTo(S.c) < onShell.distanceTo(S.c)) p.copy(onShell); // (never inside the head)
    pts.push(p); left -= step;
  }
  if (drop > 0) { const last = pts[pts.length - 1]; for (let k = 1; k <= 3; k++) pts.push(new THREE.Vector3(last.x, last.y - (drop * k) / 3, last.z - back * k)); }
  return pts;
}
// A dome over the top of the head, the scalp's shape pushed out by lift, down to `low` (in shell units, -1..1),
// at the front stopping at the hairline.
function dome(S, lift, low = -0.15, hairline = 0.42, segs = 24) {
  const geo = new THREE.SphereGeometry(1, segs, 14, 0, Math.PI * 2, 0, Math.acos(low));
  const P = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    // (the face side: up to the hairline)
    if (v.z > 0.2) v.y = Math.max(v.y, THREE.MathUtils.lerp(low, hairline, THREE.MathUtils.smoothstep(v.z, 0.2, 0.75)));
    const p = shell(S, v.normalize(), lift);
    P.setXYZ(i, p.x, p.y, p.z);
  }
  geo.computeVertexNormals();
  geo.deleteAttribute('uv');
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.count * 2), 2)); // (uv.y 0: no sway)
  return geo;
}

// The hairstyles: { strands, cap, solid } geometries (any may be null), rest pose.
export function hairGeometry(kind, S) {
  ribbonStart();
  const out = (p) => outward(S, p);
  let cap = null, solid = null;
  const side = (sign) => (p) => new THREE.Vector3(sign, -0.15, -0.25).normalize();
  if (kind === 'buzz') cap = dome(S, 0.3, -0.2);
  else if (kind === 'crew') { // a side part: swept across from a parting over the left eye, and back
    cap = dome(S, 0.25, -0.15);
    const part = S.c.x + S.rx * 0.38;
    for (const d of scalpRoots(S, 110, { low: -0.1 })) {
      const p = shell(S, d), s = p.x > part ? 1 : -1;
      ribbon(comb(S, d, side(s), { len: s > 0 ? 4.5 : 7.5, lift: 0.75, steps: 5 }), 1.7, 0.45, out);
    }
  } else if (kind === 'long') {
    cap = dome(S, 0.25, -0.35);
    for (const d of scalpRoots(S, 120, { low: -0.3 })) {
      const toBack = (p) => new THREE.Vector3((p.x - S.c.x) * 0.06, -0.55, -1).normalize();
      ribbon(comb(S, d, toBack, { len: 16, lift: 0.7, steps: 7, fall: S.c.y - 2, drop: 9 + Math.random() * 4, back: 0.25 }), 2.0, 0.35, out);
    }
  } else if (kind === 'ponytail') {
    cap = dome(S, 0.25, -0.3);
    const G = new THREE.Vector3(S.c.x, S.c.y + 1.5, S.c.z - S.rz - 0.8);
    for (const d of scalpRoots(S, 100, { low: -0.3 })) ribbon(comb(S, d, (p) => G.clone().sub(p).normalize(), { len: 14, lift: 0.65, steps: 6 }), 1.6, 0.6, out);
    for (let i = 0; i < 26; i++) { // (the tail)
      const a = Math.random() * Math.PI * 2, r = Math.random() * 1.1;
      const s = G.clone().add(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, -0.5));
      const pts = [s];
      for (let k = 1; k <= 6; k++) pts.push(s.clone().add(new THREE.Vector3(Math.cos(a) * r * 0.6 * k * 0.3, -2.6 * k, -1.2 * Math.sqrt(k))));
      ribbon(pts, 1.5, 0.25, () => new THREE.Vector3(Math.cos(a), 0, Math.sin(a) * 0.5 - 0.5).normalize());
    }
    const band = new THREE.TorusGeometry(1.2, 0.45, 6, 12); band.translate(G.x, G.y, G.z - 0.6);
    solid = band.toNonIndexed(); solid.deleteAttribute('uv'); solid.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(solid.attributes.position.count * 2), 2));
  } else if (kind === 'mohawk') { // shaved sides, a crest of stiff strands standing up and back
    for (let i = 0; i < 70; i++) {
      const a = -0.95 + (i / 69) * 2.15, x = (Math.random() - 0.5) * 3.6;
      const d = new THREE.Vector3(x / S.rx, Math.cos(a), Math.sin(a)).normalize();
      const root = shell(S, d, 0), n = outward(S, root), up = n.clone().add(new THREE.Vector3(0, 0.25, -0.45)).normalize();
      const len = 5.5 + 3 * Math.cos(a * 0.8) + Math.random();
      const pts = []; for (let k = 0; k <= 4; k++) pts.push(root.clone().addScaledVector(up, (len * k) / 4).add(new THREE.Vector3(0, 0, -0.15 * k * k)));
      ribbon(pts, 2.0, 0.2, () => new THREE.Vector3(1, 0, 0));
    }
    cap = dome(S, 0.15, 0.1, 0.42, 16);
    shaveCapToStrip(cap, S, 2.4);
  } else if (kind === 'spiky') {
    cap = dome(S, 0.3, -0.15);
    const parts = [];
    for (const d of scalpRoots(S, 30, { low: 0.1, front: 0.62 })) {
      const root = shell(S, d, 0.2), n = outward(S, root).add(new THREE.Vector3(0, 0.55, 0.1)).normalize();
      const h = 3.5 + Math.random() * 2.5, g = new THREE.ConeGeometry(1.25, h, 5, 1, true);
      g.translate(0, h / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n)); g.translate(root.x, root.y, root.z);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0, (g.attributes.position.getY(i) - root.y) > 0.5 ? 0.6 : 0);
      parts.push(g.toNonIndexed());
    }
    solid = merge(parts);
  } else if (kind === 'afro') {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4), 1e-4), P = g.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const bump = 1 + 0.07 * Math.sin(v.x * 13) * Math.sin(v.y * 11) * Math.sin(v.z * 12) + 0.04 * Math.sin(v.x * 31 + v.y * 27);
      P.setXYZ(i, S.c.x + v.x * (S.rx + 6) * bump, S.c.y + 1 + v.y * (S.ry + 5) * bump, S.c.z - 1.5 + v.z * (S.rz + 5) * bump);
    }
    const keep = [], I = g.index.array;
    for (let t = 0; t < I.length; t += 3) {
      let front = 0, low = 0, under = 0;
      for (let k = 0; k < 3; k++) {
        const y = P.getY(I[t + k]), z = P.getZ(I[t + k]);
        if (z > S.c.z + S.rz * 0.2 && y < S.top - 3) front++;
        if (y < S.c.y - 3 && z > S.c.z - S.rz * 0.3) low++;
        if (y < S.c.y - 10) under++;
      }
      if (front < 2 && low < 3 && under < 3) keep.push(I[t], I[t + 1], I[t + 2]);
    }
    g.setIndex(keep); g.computeVertexNormals();
    g.deleteAttribute('uv'); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.count * 2), 2));
    solid = g;
  } else if (kind === 'dreads') {
    cap = dome(S, 0.3, -0.3);
    const parts = [];
    for (const d of scalpRoots(S, 34, { low: -0.3, front: 0.45 })) {
      const toBack = (p) => new THREE.Vector3((p.x - S.c.x) * 0.05, -0.5, -1).normalize();
      const pts = comb(S, d, toBack, { len: 12, lift: 0.9, steps: 4, fall: S.c.y - 1, drop: 10 + Math.random() * 6, back: 0.3 });
      const curve = new THREE.CatmullRomCurve3(pts);
      const t = new THREE.TubeGeometry(curve, 7, 0.55, 4, false);
      const uv = t.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0, Math.min(1, uv.getX(i) * 1.3));
      parts.push(t.toNonIndexed());
    }
    solid = merge(parts);
  }
  const strands = ribbon.pos.length ? ribbonGeo() : null;
  return { strands, cap, solid };
}
function shaveCapToStrip(cap, S, half) { // (the mohawk's cap: only a strip down the middle)
  const P = cap.attributes.position, idx = [], I = cap.index.array;
  for (let t = 0; t < I.length; t += 3) if ([0, 1, 2].every((k) => Math.abs(P.getX(I[t + k]) - S.c.x) < half)) idx.push(I[t], I[t + 1], I[t + 2]);
  cap.setIndex(idx);
}
function merge(list) {
  let n = 0;
  for (const g of list) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of list) {
    pos.set(g.attributes.position.array, o * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

// ---- headwear ---------------------------------------------------------------------------------------------------
export function headwearGeometry(kind, S) {
  const parts = [];
  if (kind === 'cap') {
    parts.push(dome(S, 1.0, 0.05, 0.25, 22).toNonIndexed());
    const brim = new THREE.CylinderGeometry(S.rx + 1.6, S.rx + 1.6, 0.35, 20, 1, false, -Math.PI * 0.42, Math.PI * 0.84);
    brim.scale(1, 1, 1.15); brim.rotateX(-0.12); brim.translate(S.c.x, S.c.y + S.ry * 0.22, S.c.z + 1.2);
    parts.push(brim.toNonIndexed());
    const button = new THREE.SphereGeometry(0.7, 8, 6); button.translate(S.c.x, S.top + 1.6, S.c.z - 0.6); parts.push(button.toNonIndexed());
  } else if (kind === 'beanie') {
    const d = dome(S, 1.3, -0.12, 0.38, 22), P = d.attributes.position;
    for (let i = 0; i < P.count; i++) if (P.getY(i) > S.top - 2) P.setY(i, P.getY(i) + (P.getY(i) - (S.top - 2)) * 0.35); // (a little point)
    d.computeVertexNormals(); parts.push(d.toNonIndexed());
    const cuff = new THREE.CylinderGeometry(1, 1, 3.2, 24, 1, true);
    cuff.scale(S.rx + 1.2, 1, S.rz + 1.2); cuff.rotateX(-0.26); cuff.translate(S.c.x, S.c.y + S.ry * 0.16, S.c.z - 0.6); // (tilted: over the brows, low at the back)
    parts.push(cuff.toNonIndexed());
  } else if (kind === 'bandana') {
    parts.push(dome(S, 0.6, 0.12, 0.42, 22).toNonIndexed());
    const knot = new THREE.SphereGeometry(1.2, 8, 6); knot.scale(1, 0.8, 0.8); knot.translate(S.c.x, S.c.y + 1, S.c.z - S.rz - 1.2); parts.push(knot.toNonIndexed());
    for (const s of [-1, 1]) { const t = new THREE.BoxGeometry(1.6, 6, 0.3); t.translate(0, -3, 0); t.rotateZ(s * 0.35); t.translate(S.c.x + s * 0.8, S.c.y + 0.6, S.c.z - S.rz - 1.4); parts.push(t.toNonIndexed()); }
  } else if (kind === 'headband') {
    const b = new THREE.CylinderGeometry(1, 1, 2.2, 28, 1, true);
    b.scale(S.rx + 0.7, 1, S.rz + 0.7); b.translate(S.c.x, S.c.y + S.ry * 0.3, S.c.z - 0.6);
    parts.push(b.toNonIndexed());
  }
  if (!parts.length) return null;
  for (const p of parts) if (p.attributes.uv) p.deleteAttribute('uv');
  return merge(parts);
}

// ---- glasses (head), watch (left forearm), dog tags and the shirt's collar (chest), rolled cuffs (each arm) ----
export function glassesGeometry(S) {
  const lens = [], frame = [], z = 10.6, y = 172.5, hx = S.c.x;
  for (const s of [-1, 1]) {
    const sh = new THREE.Shape(), w = 3.7, h = 2.5, r = 0.9;
    sh.moveTo(-w / 2 + r, -h / 2); sh.lineTo(w / 2 - r, -h / 2); sh.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); sh.lineTo(w / 2, h / 2 - r);
    sh.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); sh.lineTo(-w / 2 + r, h / 2); sh.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); sh.lineTo(-w / 2, -h / 2 + r); sh.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    const g = new THREE.ShapeGeometry(sh, 4); g.rotateY(s * -0.12); g.translate(hx + s * 3.4, y, z); lens.push(g.toNonIndexed());
    // (the arm: from the lens's outer corner back to over the ear, hugging the side of the head)
    const a = new THREE.Vector3(hx + s * 5.2, y + 0.4, z - 0.2), b = new THREE.Vector3(hx + s * (S.rx + 0.3), y + 0.2, z - 11);
    const temple = new THREE.BoxGeometry(0.3, 0.45, a.distanceTo(b)); temple.lookAt(new THREE.Vector3().subVectors(b, a));
    temple.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); frame.push(temple.toNonIndexed());
    const rim = new THREE.TorusGeometry(1.95, 0.18, 4, 14); rim.scale(1, 0.68, 1); rim.rotateY(s * -0.12); rim.translate(hx + s * 3.4, y, z + 0.05); frame.push(rim.toNonIndexed());
  }
  const bridge = new THREE.BoxGeometry(2.6, 0.35, 0.35); bridge.translate(hx, y + 0.7, z + 0.1); frame.push(bridge.toNonIndexed());
  for (const p of [...lens, ...frame]) if (p.attributes.uv) p.deleteAttribute('uv');
  return { lens: merge(lens), frame: merge(frame) };
}
export function watchGeometry() {
  const strap = new THREE.CylinderGeometry(1, 1, 1.7, 18, 1, true); strap.rotateZ(Math.PI / 2); strap.scale(1, 2.75, 3.55); strap.translate(69, 148.1, -2.2);
  const face = new THREE.CylinderGeometry(1.45, 1.45, 0.7, 16); face.translate(69, 151.0, -2.2);
  const glass = new THREE.CylinderGeometry(1.15, 1.15, 0.1, 16); glass.translate(69, 151.4, -2.2);
  for (const p of [strap, face, glass]) p.deleteAttribute('uv');
  return { strap: strap.toNonIndexed(), face: merge([face.toNonIndexed()]), glass: glass.toNonIndexed() };
}
export function tagsGeometry() {
  const pts = [];
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2, f = Math.max(0, Math.cos(a));
    pts.push(new THREE.Vector3(1.2 + Math.sin(a) * (9.4 - 1.6 * f), 151 - 9.5 * f * f, -2.2 + Math.cos(a) * 11.2));
  }
  const chain = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 48, 0.22, 4, true); chain.deleteAttribute('uv');
  const parts = [chain.toNonIndexed()];
  for (const [dx, dy, rz] of [[-0.6, 0, 0.12], [0.7, -0.6, -0.1]]) {
    const t = new THREE.BoxGeometry(2.0, 3.0, 0.2); t.deleteAttribute('uv'); t.rotateZ(rz); t.rotateX(-0.25); t.translate(1.2 + dx, 139.6 + dy, 9.6 + dx * 0.1); parts.push(t.toNonIndexed());
  }
  return merge(parts);
}
export function collarGeometry() { // (a shirt's collar: standing round the back of the neck, folded points at the front)
  const parts = [];
  const band = new THREE.CylinderGeometry(1, 1.06, 3.2, 26, 1, true, Math.PI * 0.18, Math.PI * 1.64); band.scale(9.3, 1, 8.8); band.translate(1.2, 152.6, -2.6);
  parts.push(band.toNonIndexed());
  for (const s of [-1, 1]) {
    const p = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(1.2 + s * 2.2, 152.5, 6.0), new THREE.Vector3(1.2 + s * 6.8, 153.5, 4.0), new THREE.Vector3(1.2 + s * 3.0, 148.0, 7.6)]);
    p.computeVertexNormals(); parts.push(p);
  }
  for (const p of parts) if (p.attributes.uv) p.deleteAttribute('uv');
  return merge(parts);
}
// A roll of cloth round one arm at x (cm out from the middle, its sign the side), ry x rz round.
export function cuffGeometry(x, y, z, ry, rz) {
  const g = new THREE.TorusGeometry(1, 0.32, 6, 18); g.rotateY(Math.PI / 2); g.scale(1.6, ry, rz); g.translate(x, y, z); g.deleteAttribute('uv');
  return g.toNonIndexed();
}

// ---- the face cover: the face's own triangles, a little out from it, skinned to the same bones ------------------
// kind 'mask': the lower face (nose down); 'balaclava': the whole head but a slot for the eyes.
export function faceCover(face, kind, S) {
  const g = face.geometry, P = g.attributes.position, N = g.attributes.normal, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, I = g.index.array;
  const hx = S.c.x, map = new Map(), pos = [], nor = [], si = [], sw = [], idx = [];
  const inside = (i) => {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (y < 151.5) return false;
    if (kind === 'mask') return y < 169.4 && z > -2.5;
    return !(z > 3 && y > 169.6 && y < 175.4 && Math.abs(x - hx) < 7.8);
  };
  for (let t = 0; t < I.length; t += 3) {
    if (![0, 1, 2].every((k) => inside(I[t + k]))) continue;
    for (let k = 0; k < 3; k++) {
      const i = I[t + k];
      if (!map.has(i)) {
        map.set(i, pos.length / 3);
        const y = P.getY(i), push = kind === 'mask' ? 0.35 : y > 175 ? 0.9 : 0.45;
        const nx = N.getX(i), ny = N.getY(i), nz = N.getZ(i);
        pos.push(P.getX(i) + nx * push, y + ny * push, P.getZ(i) + nz * push); nor.push(nx, ny, nz);
        for (let q = 0; q < 4; q++) { si.push(SI.getComponent(i, q)); sw.push(SW.getComponent(i, q)); }
      }
      idx.push(map.get(i));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  out.setIndex(idx);
  return out;
}
