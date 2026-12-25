// Clothes, hair and shoes worn over a body (the Rookie: a bald body in briefs, dressed on the home screen's Customize
// character). Each wearable was fitted to the body and skinned to its bones in Blender (tools/pack-wear.py, then
// tools/pack-wear.mjs: public/models/wear/<item>.glb, its weights as JOINTS_0/WEIGHTS_0 by bone name). Here:
//
//   loadWear(loader, items, lite) -> Promise<Map(item -> { geometry, material, hide, bones })>   the files, once
//   attachWear(scene, wear)        on a body's loaded scene (before it's copied: every copy has them): each item a
//                                  skinned mesh on the body's own skeleton, hidden (userData.wear = item)
//   wearLook(model, items)         shows the items picked (one per kind, or none) and hides the rest; the body's
//                                  triangles under them are left out (a geometry per mix, shared), so a bent knee
//                                  doesn't poke out through the trousers
import * as THREE from 'three';

const pending = new Map(); // url -> Promise

// A geometry moved by m, its shapes (offsets: the body's corrective and muscle shapes, copied on) turned with it.
function xform(g, m) {
  g.applyMatrix4(m);
  const m3 = new THREE.Matrix3().setFromMatrix4(m);
  for (const a of g.morphAttributes.position ?? []) a.applyMatrix3(m3);
  return g;
}

export function loadWear(loader, items, lite = false) {
  const out = new Map();
  return Promise.all(items.map((it) => {
    const url = `/models/wear/${it}${lite ? '-lite' : ''}.glb`;
    if (!pending.has(url)) pending.set(url, loader.loadAsync(url).then((g) => {
      let mesh = null;
      g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
      mesh.updateWorldMatrix(true, false);
      const geometry = xform(mesh.geometry.clone(), mesh.matrixWorld); // (in the scene's own space: as the body's model)
      const info = mesh.userData ?? {}; // (tools/pack-wear.mjs: its node's extras)
      const bones = typeof info.bones === 'string' ? JSON.parse(info.bones) : info.bones ?? [];
      return { geometry, material: mesh.material, hide: info.hide ?? [], bones };
    }, () => null));
    return pending.get(url).then((w) => { if (w) out.set(it, w); });
  })).then(() => out);
}

// The body's skinned mesh (the one with the whole body: "Body").
const bodyOf = (scene) => { let b = null; scene.traverse((o) => { if (o.isSkinnedMesh && /^body/i.test(o.name) && !o.userData.outline) b ??= o; }); return b; };

export function attachWear(scene, wear) {
  const body = bodyOf(scene);
  if (!body || !wear?.size) return;
  scene.updateMatrixWorld(true);
  // the wearables are in the scene's space; the body's mesh in its own (cm, under the armature's 0.01)
  const toBody = new THREE.Matrix4().copy(body.matrixWorld).invert().multiply(scene.matrixWorld);
  const bones = body.skeleton.bones, at = new Map(bones.map((b, i) => [b.name, i]));
  body.userData.hideSets ??= {};
  for (const [item, w] of wear) {
    const g = xform(w.geometry.clone(), toBody), n = g.attributes.position.count;
    const map = w.bones.map((name) => at.get(name) ?? at.get('mixamorig1Hips') ?? 0);
    const SI = new Uint16Array(n * 4), SW = new Float32Array(n * 4);
    const J4 = g.attributes.skinIndex, W4 = g.attributes.skinWeight; // (glTF's four a point; older files: _j0.._j3, _w0.._w3)
    for (let k = 0; k < 4; k++) {
      const J = g.attributes[`_j${k}`], W = g.attributes[`_w${k}`];
      for (let i = 0; i < n; i++) {
        const j = J4 ? J4.getComponent(i, k) : J?.getX(i) ?? 0, w = W4 ? W4.getComponent(i, k) : W?.getX(i) ?? (k ? 0 : 1);
        SI[i * 4 + k] = map[Math.round(j)] ?? 0; SW[i * 4 + k] = w;
      }
    }
    for (let k = 0; k < 4; k++) { g.deleteAttribute(`_j${k}`); g.deleteAttribute(`_w${k}`); }
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(SI, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(SW, 4));
    // (both sides: cloth thinned from millions of triangles has small gaps and folds, and the body under it is left out)
    for (const mt of [].concat(w.material)) mt.side = THREE.DoubleSide;
    const m = new THREE.SkinnedMesh(g, w.material);
    m.name = 'Wear_' + item; m.userData.wear = item;
    m.position.copy(body.position); m.quaternion.copy(body.quaternion); m.scale.copy(body.scale);
    m.castShadow = body.castShadow; m.receiveShadow = body.receiveShadow; m.frustumCulled = false;
    m.visible = false;
    body.parent.add(m);
    m.bind(body.skeleton, body.bindMatrix);
    body.userData.hideSets[item] = w.hide;
  }
}

// The body's geometry with the triangles under these items left out (made once per mix and base geometry).
const mixes = new WeakMap();
function hidden(body, base, items) {
  const sets = body.userData.hideSets ?? {}, list = items.filter((it) => sets[it]?.length);
  if (!list.length) return base;
  let m = mixes.get(base);
  if (!m) mixes.set(base, (m = new Map()));
  const key = list.sort().join('+');
  if (m.has(key)) return m.get(key);
  const k = (x, y, z) => `${Math.round(x * 10)},${Math.round(y * 10)},${Math.round(z * 10)}`; // (to the mm: the list is the body's own points, rounded to 0.01 cm)
  const hide = new Set();
  for (const it of list) for (const p of sets[it]) hide.add(k(p[0], p[1], p[2]));
  const P = base.attributes.position, idx = base.index, n = idx ? idx.count : P.count, keep = [];
  const off = (i) => hide.has(k(P.getX(i), P.getY(i), P.getZ(i)));
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    if (!(off(a) && off(b) && off(c))) keep.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, A] of Object.entries(base.attributes)) g.setAttribute(name, A);
  for (const [name, A] of Object.entries(base.morphAttributes)) g.morphAttributes[name] = A;
  g.morphTargetsRelative = base.morphTargetsRelative; // (the shapes are offsets, as the model's)
  g.setIndex(keep);
  g.boundingSphere = base.boundingSphere; g.boundingBox = base.boundingBox;
  g.userData = { ...base.userData, hideBase: base };
  m.set(key, g);
  return g;
}

export function wearLook(model, items) {
  const on = new Set(items.filter(Boolean));
  model.traverse((o) => { if (o.userData.wear && !o.userData.outline) o.visible = on.has(o.userData.wear); });
  const body = bodyOf(model);
  if (!body?.userData.hideSets) return;
  const old = body.geometry, base = old.userData.hideBase ?? old, next = hidden(body, base, [...on]);
  if (next === old) return;
  model.traverse((o) => { if (o.isMesh && (o.geometry === old || o.geometry.userData?.lowOf === old)) o.geometry = next; });
  model.userData.detail?.swap?.(old, next);
}
