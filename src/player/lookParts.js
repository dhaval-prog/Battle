// The look's own meshes (player/look.js dressUp): headwear, glasses, a face cover, a watch and dog tags. All made
// here in code, small (each under about 2,000 triangles), built on the model's rest pose (cm: x to its left, y up,
// z forward) round what's measured off the model, then fixed to a bone (moved into that bone's own frame: its bind
// inverse x the mesh's bind matrix), so they go where it goes. (The cyborg's own hair stays as it is.)
import * as THREE from 'three';

// ---- measuring the head ----------------------------------------------------------------------------------------
export function skull(body) {
  const P = body.geometry.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (v.y > 165 && Math.abs(v.x) < 16) b.expandByPoint(v); }
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  return { c, rx: s.x / 2, ry: b.max.y - c.y, rz: s.z / 2, top: b.max.y };
}
// The point on the head's shell (the skull's ellipsoid, pushed out by lift cm) in direction d (a unit vector).
const shell = (S, d, lift = 0) => new THREE.Vector3(S.c.x + d.x * (S.rx + lift), S.c.y + d.y * (S.ry + lift), S.c.z - 0.6 + d.z * (S.rz + lift));
// Bone frame: a rest-pose geometry moved into a bone's own space.
export function toBone(geo, body, bone) {
  const i = body.skeleton.bones.indexOf(bone);
  geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(body.skeleton.boneInverses[i], body.bindMatrix));
  return geo;
}

// A cap over the head, lift cm off it, down to low (the face side only up to the hairline): the headwear's crown.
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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.count * 2), 2));
  return geo;
}

// The hairstyles: { strands, cap, solid } geometries (any may be null), rest pose.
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

// ---- glasses (head), watch (left forearm), dog tags (chest) --------------------------------------------------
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
