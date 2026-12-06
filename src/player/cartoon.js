// Cartoon look for the characters and what they carry: cel shading (flat colours in a lit, a mid and a
// shade band, with no soft gradients), the texture's fine detail smoothed into flat patches, a slightly
// bolder colour, a light rim on the edges and a thin dark outline.
import * as THREE from 'three';
import { useDualQuatSkinning } from './dqskin.js';

const OUTLINE = 0.005; // outline thickness (m) close up: on screen it's at most OUTLINE_PX
const FINE = /hair|eye|lash|brow/i; // thin cards cut out by their texture
const HEAD = /head|face|eye|hair|lash|brow|teeth|tongue/i; // the head and face keep the model's own look

// Colour from a smaller mip (detail smoothed away); the cut-out edges (hair, lashes) from the full one.
const CEL_MAP = /* glsl */`
#ifdef USE_MAP
  diffuseColor *= vec4(texture2D(map, vMapUv, CEL_SMOOTH).rgb, texture2D(map, vMapUv).a);
#endif`;
// Light from a key light fixed up and to the left of the view, so the character reads the same from every
// side, in three hard bands.
const CEL_FRAG = /* glsl */`
  {
    vec3 base = diffuseColor.rgb;
    float l = dot(base, vec3(0.299, 0.587, 0.114));
    base = clamp(mix(vec3(l), base, 1.25) * 1.1, 0.0, 1.0);
    float ndl = dot(normal, normalize(vec3(-0.45, 0.65, 0.6)));
    float band = mix(0.6, 0.82, smoothstep(-0.22, -0.18, ndl));
    band = mix(band, 1.0, smoothstep(0.38, 0.42, ndl));
    vec3 c = base * band;
    float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
    c += smoothstep(0.78, 0.82, rim) * 0.1;
    outgoingLight = clamp(c, 0.0, 1.0);
  }
  #include <opaque_fragment>`;

function celMaterial(old, skinned, smooth) {
  const m = new THREE.MeshLambertMaterial({
    map: old.map ?? null,
    color: old.color ? old.color.clone() : new THREE.Color(1, 1, 1),
    transparent: old.transparent, opacity: old.opacity, depthWrite: old.depthWrite, side: old.side,
    alphaTest: old.alphaTest,
  });
  m.name = (old.name || '') + ' cartoon';
  m.defines = { CEL_SMOOTH: smooth.toFixed(1) };
  m.toneMapped = false; // (the colours as they are)
  m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', CEL_MAP).replace('#include <opaque_fragment>', CEL_FRAG); };
  m.customProgramCacheKey = () => 'cel';
  if (skinned) useDualQuatSkinning(m);
  return m;
}

// The outline: the same mesh drawn again, back faces only, pushed out along its normals by a set number of
// pixels on screen (not a set width in metres, which at a distance thins to less than a pixel and breaks
// into dots). It's thin (OUTLINE_PX), a soft dark grey rather than solid black, and fades out with distance
// instead of breaking up. It pushes along normals averaged over the corners that share a point, so a seam
// in the model (where the normals split) doesn't open a gap in the line.
const OUTLINE_PX = 1.1; // CSS pixels, at most
const _view = { value: new THREE.Vector2(1, 1) }, _dpr = { value: 1 }, _buf = new THREE.Vector2();
function outlineMaterial(skinned, width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x0d1014, side: THREE.BackSide, toneMapped: false, transparent: true, opacity: 0.62, depthWrite: false });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uView = _view; sh.uniforms.uDpr = _dpr;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 outlineNormal;\nuniform vec2 uView;\nuniform float uDpr;\nvarying float vOutA;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = outlineNormal;')
      .replace('#include <project_vertex>', `#include <project_vertex>
	{
		#ifdef USE_SKINNING
			vec3 oN = objectNormal;
		#else
			vec3 oN = outlineNormal;
		#endif
		vec2 d = (projectionMatrix * vec4(normalize(normalMatrix * oN), 0.0)).xy;
		float dl = length(d);
		// (how many pixels the line's width in metres would be here; the line never goes under a pixel, it fades)
		float worldPx = ${width.toFixed(5)} * projectionMatrix[1][1] * 0.5 * uView.y / max(gl_Position.w, 1e-4);
		float px = max(1.0, min(${OUTLINE_PX.toFixed(2)} * uDpr, worldPx));
		vOutA = clamp(worldPx / 1.2, 0.0, 1.0);
		if (dl > 1e-5) gl_Position.xy += d / dl * px * 2.0 / uView * gl_Position.w;
	}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vOutA;')
      .replace('#include <opaque_fragment>', 'diffuseColor.a *= vOutA;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => `outline2-${skinned}-${width.toFixed(5)}`;
  if (skinned) useDualQuatSkinning(m);
  return m;
}
// Normals averaged over every corner at the same point (once per geometry).
function smoothNormals(geo) {
  if (geo.attributes.outlineNormal) return;
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count;
  const out = new Float32Array(n * 3);
  if (!nor) { geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3)); return; }
  const sums = new Map(), key = new Array(n);
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    key[i] = k;
    let v = sums.get(k);
    if (!v) sums.set(k, (v = [0, 0, 0]));
    v[0] += nor.getX(i); v[1] += nor.getY(i); v[2] += nor.getZ(i);
  }
  for (let i = 0; i < n; i++) {
    const v = sums.get(key[i]), l = Math.hypot(v[0], v[1], v[2]) || 1;
    out[i * 3] = v[0] / l; out[i * 3 + 1] = v[1] / l; out[i * 3 + 2] = v[2] / l;
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
}
// (the screen's size in drawn pixels, for the line's width; read as each outline is drawn)
function outlineView(renderer) {
  renderer.getDrawingBufferSize(_buf);
  _view.value.copy(_buf);
  _dpr.value = renderer.getPixelRatio();
}

// Turns everything under root to the cartoon look, except the head and face (keep: meshes left as they are).
// cel: false keeps the model's own materials (textures, metal, surface detail) and adds only the outline.
export function cartoon(root, { keep = HEAD, cel = true } = {}) {
  const meshes = [], _s = new THREE.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((o) => { if (o.isMesh && !o.userData.outline && !o.userData.cartoon && !keep.test(o.name)) meshes.push(o); });
  for (const o of meshes) {
    // Only lit, solid surfaces: glass, the muzzle flash and other glowing or see-through things keep their look.
    const mats = [].concat(o.material);
    if (mats.some((m) => m.transparent || m.blending !== THREE.NormalBlending || !(m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshLambertMaterial))) continue;
    const skinned = !!o.isSkinnedMesh;
    o.userData.cartoon = true;
    // (hair and lashes only lightly smoothed: a small mip would mix in the dark see-through pixels round them)
    const smooth = FINE.test(o.name) || mats.some((m) => m.alphaTest > 0) ? 1 : 3;
    if (cel) o.material = Array.isArray(o.material) ? o.material.map((m) => celMaterial(m, skinned, smooth)) : celMaterial(o.material, skinned, smooth);
    const width = OUTLINE * root.getWorldScale(_s).x; // (in metres, in the world)
    smoothNormals(o.geometry);
    const line = skinned ? new THREE.SkinnedMesh(o.geometry, outlineMaterial(true, width)) : new THREE.Mesh(o.geometry, outlineMaterial(false, width));
    if (skinned) line.bind(o.skeleton, o.bindMatrix);
    line.userData.outline = true;
    line.frustumCulled = false;
    line.castShadow = false;
    line.raycast = () => {}; // (shots hit the body, not its outline)
    line.onBeforeRender = outlineView;
    o.add(line);
  }
}
