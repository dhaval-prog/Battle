// The game's look: late-afternoon light and a stylised (toon) world to match the cartoon characters.
//  - Light: a warm, low sun from the window side, so the walls and furniture throw long, crisp shadows across
//    the room; the shade lit by a cool sky fill (world/field.js takes LOOK.sun and LOOK.sky).
//  - The world in the characters' style (toonify): its standard materials made into toon ones, a few flat
//    bands of light and shade (LOOK.ramp), the colours a little richer, and anything darker than LOOK.floor as
//    it looks (colour x texture x vertex colours) brought up to it (the room's old look leant on reflections a
//    toon material doesn't have: the TV unit and sofas went black without them); and the big pieces (the furniture, the container) get a
//    thin dark outline (an inflated shell drawn from behind, outlineShell).
import * as THREE from 'three';

export const LOOK = {
  sun: { color: 0xffc58a, intensity: 4.4, offset: [-26, 30, -20] }, // offset: towards the sun (m): about 43 degrees up
  sky: { color: 0xcad8ff, ground: 0x625650, intensity: 0.84 }, // (a little less, a little cooler: the shade reads cooler against the sun)
  fill: { color: 0xaec8ff, intensity: 0.34 }, // the soft light from the camera's side (main.js fill)
  env: 0.3, // reflections (scene.environmentIntensity)
  exposure: 0.95,
  ramp: [150, 188, 226, 255], // the toon bands, shade to full light
  saturate: 1.15, // colours this much richer
  floor: 0.14, // the least a material's brightness may be as it looks (linear luminance; up to 30x brighter)
  outline: { color: 0x2a1c16, width: 0.025 }, // m
  rim: { color: 0xffdb9e, power: 2.6, strength: 0.7 }, // the player's soft rim light (rimLight): the sun's colour round the edges
};

let ramp = null;
export function toonRamp() {
  if (ramp) return ramp;
  const d = new Uint8Array(LOOK.ramp.length * 4);
  LOOK.ramp.forEach((v, i) => d.set([v, v, v, 255], i * 4));
  ramp = new THREE.DataTexture(d, LOOK.ramp.length, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.needsUpdate = true;
  return ramp;
}

// How a texture looks on average (linear RGB): read off a canvas, or for a compressed one (the room's KTX2
// textures) drawn into a tiny target on the graphics card and read back (applyLook gives the renderer).
let gpu = null;
function gpuAverage(tex) {
  if (!gpu?.renderer) return null;
  if (!gpu.rt) {
    gpu.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.FloatType });
    gpu.mat = new THREE.MeshBasicMaterial({ toneMapped: false });
    gpu.scene = new THREE.Scene();
    gpu.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), gpu.mat));
    gpu.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 2);
    gpu.cam.position.z = 1;
  }
  const R = gpu.renderer, prev = R.getRenderTarget(), px = new Float32Array(64);
  gpu.mat.map = tex; gpu.mat.needsUpdate = true;
  R.setRenderTarget(gpu.rt); R.render(gpu.scene, gpu.cam); R.readRenderTargetPixels(gpu.rt, 0, 0, 4, 4, px); R.setRenderTarget(prev);
  gpu.mat.map = null;
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < 64; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
  return Number.isFinite(r + g + b) ? new THREE.Color(r / 16, g / 16, b / 16) : null;
}
const avgs = new WeakMap();
function textureAverage(tex) {
  const img = tex?.image;
  if (!img) return null;
  if (avgs.has(img)) return avgs.get(img);
  let c = null;
  try {
    if (tex.isCompressedTexture || typeof document === 'undefined') throw 0;
    const k = document.createElement('canvas'); k.width = k.height = 8;
    const g = k.getContext('2d'); g.drawImage(img, 0, 0, 8, 8);
    const d = g.getImageData(0, 0, 8, 8).data; let r = 0, gg = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; }
    c = new THREE.Color().setRGB(r / 64 / 255, gg / 64 / 255, b / 64 / 255, tex.colorSpace === THREE.SRGBColorSpace ? THREE.SRGBColorSpace : THREE.LinearSRGBColorSpace);
  } catch { try { c = gpuAverage(tex); } catch { c = null; } }
  avgs.set(img, c);
  return c;
}
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

const _hsl = {}, _c = new THREE.Color();
// A standard (or physical) material as a toon one: the same colour (richer; a dark one brought up to LOOK.floor),
// textures and glow. vc: the average of the vertex colours it's drawn with (1 if none).
export function toonMaterial(m, vc = 1) {
  if (!m?.isMeshStandardMaterial || m.transparent || !m.visible || !m.colorWrite) return m; // (not glass, nor what isn't drawn)
  const t = new THREE.MeshToonMaterial({
    name: m.name, color: m.color.clone(), map: m.map, gradientMap: toonRamp(), alphaMap: m.alphaMap, alphaTest: m.alphaTest,
    emissive: m.emissive.clone(), emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity,
    side: m.side, vertexColors: m.vertexColors, flatShading: m.flatShading,
    bumpMap: m.bumpMap, bumpScale: m.bumpScale, normalMap: m.normalMap, normalScale: m.normalScale?.clone(),
  });
  t.color.getHSL(_hsl);
  t.color.setHSL(_hsl.h, Math.min(1, _hsl.s * LOOK.saturate), _hsl.l);
  _c.copy(t.color);
  const tex = textureAverage(m.map);
  if (tex) _c.multiply(tex);
  const L = lum(_c) * (m.vertexColors ? vc : 1);
  if (L < LOOK.floor) t.color.multiplyScalar(Math.min(30, LOOK.floor / Math.max(L, 1e-3)));
  t.userData = { ...m.userData };
  if (m.userData.keepShader) { t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey; } // (a material's own shader touches, e.g. town.js's brick)
  return t;
}

