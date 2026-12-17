// The cyborg made your own (the home screen's Customize panel; the CPU soldiers get one at random): a human arm
// in place of the robot one, a hairstyle and its colour, a top and a bottom, each in a colour.
//
//  - humanArm(root): the robot arm (the model's left) taken out and the right arm, mirrored, put in its place:
//    the same skin, tattoos and hand, skinned to the left arm's bones. Done once to a loaded model (the copies
//    made from it share the change).
//  - dressUp(root, look) -> { set(look) }: the clothes and the hair's colour are painted in the body's shader by
//    where each point is on the model's rest pose (a T-pose, in cm: x to its left, y up, z forward), so they stay
//    put as it moves; the hairstyles other than the model's own are meshes on the head's bone, with the model's
//    hair shaved under them. set(look) changes it all at once (no new shader: uniforms, and the hair's mesh).
//
// look: { hair, hairColor, top, topColor, bottom, bottomColor } (keys of HAIRS / TOPS / BOTTOMS, colours '#rrggbb').
import * as THREE from 'three';
import { deinterleaveGeometry, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const HAIRS = [
  { key: 'own', name: 'Undercut' }, { key: 'buzz', name: 'Buzz cut' }, { key: 'mohawk', name: 'Mohawk' },
  { key: 'spiky', name: 'Spiky' }, { key: 'long', name: 'Long' }, { key: 'afro', name: 'Afro' }, { key: 'bald', name: 'Bald' },
];
export const TOPS = [{ key: 'none', name: 'None' }, { key: 'tshirt', name: 'T-shirt' }, { key: 'shirt', name: 'Shirt' }, { key: 'tank', name: 'Tank top' }];
export const BOTTOMS = [{ key: 'shorts', name: 'Cargo shorts' }, { key: 'pants', name: 'Cargo pants' }, { key: 'joggers', name: 'Joggers' }, { key: 'jeans', name: 'Jeans' }];
export const HAIR_COLORS = ['#1c1410', '#4a2c1a', '#8a5a2b', '#d9b26a', '#b8401f', '#e8e4dc', '#2f6fd6', '#d8458f'];
export const CLOTH_COLORS = ['#1f1f24', '#f2f0ea', '#2456b8', '#c3352f', '#3f7a3a', '#6b7b4a', '#e2a92b', '#7a3fb8', '#2aa6a0', '#8a5a3c'];
export const DEFAULT_LOOK = { hair: 'own', hairColor: '#1c1410', top: 'tshirt', topColor: '#1f1f24', bottom: 'shorts', bottomColor: '#2456b8' };

// A look with anything missing or unknown filled in from the default.
export function fixLook(l) {
  l ??= {};
  const ok = (list, k) => list.some((x) => x.key === k), col = (c, d) => (/^#[0-9a-f]{6}$/i.test(c ?? '') ? c : d), D = DEFAULT_LOOK;
  return {
    hair: ok(HAIRS, l.hair) ? l.hair : D.hair, hairColor: col(l.hairColor, D.hairColor),
    top: ok(TOPS, l.top) ? l.top : D.top, topColor: col(l.topColor, D.topColor),
    bottom: ok(BOTTOMS, l.bottom) ? l.bottom : D.bottom, bottomColor: col(l.bottomColor, D.bottomColor),
  };
}
// Online, a look travels as one short string ('mohawk.1c1410.tshirt.1f1f24.shorts.2456b8'): the server keeps
// only these characters (protocol.js cleanLook) and passes it on as it is.
export const packLook = (l) => { l = fixLook(l); return [l.hair, l.hairColor, l.top, l.topColor, l.bottom, l.bottomColor].map((x) => x.replace('#', '')).join('.'); };
export function unpackLook(s) {
  const [hair, hc, top, tc, bottom, bc] = String(s ?? '').split('.');
  return s ? fixLook({ hair, hairColor: '#' + hc, top, topColor: '#' + tc, bottom, bottomColor: '#' + bc }) : null;
}
// One at random (the CPU soldiers'): rnd() 0..1.
export function randomLook(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const hair = pick(HAIRS).key;
  return { hair, hairColor: pick(rnd() < 0.7 ? HAIR_COLORS.slice(0, 5) : HAIR_COLORS), top: pick(TOPS).key, topColor: pick(CLOTH_COLORS), bottom: pick(BOTTOMS).key, bottomColor: pick(CLOTH_COLORS) };
}

// ---- the human arm --------------------------------------------------------------------------------------------
const ARM = /^(mixamorig\d*)(Left|Right)(Shoulder|Arm|ForeArm|Hand.*)$/;
export function humanArm(root) {
  root.traverse((o) => {
    if (!o.isSkinnedMesh || !/body/i.test(o.name) || o.geometry.userData.humanArm) return;
    if (!o.geometry.index || !o.geometry.attributes.skinIndex) return;
    // (its points are packed together, shared with the face: the body gets its own, one array each)
    if (Object.values(o.geometry.attributes).some((A) => A.isInterleavedBufferAttribute)) { o.geometry = o.geometry.clone(); deinterleaveGeometry(o.geometry); }
    const g = o.geometry, idx = g.index, SI = g.attributes.skinIndex, SW = g.attributes.skinWeight;
    const bones = o.skeleton.bones, names = bones.map((b) => b.name);
    // Each bone's twin on the other side (an arm bone's; any other is itself).
    const twin = names.map((n, i) => {
      const m = ARM.exec(n);
      if (!m || m[2] !== 'Right') return i;
      const j = names.indexOf(m[1] + 'Left' + m[3]);
      if (j >= 0) return j;
      const h = names.indexOf(m[1] + 'LeftHand'); // (a finger the robot hand hasn't: on the hand)
      return h >= 0 ? h : i;
    });
    const side = names.map((n) => ARM.exec(n)?.[2] ?? null);
    const n = SI.count, dom = new Array(n);
    for (let i = 0; i < n; i++) {
      let bi = 0, bw = -1;
      for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; bi = SI.getComponent(i, k); } }
      dom[i] = side[bi];
    }
    const keep = [], add = [], map = new Map();
    const tri = idx.array;
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t], b = tri[t + 1], c = tri[t + 2];
      const left = dom[a] === 'Left' || dom[b] === 'Left' || dom[c] === 'Left';
      const right = dom[a] === 'Right' || dom[b] === 'Right' || dom[c] === 'Right';
      if (!left) keep.push(a, b, c);
      if (right) add.push(a, c, b); // (mirrored: the winding turned)
    }
    // The mirrored copies of the right arm's points, after the others.
    const order = [];
    for (const v of add) if (!map.has(v)) { map.set(v, n + order.length); order.push(v); }
    const m = order.length;
    for (const [name, A] of Object.entries(g.attributes)) {
      const k = A.itemSize, src = A.array, out = new src.constructor((n + m) * k);
      out.set(src.subarray(0, n * k));
      for (let j = 0; j < m; j++) for (let q = 0; q < k; q++) out[(n + j) * k + q] = src[order[j] * k + q];
      if (name === 'position' || name === 'normal' || name === 'outlineNormal' || name === 'tangent') for (let j = 0; j < m; j++) out[(n + j) * k] *= -1;
      if (name === 'skinIndex') for (let j = 0; j < m * 4; j++) out[n * 4 + j] = twin[out[n * 4 + j]];
      g.setAttribute(name, new THREE.BufferAttribute(out, k, A.normalized));
    }
    const all = keep.concat(add.map((v) => map.get(v)));
    g.setIndex(new THREE.BufferAttribute(n + m > 65535 ? new Uint32Array(all) : new Uint16Array(all), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.userData.humanArm = true;
  });
}

