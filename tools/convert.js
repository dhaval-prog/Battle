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

window.convert = async ({ character, clips, maxTex }) => {
  const model = await load(character);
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
  model.traverse((c) => {
    if (!c.isMesh) return;
    for (const m of [].concat(c.material)) {
      // Keep diffuse + normal; drop maps the web renderer won't use well.
      m.specularMap = null; m.emissiveMap = null;
      m.emissive?.setHex(0x000000); // Mixamo sets a grey glow that washes the colours out
      if (m.map) m.map.userData.mimeType = 'image/jpeg';
    }
  });
  // Wait for embedded textures to finish decoding before exporting.
  const imgs = [];
  model.traverse((c) => { if (c.isMesh) for (const m of [].concat(c.material)) for (const t of [m.map, m.normalMap]) if (t?.image) imgs.push(t.image); });
  await Promise.all(imgs.map((im) => (im.complete === false ? new Promise((r) => { im.onload = r; im.onerror = r; }) : null)));
  console.log('textures', imgs.map((i) => `${i.width}x${i.height}`).join(' '));
  model.scale.setScalar(0.01); // Mixamo is in centimetres; the game uses metres.
  const exporter = new GLTFExporter();
  const glb = await exporter.parseAsync(model, { binary: true, animations: model.animations, maxTextureSize: maxTex });
  const bytes = new Uint8Array(glb);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
window.ready = true;
