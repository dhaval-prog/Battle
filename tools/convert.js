// Dev-only helper: loads Mixamo FBX files from /raw and exports one compact
// .glb (character + all animation clips). Driven by tools/convert.mjs.
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

const loader = new FBXLoader();
const load = (url) => new Promise((res, rej) => loader.load(url, res, undefined, rej));

window.inspect = async (url) => {
  const o = await load(url);
  const box = new THREE.Box3().setFromObject(o);
  const meshes = [], bones = [];
  o.traverse((c) => {
    if (c.isMesh) meshes.push({ name: c.name, skinned: !!c.isSkinnedMesh, verts: c.geometry.attributes.position.count,
      mats: [].concat(c.material).map((m) => ({ name: m.name, type: m.type, map: m.map?.image?.width, normal: !!m.normalMap, emissive: !!m.emissiveMap, spec: !!m.specularMap })) });
    if (c.isBone) bones.push(c.name);
  });
  return { scale: o.scale.toArray(), box: [box.min.toArray(), box.max.toArray()], meshes, bones: bones.length, someBones: bones.slice(0, 8),
    anims: o.animations.map((a) => ({ name: a.name, dur: a.duration, tracks: a.tracks.length })) };
};

window.convert = async ({ character, clips, maxTex, orm }) => {
  const model = await load(character);
  const ormTex = orm ? await new THREE.TextureLoader().loadAsync(orm) : null;
  if (ormTex) { ormTex.userData.mimeType = 'image/jpeg'; }
  model.animations = [];
  for (const [name, url] of Object.entries(clips)) {
    const a = await load(url);
    const clip = a.animations[0];
    clip.name = name;
    // Only rotations matter for a shared skeleton (plus the hips' position);
    // dropping the rest makes the file far smaller.
    clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion') || /Hips\.position$/.test(t.name));
    clip.optimize();
    model.animations.push(clip);
  }
  const hairMaps = [];
  // Swap Mixamo's Phong materials for PBR ones the web renderer lights realistically.
  model.traverse((c) => {
    if (!c.isMesh) return;
    const mats = [].concat(c.material).map((m) => {
      const std = new THREE.MeshStandardMaterial({ name: m.name, map: m.map, normalMap: m.normalMap, color: 0xffffff, side: m.side });
      if (m.map) m.map.userData.mimeType = 'image/jpeg';
      if (m.normalMap) m.normalMap.userData.mimeType = 'image/jpeg';
      if (m.transparent) {
        // Hair cards: cut-out instead of blending, so strands don't sort wrongly.
        std.alphaTest = 0.5;
        std.side = THREE.DoubleSide;
        std.roughness = 0.6;
        if (m.map) m.map.userData.mimeType = 'image/png';
        if (m.map) hairMaps.push(m.map);
      } else if (ormTex) {
        std.roughnessMap = std.metalnessMap = ormTex; // G = roughness (from glossiness), B = metal
        std.roughness = std.metalness = 1;
      }
      return std;
    });
    c.material = Array.isArray(c.material) ? mats : mats[0];
  });
  // Wait for embedded textures to finish decoding before exporting.
  const imgs = [];
  model.traverse((c) => { if (c.isMesh) for (const m of [].concat(c.material)) for (const t of [m.map, m.normalMap]) if (t?.image) imgs.push(t.image); });
  await Promise.all(imgs.map((im) => (im.complete === false ? new Promise((r) => { im.onload = r; im.onerror = r; }) : null)));
  console.log('textures', imgs.map((i) => `${i.width}x${i.height}`).join(' '));
  // Hair is small on screen: half resolution keeps the cut-out PNG small.
  for (const t of hairMaps) {
    const size = maxTex / 2;
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    cv.getContext('2d').drawImage(t.image, 0, 0, size, size);
    t.image = cv;
  }
  model.scale.setScalar(0.01); // Mixamo is in centimetres; the game uses metres.
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(model, { binary: true, animations: model.animations, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
window.ready = true;

// Gun: Sketchfab GLB -> public/models/m416.glb, in metres, barrel along +Z,
// origin at the pistol grip, with a "muzzle" marker. Grip/muzzle points were
// measured from a side render (tools/gunview.html), relative to the centre.
import { GLTFLoader as BaseGLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { ktx2Loader } from '../src/textures.js';
// The game's models have KTX2 textures (tools/ktx2.mjs): every loader here can read them.
let ktxRenderer = null; // one, to find which compressed formats this browser reads
class GLTFLoader extends BaseGLTFLoader {
  constructor() { super(); this.setKTX2Loader(ktx2Loader(ktxRenderer ??= new THREE.WebGLRenderer())); }
}
window.convertGun = async ({ url, length, grip, muzzle, maxTex }) => {
  const scene = (await new GLTFLoader().loadAsync(url)).scene;
  const drop = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'Material.001') drop.push(o); // toon outline shell
    else for (const t of [o.material.map, o.material.normalMap, o.material.roughnessMap]) if (t) t.userData.mimeType = 'image/jpeg';
  });
  drop.forEach((o) => o.removeFromParent());
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const k = length / box.getSize(new THREE.Vector3()).z;
  const center = box.getCenter(new THREE.Vector3());
  scene.scale.multiplyScalar(k);
  scene.position.copy(center).multiplyScalar(-k).sub(new THREE.Vector3(...grip));
  const gun = new THREE.Group();
  gun.name = 'm416';
  gun.add(scene);
  const m = new THREE.Object3D();
  m.name = 'muzzle';
  m.position.set(muzzle[0] - grip[0], muzzle[1] - grip[1], muzzle[2] - grip[2]);
  gun.add(m);
  const glb = await new GLTFExporter().parseAsync(gun, { binary: true, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Small prop (grenade etc.): scaled so its largest side is `size` metres,
// origin at its centre, textures shrunk to maxTex.
window.convertProp = async ({ url, size, maxTex, name }) => {
  const scene = (await new GLTFLoader().loadAsync(url)).scene;
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    for (const t of [m.map, m.normalMap, m.roughnessMap, m.aoMap]) if (t) t.userData.mimeType = 'image/jpeg';
  });
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const dims = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dims.x, dims.y, dims.z);
  scene.scale.multiplyScalar(k);
  scene.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-k);
  const prop = new THREE.Group();
  prop.name = name;
  prop.add(scene);
  const glb = await new GLTFExporter().parseAsync(prop, { binary: true, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// ---- gear (bag, scope) ----------------------------------------------------------------------
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js';

// What a .glb holds: meshes, triangles, materials and texture sizes, overall size.
window.gearInspect = async (url) => {
  const scene = (await new GLTFLoader().loadAsync(url)).scene;
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const meshes = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const m = o.material;
    meshes.push({ name: o.name, tris: (g.index ? g.index.count : g.attributes.position.count) / 3, verts: g.attributes.position.count,
      attrs: Object.keys(g.attributes), mat: m.name, type: m.type,
      maps: Object.fromEntries(['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'].filter((k) => m[k]).map((k) => [k, m[k].image?.width])),
      transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, color: m.color?.getHexString(), emissive: m.emissive?.getHexString() });
  });
  return { size: box.getSize(new THREE.Vector3()).toArray().map((v) => +v.toFixed(3)), min: box.min.toArray().map((v) => +v.toFixed(3)), meshes };
};

// A prop for the character: optionally simplified (keep `keep` of the
// triangles), scaled so its largest side is `size` metres, origin at its
// centre, textures shrunk to maxTex (JPEG, except maps that need alpha).
window.convertGear = async ({ url, size, maxTex, name, keep = 1, parts = null }) => {
  const scene = (await new GLTFLoader().loadAsync(url)).scene;
  let meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  // Keep only some of the parts (by index), e.g. the bag without its long strap.
  if (parts) {
    meshes.forEach((o, i) => { if (!parts.includes(i)) o.removeFromParent(); });
    meshes = meshes.filter((o, i) => parts.includes(i));
  }
  for (const o of meshes) {
    if (keep < 1) {
      const g = o.geometry;
      const before = g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      const t0 = performance.now();
      const verts = g.attributes.position.count;
      g.deleteAttribute('tangent'); // rebuilt by the renderer if needed
      o.geometry = new SimplifyModifier().modify(g, Math.floor(verts * (1 - keep)));
      const after = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
      console.log(`${o.name}: ${before} -> ${after} tris in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
    }
    const m = o.material;
    // Sketchfab marks these as see-through; they are solid (and blending causes sorting glitches).
    m.transparent = false;
    m.depthWrite = true;
    if (m.emissiveMap && m.emissive?.getHex() === 0xffffff) { m.emissiveMap = null; m.emissive.set(0); }
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      const t = m[k];
      if (t) t.userData.mimeType = 'image/jpeg';
    }
  }
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene);
  const dims = box.getSize(new THREE.Vector3());
  const k = size / Math.max(dims.x, dims.y, dims.z);
  scene.scale.multiplyScalar(k);
  scene.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-k);
  const prop = new THREE.Group();
  prop.name = name;
  prop.add(scene);
  const glb = await new GLTFExporter().parseAsync(prop, { binary: true, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Another Mixamo-rigged character from Sketchfab (e.g. the S.W.A.T. operator):
// bones renamed to the game's names, the skeleton moved under a plain Y-up
// root in centimetres (like the soldier), its own gun removed, loose patches
// pinned to the nearest bone, and the soldier's animation clips copied in
// (the hips' movement scaled to this character's leg length).
// inflate: { skip: mesh-name pattern, bones: [[bone-name pattern, metres], ...] } pushes the
// surface out along its (smoothed) normals by the bones' amounts, weighted by skinning: a bulkier build.
window.convertChar = async ({ url, clipsFrom, maxTex, drop = [], pin = ['LeftArm', 'RightArm', 'Spine2'], inflate = null }) => {
  const gl = new GLTFLoader();
  const scene = (await gl.loadAsync(url)).scene;
  scene.updateMatrixWorld(true);
  const dropped = [];
  scene.traverse((o) => { if (drop.some((re) => new RegExp(re, 'i').test(o.name))) dropped.push(o); });
  dropped.forEach((o) => o.removeFromParent());
  const bones = {};
  scene.traverse((o) => {
    if (o.isBone && /^mixamorig/.test(o.name)) {
      o.name = 'mixamorig1' + o.name.replace(/^mixamorig:?/, '').replace(/_\d+$/, '');
      bones[o.name.slice(10)] = o;
    }
  });
  const hips = bones.Hips;
  // Plain root, metres -> centimetres, Y up; the skeleton keeps its pose.
  const root = new THREE.Group();
  root.name = 'Armature';
  root.scale.setScalar(0.01);
  scene.add(root);
  scene.updateMatrixWorld(true);
  root.attach(hips);
  // Loose (not skinned) meshes outside the skeleton, e.g. shoulder patches: onto the nearest bone.
  const loose = [];
  scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh) loose.push(o); });
  for (const o of loose) {
    const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3());
    let best = null, bd = 1e9;
    for (const n of pin) { const d = bones[n].getWorldPosition(new THREE.Vector3()).distanceTo(c); if (d < bd) { bd = d; best = bones[n]; } }
    best.attach(o);
  }
  // Meshes named after their material (the game picks skin / eyes / gear by name).
  const used = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    const base = (m.name || 'part').replace(/[^a-z0-9]+/gi, '_');
    used[base] = (used[base] || 0) + 1;
    o.name = used[base] > 1 ? `${base}_${used[base]}` : base;
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
      if (m[k]) m[k].userData.mimeType = k === 'map' && m.transparent ? 'image/png' : 'image/jpeg';
    }
  });
  if (inflate) {
    const done = new Set();
    const skip = new RegExp(inflate.skip, 'i');
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isSkinnedMesh || skip.test(o.name) || done.has(o.geometry)) return;
      done.add(o.geometry);
      const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
      if (!nor) return;
      const amt = o.skeleton.bones.map((b) => { const n = b.name.replace(/^mixamorig1/, ''); for (const [re, v] of inflate.bones) if (new RegExp(re).test(n)) return v; return 0; });
      // Geometry units per metre.
      g.computeBoundingBox();
      const k = g.boundingBox.getSize(new THREE.Vector3()).length() / new THREE.Box3().setFromObject(o, true).getSize(new THREE.Vector3()).length();
      // Normals averaged over vertices at the same spot, so split edges don't open up.
      const q = 0.001 * k, key = (i) => `${Math.round(pos.getX(i) / q)},${Math.round(pos.getY(i) / q)},${Math.round(pos.getZ(i) / q)}`;
      const sum = new Map();
      for (let i = 0; i < pos.count; i++) {
        const kk = key(i), v = sum.get(kk) || [0, 0, 0];
        v[0] += nor.getX(i); v[1] += nor.getY(i); v[2] += nor.getZ(i);
        sum.set(kk, v);
      }
      const n = new THREE.Vector3();
      for (let i = 0; i < pos.count; i++) {
        let d = 0;
        for (let j = 0; j < 4; j++) d += sw.getComponent(i, j) * amt[si.getComponent(i, j)];
        if (!d) continue;
        n.fromArray(sum.get(key(i))).normalize().multiplyScalar(d * k);
        pos.setXYZ(i, pos.getX(i) + n.x, pos.getY(i) + n.y, pos.getZ(i) + n.z);
      }
      pos.needsUpdate = true;
      g.computeBoundingBox(); g.computeBoundingSphere();
    });
  }
  // Animations: the soldier's clips, hips height scaled.
  const src = await gl.loadAsync(clipsFrom);
  src.scene.updateMatrixWorld(true);
  const k = hips.position.y / src.scene.getObjectByName('mixamorig1Hips').position.y;
  const clips = src.animations.map((c) => {
    const clip = c.clone();
    for (const t of clip.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k;
    return clip;
  });
  console.log('hips scale', k.toFixed(3), 'clips', clips.length, 'dropped', dropped.map((o) => o.name).join(','));
  const glb = await new GLTFExporter().parseAsync(scene, { binary: true, animations: clips, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Body armour: the vest and the gloves fitted and rigged to the soldier (see src/player/fitgear.js),
// exported with the soldier's bones so the game can bind them to its skeleton by bone name.
import { fitVest, fitGloves } from '../src/player/fitgear.js';
window.fitArmour = async ({ soldier, vest, gloves }) => {
  const gl = new GLTFLoader();
  const char = (await gl.loadAsync(soldier)).scene;
  char.updateMatrixWorld(true);
  let body = null;
  char.traverse((o) => {
    if (o.isSkinnedMesh && !/face|eye|hair|lash/i.test(o.name) && (!body || o.geometry.attributes.position.count > body.geometry.attributes.position.count)) body = o;
  });
  const v = fitVest(body, (await gl.loadAsync(vest)).scene);
  const [l, r] = fitGloves(body, (await gl.loadAsync(gloves)).scene);
  v.mesh.userData.backOffset = v.backOffset;
  // Keep only the bones and the fitted gear.
  const drop = [];
  char.traverse((o) => { if (o.isMesh && ![v.mesh, l, r].includes(o)) drop.push(o); });
  drop.forEach((o) => o.removeFromParent());
  for (const m of [v.mesh, l, r]) for (const k of ['map', 'normalMap']) if (m.material[k]) m.material[k].userData.mimeType = 'image/jpeg';
  const glb = await new GLTFExporter().parseAsync(char, { binary: true, maxTextureSize: 1024 });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Extra animation clips for the soldier, in a file of their own (the skeleton and the clips, no mesh):
// e.g. public/models/prone.glb. The game adds them to the soldier's clips by bone name.
window.convertAnims = async ({ clips }) => {
  const anims = [];
  let skeleton = null;
  for (const [name, url] of Object.entries(clips)) {
    const a = await load(url);
    if (!skeleton) skeleton = a.getObjectByName('mixamorig1Hips');
    const clip = a.animations[0];
    clip.name = name;
    clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion') || /Hips\.position$/.test(t.name));
    clip.optimize();
    anims.push(clip);
  }
  const root = new THREE.Group();
  root.name = 'skeleton';
  root.add(skeleton);
  root.scale.setScalar(0.01);
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: anims });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Several clips from one FBX (a Meshy "All animation" export: bones named mixamorig<Bone>, already in metres):
// those named in `pick` (its clip name -> the game's), bones renamed to the game's mixamorig1<Bone>, rotations
// only (the hips stay where the body's own clips put them). E.g. public/models/skydive.glb.
// packs: [{ url, pick: { clip name in the FBX: name in the game }, hips }] (or one { url, pick }). Rotations only,
// unless the pack has `hips` (the soldier's hips height at rest, cm; or true: already in cm): then the hips' moves
// are kept too, scaled to the soldier (the game keeps their height: a roll goes down to the ground).
window.convertAnimPack = async ({ url, pick, packs = [{ url, pick }] }) => {
  const anims = [];
  let a;
  for (const pk of packs) {
    // (a .glb: its scene, with its clips on it, like an FBX's)
    const f = pk.url.endsWith('.glb') ? await new GLTFLoader().loadAsync(pk.url).then((g) => Object.assign(g.scene, { animations: g.animations })) : await load(pk.url);
    a ??= f;
    let restY = 1; f.traverse((o) => { if (/Hips$/.test(o.name) && restY === 1) restY = o.position.y; });
    for (const [from, to] of Object.entries(pk.pick)) {
      const clip = f.animations.find((c) => c.name === from);
      if (!clip) throw new Error('no clip ' + from);
      clip.name = to;
      clip.tracks = clip.tracks.filter((t) => t.name.endsWith('.quaternion') || (pk.hips && /Hips\.position$/.test(t.name)));
      for (const t of clip.tracks) {
        t.name = t.name.replace(/^mixamorig(?!1)/, 'mixamorig1');
        if (t.name.endsWith('.position') && pk.hips !== true) for (let i = 0; i < t.values.length; i++) t.values[i] *= pk.hips / restY;
        // (center: the hips' way along the ground from where they start, not from the scene's middle)
        // (rest: the hips' height shifted so they start at the soldier's height at rest, `hips` cm: a clip made
        // hanging, its hips where a standing body's are)
        if (t.name.endsWith('.position') && pk.rest) { const d = pk.hips - t.values[1]; for (let i = 1; i < t.values.length; i += 3) t.values[i] += d; }
        if (t.name.endsWith('.position') && pk.center) { const x0 = t.values[0], z0 = t.values[2]; for (let i = 0; i < t.values.length; i += 3) { t.values[i] -= x0; t.values[i + 2] -= z0; } }
        // (turn: the whole clip turned round (half a turn about the vertical): one made facing the other way)
        if (pk.turn && /Hips\.quaternion$/.test(t.name)) { const q = new THREE.Quaternion(), y = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI); for (let i = 0; i < t.values.length; i += 4) q.fromArray(t.values, i).premultiply(y).toArray(t.values, i); }
        if (pk.turn && /Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i += 3) { t.values[i] = -t.values[i]; t.values[i + 2] = -t.values[i + 2]; }
      }
      clip.optimize();
      anims.push(clip);
    }
  }
  let skeleton = null; a.traverse((o) => { if (!skeleton && /Hips$/.test(o.name)) skeleton = o; });
  skeleton.traverse((o) => { if (/^mixamorig(?!1)/.test(o.name)) o.name = o.name.replace(/^mixamorig/, 'mixamorig1'); });
  const root = new THREE.Group();
  root.name = 'skeleton';
  root.add(skeleton);
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: anims });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