// Every mesh under root (skinned ones too, unless skipSkinned) made toon; materials shared stay shared.
export function toonify(root, { skip = null } = {}) {
  // (each material's vertex colours, on average over the meshes drawn with it)
  const vcs = new Map();
  root.traverse((o) => {
    const c = o.isMesh && o.geometry.attributes.color;
    if (!c || o.userData.outline || skip?.(o)) return;
    let sum = 0; const n = Math.min(c.count, 4000), step = c.count / n;
    for (let i = 0; i < n; i++) { const j = Math.floor(i * step); _c.setRGB(c.getX(j), c.getY(j), c.getZ(j)); sum += lum(_c); }
    for (const m of [].concat(o.material)) { const v = vcs.get(m) ?? [0, 0]; v[0] += sum / n; v[1]++; vcs.set(m, v); }
  });
  const done = new Map();
  const conv = (m) => { if (!done.has(m)) { const v = vcs.get(m); done.set(m, toonMaterial(m, v ? v[0] / v[1] : 1)); } return done.get(m); };
  root.traverse((o) => {
    if (!o.isMesh || o.userData.outline || skip?.(o)) return;
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
}

// The outline: the mesh's own geometry (so a grenade's hole cut in it cuts the outline too), pushed out along its
// normals and drawn from behind, flat dark. Lambert (not basic) so the furniture's fade (main.js fadeMaterial)
// can be put on it like any other. Added as a child of the mesh; ghost (nothing collides with it).
const outlineMats = new Map();
export function outlineShell(mesh) {
  if (!mesh.geometry?.attributes.normal || mesh.matrixWorld.determinant() < 0) return null; // (mirrored: inside out)
  if ([].concat(mesh.material).some((m) => !m.visible || !m.colorWrite || m.transparent)) return null; // (nothing drawn to outline)
  const s = mesh.getWorldScale(new THREE.Vector3()), w = LOOK.outline.width / Math.max(1e-4, (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3);
  const key = w.toFixed(5);
  let mat = outlineMats.get(key);
  if (!mat) {
    mat = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: LOOK.outline.color, side: THREE.BackSide });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uOutline = { value: w };
      sh.vertexShader = 'uniform float uOutline;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(objectNormal) * uOutline;');
    };
    mat.customProgramCacheKey = () => 'outline1';
    outlineMats.set(key, mat);
  }
  let shell;
  if (mesh.isInstancedMesh) { shell = new THREE.InstancedMesh(mesh.geometry, mat, mesh.count); shell.instanceMatrix = mesh.instanceMatrix; shell.frustumCulled = mesh.frustumCulled; shell.boundingSphere = mesh.boundingSphere; }
  else shell = new THREE.Mesh(mesh.geometry, mat);
  shell.name = mesh.name + '_outline';
  shell.userData = { outline: true, ghost: true, noAO: true };
  shell.castShadow = false;
  shell.receiveShadow = false;
  mesh.add(shell);
  return shell;
}

// The lights' and renderer's settings for the look (the sun and sky are made with them: world/field.js).
export function applyLook({ scene, renderer, fill }) {
  gpu = { renderer };
  scene.environmentIntensity = LOOK.env;
  renderer.toneMappingExposure = LOOK.exposure;
  if (fill) { fill.color.set(LOOK.fill.color); fill.intensity = LOOK.fill.intensity; }
}

// A soft rim of warm light round the player's outline (the edges facing away from the camera), so the body
// stands out against the bright room. Each of its meshes gets its own copy of its material, the rim added to
// what it gives off (the CPU soldiers sharing the same materials stay as they are). Called again as things are
// added (a gun picked up): what has it already is left alone.
const rimmed = new WeakSet();
export function rimLight(root, { skip = null } = {}) {
  const { color, power, strength } = LOOK.rim, c = new THREE.Color(color);
  const glsl = `{ float rimF = 1.0 - saturate(dot(normalize(normal), normalize(vViewPosition)));
    totalEmissiveRadiance += vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)}) * pow(rimF, ${power.toFixed(2)}) * ${strength.toFixed(2)}; }
#include <lights_fragment_begin>`;
  root.traverse((o) => {
    if (!o.isMesh || skip?.(o)) return;
    const one = (m) => {
      if (!m || rimmed.has(m) || !('emissive' in m)) return m;
      const n = m.clone(), prev = m.onBeforeCompile, key = m.customProgramCacheKey;
      n.onBeforeCompile = (sh, r) => {
        prev?.call(n, sh, r);
        sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', glsl);
      };
      n.customProgramCacheKey = () => key.call(m) + '|rim';
      rimmed.add(n);
      return n;
    };
    o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
  });
}