// ---- the clothes and the hair's colour, in the body's shader ----------------------------------------------------
const TOP_KIND = { none: 0, tshirt: 1, shirt: 2, tank: 3 }, BOTTOM_KIND = { shorts: 0, pants: 1, joggers: 2, jeans: 3 };
const SHAVED = new Set(['buzz', 'mohawk', 'spiky', 'bald']); // (the model's own hair shaved off under these)
const FRAG = `
  {
    vec3 c = diffuseColor.rgb, P = vLookPos, N = normalize(vLookN);
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    float ax = abs(P.x);
    float grain = 0.93 + 0.07 * sin(P.x * 3.1 + sin(P.y * 2.3) * 2.0) * sin(P.y * 2.7 + P.z * 1.9);
    lookCloth = 0.0;
    // The bottom: shorts tint the model's own (dark cloth only, its pockets and seams kept); long ones cover the
    // leg down to the boots, whatever's there (skin, the robot shin), and keep the cloth's own shading where it is.
    if (lookBottom < 0.5) {
      float band = smoothstep(49.0, 51.0, P.y) * (1.0 - smoothstep(102.0, 104.0, P.y));
      float cloth = (1.0 - smoothstep(0.05, 0.09, lum)) * (1.0 - smoothstep(0.012, 0.03, sat));
      float k = band * cloth;
      c = mix(c, lookBottomColor * clamp(lum / 0.03, 0.35, 1.8), k); lookCloth = max(lookCloth, k);
    } else {
      float band = smoothstep(15.0, 16.5, P.y) * (1.0 - smoothstep(102.0, 104.0, P.y));
      float cloth = (1.0 - smoothstep(0.05, 0.09, lum)) * (1.0 - smoothstep(0.012, 0.03, sat));
      vec3 col = lookBottomColor * grain;
      if (lookBottom > 2.5) { // jeans: a denim weave, lighter down the front of the thighs, the outer seams
        float tw = 0.9 + 0.1 * sin((P.x + P.y) * 9.0) * sin((P.x - P.y) * 8.0);
        col *= tw * (1.0 + 0.18 * smoothstep(0.3, 0.9, N.z) * smoothstep(60.0, 85.0, P.y));
        col = mix(col, vec3(0.75, 0.55, 0.2), (1.0 - smoothstep(0.03, 0.05, abs(abs(N.x) - 0.98))) * 0.4);
      } else if (lookBottom > 1.5) { // joggers: cuffed at the ankles, a stripe down the outside of each leg
        col *= 1.0 - 0.3 * (1.0 - smoothstep(19.0, 20.0, P.y));
        col = mix(col, vec3(0.92), smoothstep(0.82, 0.9, N.x * sign(P.x)) * step(P.y, 100.0) * 0.85);
      } else col *= mix(1.0, clamp(lum / 0.03, 0.6, 1.5), cloth); // cargo pants: the shorts' pockets on the thighs
      c = mix(c, col, band); lookCloth = max(lookCloth, band);
    }
    // The top: over the chest and back from the hem to the neck, and down the arms: a T-shirt to half way to the
    // elbows, a shirt to the wrists (cuffs, a collar, buttons down the front), a tank top none (straps).
    if (lookTop > 0.5) {
      float neck = P.z > 0.0 ? (lookTop > 1.5 && lookTop < 2.5 ? 150.0 - 9.0 * (1.0 - smoothstep(0.0, 8.0, ax)) : 151.0 - 5.0 * exp(-ax * ax / 50.0)) : 154.0;
      float body = smoothstep(98.0, 99.5, P.y) * (1.0 - smoothstep(neck - 0.8, neck, P.y));
      float reach = lookTop < 1.5 ? 33.0 : lookTop < 2.5 ? 71.0 : 0.0;
      float torso = 1.0 - smoothstep(19.0, 20.5, ax);
      if (lookTop > 2.5) torso *= 1.0 - smoothstep(137.0, 139.0, P.y) * (1.0 - smoothstep(4.0, 5.0, ax) * (1.0 - smoothstep(12.0, 13.0, ax))); // (over the shoulders only its straps)
      float arm = smoothstep(16.0, 19.0, ax) * (1.0 - smoothstep(reach - 1.0, reach, ax)) * step(128.0, P.y);
      float k = clamp(body * max(torso, arm), 0.0, 1.0);
      vec3 col = lookTopColor * grain;
      if (lookTop > 1.5 && lookTop < 2.5) { // the shirt: its placket and buttons, the cuffs
        float front = step(0.0, P.z) * (1.0 - smoothstep(0.6, 1.0, ax));
        col *= 1.0 - 0.18 * front;
        col = mix(col, vec3(0.92), front * step(0.75, fract(P.y / 6.0)) * step(fract(P.y / 6.0), 0.95) * 0.8);
        col *= 1.0 - 0.2 * smoothstep(66.0, 67.0, ax);
      } else col *= 1.0 - 0.18 * (1.0 - smoothstep(0.0, 1.2, abs(ax - reach + 1.2))) * step(20.0, ax); // (a hem at the sleeve)
      c = mix(c, col, k); lookCloth = max(lookCloth, k);
    }
    // The hair (dark, on the head, and the beard): its colour; shaved (skin, a shadow of stubble) under the others.
    float hair = step(157.0, P.y) * (1.0 - smoothstep(0.08, 0.12, lum)) * (1.0 - smoothstep(0.05, 0.08, sat));
    if (lookShave > 0.5) hair *= step(166.0, P.y); // (the beard stays)
    vec3 hc = lookHairColor * clamp(lum / 0.04, 0.5, 1.6) + lookHairColor * 0.15;
    if (lookShave > 0.5 && P.y > 166.0) hc = mix(vec3(0.55, 0.36, 0.26), lookHairColor * 0.6, 0.35);
    c = mix(c, hc, hair);
    diffuseColor.rgb = c;
  }`;

