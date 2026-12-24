// Cheap shade where things meet the ground, for every graphics level (Medium and phones have no screen-space
// ambient occlusion: fx/ao.js is High only), at almost no cost:
//  - bakeAO(root): the foot of walls, buildings and props darker, fading out up them (BAKED.height m, or `of`
//    of the thing's height if it's short), down to BAKED.low at the very bottom. The height over each mesh's own
//    lowest point goes in a vertex attribute (exact along any face, however few vertices: it's linear), and the
//    material darkens by it in its shader: the light from the sky and bounced round (indirectDiffuse) most, the
//    sun's (`direct` of it) a little. A material without the attribute on some mesh isn't darkened there (the
//    missing attribute reads 0: "nothing baked").
//  - contactShadow(): a soft dark blob on the floor under something (characters: Character; props: bakeAO's
//    `blobs`), fading and spreading as it goes up off the floor.
// BAKED.k (0..1, all at once): less with the screen-space occlusion on (it would double it).
import * as THREE from 'three';

export const BAKED = { height: 0.8, of: 0.4, low: 0.45, direct: 0.3, k: { value: 1 }, blob: { size: 1.2, opacity: 0.42, fade: 2.2, spread: 0.6 } };

const patched = new WeakSet();
function patch(mat) {
  if (patched.has(mat) || mat.isShaderMaterial || mat.isMeshBasicMaterial || mat.transparent) return;
  patched.add(mat);
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.uniforms.bakedK = BAKED.k;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aoH;\nvarying vec2 vAoH;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAoH = aoH;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vAoH;\nuniform float bakedK;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float bakedAo = vAoH.y > 0.0 ? mix(1.0, mix(${BAKED.low.toFixed(3)}, 1.0, smoothstep(0.0, vAoH.y, vAoH.x)), bakedK) : 1.0;
        reflectedLight.indirectDiffuse *= bakedAo;
        reflectedLight.directDiffuse *= mix(1.0, bakedAo, ${BAKED.direct.toFixed(3)});`);
  };
  const key = mat.customProgramCacheKey?.bind(mat);
  mat.customProgramCacheKey = () => (key ? key() : '') + '|bakedAO';
  mat.needsUpdate = true;
}

const done = new WeakSet();
function bakeGeometry(g) {
  if (done.has(g) || !g.attributes.position) return !!g.attributes.aoH;
  done.add(g);
  g.computeBoundingBox();
  const bb = g.boundingBox, h = bb.max.y - bb.min.y;
  if (h < 0.25) return false; // (flat: a floor, a road, a rug)
  const fade = Math.min(BAKED.height, h * BAKED.of), pos = g.attributes.position, a = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { a[i * 2] = pos.getY(i) - bb.min.y; a[i * 2 + 1] = fade; }
  g.setAttribute('aoH', new THREE.BufferAttribute(a, 2));
  return true;
}

// Bakes the shade into the static meshes under root (not bodies, see-through or unlit things, nor the ground
// itself: anything taller than `maxH` m or wider than `maxW` m). blobs: also a contact shadow under each
// separate small prop (a child of `blobs` no wider than `blobW` m).
export function bakeAO(root, { maxH = 40, maxW = 80, blobs = null, blobW = 3.5, ground = null } = {}) {
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.userData.noAO || !o.geometry) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => !m || m.transparent || m.isShaderMaterial)) return;
    const g = o.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const bb = g.boundingBox, s = o.getWorldScale(_s);
    if ((bb.max.y - bb.min.y) * s.y > maxH || Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * Math.max(s.x, s.z) > maxW) return;
    if (!bakeGeometry(g)) return;
    for (const m of mats) patch(m);
    n++;
  });
  if (blobs) for (const c of blobs.children) {
    const bb = _b.setFromObject(c), w = Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z);
    if (!Number.isFinite(w) || w > blobW || w < 0.2) continue;
    const blob = contactShadow(w * 1.25);
    const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2, y = ground ? ground(cx, cz, bb.min.y + 0.3) : bb.min.y;
    blob.position.set(cx, y + 0.015, cz);
    blobs.parent?.add(blob);
  }
  return n;
}
const _s = new THREE.Vector3(), _b = new THREE.Box3();

// A soft dark round blob on the floor, `size` m across (its own material, for its own opacity).
let blobTex = null;
export function contactShadow(size = BAKED.blob.size) {
  if (!blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.45, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(_plane, new THREE.MeshBasicMaterial({
    map: blobTex, color: 0x000000, transparent: true, opacity: BAKED.blob.opacity, depthWrite: false, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.scale.setScalar(size); m.renderOrder = 1; m.userData.noAO = true; m.raycast = () => {};
  m.name = 'contact shadow';
  return m;
}
const _plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
