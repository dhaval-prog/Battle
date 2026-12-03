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