export function dressUp(root, look) {
  const U = {
    lookTop: { value: 0 }, lookTopColor: { value: new THREE.Color() }, lookBottom: { value: 0 }, lookBottomColor: { value: new THREE.Color() },
    lookHairColor: { value: new THREE.Color() }, lookShave: { value: 0 },
  };
  let body = null, head = null;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.userData.outline || !/body|face/i.test(o.name)) return; // (the face: the hair's on it)
    if (/body/i.test(o.name)) body ??= o;
    for (const m of [].concat(o.material)) {
      const before = m.onBeforeCompile, key = m.customProgramCacheKey;
      m.onBeforeCompile = (sh, r) => {
        before?.call(m, sh, r);
        Object.assign(sh.uniforms, U);
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vLookPos;\nvarying vec3 vLookN;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLookPos = position; vLookN = normal;');
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vLookPos;\nvarying vec3 vLookN;\nuniform float lookTop, lookBottom, lookShave;\nuniform vec3 lookTopColor, lookBottomColor, lookHairColor;\nfloat lookCloth = 0.0;')
          .replace('#include <map_fragment>', '#include <map_fragment>' + FRAG)
          // (cloth isn't metal, nor shiny)
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1.0 - lookCloth;')
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.88, lookCloth);');
      };
      m.customProgramCacheKey = () => (key?.call(m) ?? '') + 'look';
      m.needsUpdate = true;
    }
  });
  if (body) head = body.skeleton.bones.find((b) => /Head$/.test(b.name));
  let hairMesh = null;
  const api = {
    look: null,
    hidden: false, // (first person: the hair isn't drawn, like the head)
    get hair() { return hairMesh; },
    set(l) {
      l = fixLook(l);
      api.look = l;
      U.lookTop.value = TOP_KIND[l.top]; U.lookBottom.value = BOTTOM_KIND[l.bottom];
      U.lookTopColor.value.set(l.topColor); U.lookBottomColor.value.set(l.bottomColor); U.lookHairColor.value.set(l.hairColor);
      U.lookShave.value = SHAVED.has(l.hair) ? 1 : 0;
      if (hairMesh) { hairMesh.parent?.remove(hairMesh); hairMesh.geometry.dispose(); hairMesh = null; }
      if (body && head && l.hair !== 'own' && l.hair !== 'bald' && l.hair !== 'buzz') {
        hairMesh = hairStyle(l.hair, l.hairColor, body, head);
        if (hairMesh) head.add(hairMesh);
      }
      if (body && head && l.hair === 'buzz') { hairMesh = hairStyle('buzz', l.hairColor, body, head); head.add(hairMesh); }
      if (hairMesh) hairMesh.visible = !api.hidden;
    },
  };
  api.set(look);
  return api;
}

// ---- the hairstyles: meshes on the head's bone ---------------------------------------------------------------
// Built on the rest pose (cm) round the skull (its middle and size measured off the model), then moved into the
// head bone's own frame (its bind: bone inverse x the mesh's bind matrix), so they go where the head goes.
const hairMats = new Map();
const hairMat = (color) => {
  if (!hairMats.has(color)) hairMats.set(color, new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.85), roughness: 0.75, metalness: 0, side: THREE.DoubleSide })); // (both sides: the head bone's frame turns the faces round)
  return hairMats.get(color);
};
function skull(body) {
  const g = body.geometry, P = g.attributes.position, b = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (v.y > 165 && Math.abs(v.x) < 16) b.expandByPoint(v); }
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  return { c, rx: s.x / 2, rz: s.z / 2, top: b.max.y, c0: c.clone() };
}
// A dome over the top of the head: the scalp's shape pushed out by `lift` cm, down to `low` cm over the ears' tops.
function dome(S, lift, low, segs = 28) {
  const geo = new THREE.SphereGeometry(1, segs, 16, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const P = geo.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    const front = Math.max(0, v.z); // (lower at the back, higher at the forehead)
    let y = S.c.y + 1.5 + v.y * (S.top - S.c.y - 1.5 + lift) - (1 - v.y) * low * (1 - 0.55 * front);
    const brow = THREE.MathUtils.smoothstep(v.z, 0.15, 0.6); // (at the front it stops at the forehead, over the eyebrows)
    y += (Math.max(y, S.c.y + 3) - y) * brow;
    P.setXYZ(i, S.c.x + v.x * (S.rx + lift), y, S.c.z - 0.6 + v.z * (S.rz + lift));
  }
  geo.computeVertexNormals();
  return geo;
}
function hairStyle(kind, color, body, head) {
  const S = skull(body), parts = [];
  const cone = (x, y, z, r, h, tx = 0, tz = 0) => { const g = new THREE.ConeGeometry(r, h, 7); g.translate(0, h / 2, 0); g.rotateX(tx); g.rotateZ(tz); g.translate(x, y, z); return g; };
  if (kind === 'buzz') parts.push(dome(S, 0.35, 3));
  else if (kind === 'mohawk') {
    for (let i = 0; i < 11; i++) {
      const a = -0.95 + (i / 10) * 2.1, x = S.c.x, y = S.c.y + Math.cos(a) * (S.top - S.c.y) * 0.98, z = S.c.z - 0.6 + Math.sin(a) * S.rz * 0.98;
      parts.push(cone(x, y - 1, z, 2.4, 6 + 3 * Math.cos(a * 0.8), a * 0.9, 0));
    }
  } else if (kind === 'spiky') {
    parts.push(dome(S, 0.6, 2.5));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.45 : 0.75, x = S.c.x + Math.cos(a) * S.rx * r, z = S.c.z + Math.sin(a) * S.rz * r;
      const y = S.top - 2 - (r - 0.4) * 6;
      parts.push(cone(x, y, z, 2.2, 5.5, Math.sin(a) * r * 0.9, -Math.cos(a) * r * 0.9));
    }
    parts.push(cone(S.c.x, S.top - 1.5, S.c.z, 2.4, 6));
  } else if (kind === 'long') {
    parts.push(dome(S, 0.8, 4));
    const back = new THREE.CylinderGeometry(S.rx + 0.9, S.rx + 2.2, 20, 24, 1, true, Math.PI * 0.3, Math.PI * 1.4); // (theta 0 is the face: the open side)
    back.scale(1, 1, (S.rz + 0.6) / (S.rx + 0.9)); back.translate(S.c.x, S.c.y - 6, S.c.z - 1.2);
    parts.push(back);
  } else if (kind === 'afro') {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4)), P = g.attributes.position, v = new THREE.Vector3(); // (joined: smooth)
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      const bump = 1 + 0.06 * Math.sin(v.x * 9) * Math.sin(v.y * 8) * Math.sin(v.z * 7);
      P.setXYZ(i, S.c.x + v.x * (S.rx + 6) * bump, S.c.y + 1 + v.y * (S.top - S.c.y + 5) * bump, S.c.z - 1.5 + v.z * (S.rz + 5) * bump);
    }
    // (not over the face: the front low half cut away)
    const keep = [], I = g.index ? g.index.array : [...Array(P.count).keys()];
    for (let t = 0; t < I.length; t += 3) {
      let front = 0, low = 0, under = 0;
      for (let k = 0; k < 3; k++) {
        const y = P.getY(I[t + k]), z = P.getZ(I[t + k]);
        if (z > S.c.z + S.rz * 0.2 && y < S.top - 3) front++; // (the face, open from the hairline down)
        if (y < S.c.y - 3 && z > S.c.z - S.rz * 0.3) low++; // (below the ears' tops it covers only the back of the head)
        if (y < S.c.y - 10) under++;
      }
      if (front < 2 && low < 3 && under < 3) keep.push(I[t], I[t + 1], I[t + 2]);
    }
    const ng = g.index ? g : g; ng.setIndex(keep); ng.computeVertexNormals();
    parts.push(ng);
  }
  if (!parts.length) return null;
  const geos = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const p of geos) { for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'normal') p.deleteAttribute(k); }
  const merged = mergeAll(geos);
  // Into the head bone's frame.
  const i = body.skeleton.bones.indexOf(head);
  const M = new THREE.Matrix4().multiplyMatrices(body.skeleton.boneInverses[i], body.bindMatrix);
  merged.applyMatrix4(M);
  const m = new THREE.Mesh(merged, hairMat(color));
  m.name = 'look_hair'; m.castShadow = true; m.frustumCulled = false;
  return m;
}
function mergeAll(geos) {
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); if (g.attributes.normal) nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return out;
}
