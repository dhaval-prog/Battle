// Impostors: a tree far away drawn as one picture of itself on a quad that turns to face the camera, in place
// of its thousands of triangles (world/instlod.js uses one as the furthest level).
//
// bakeImpostor() renders the model once, at load, with the scene's own lights, into a strip of pictures: one
// for each variant (a pine with all its needles, thinned, sparse, bare; a maple green, gold, orange-red), side
// on, from a direction across the sun so it is half lit, as a tree seen from anywhere is on average. The
// pictures keep the lit colour in linear light, so the game's tone mapping and haze treat them as they treat
// the models. impostorMaterial() draws them: the quad stands at each object's place, as wide and tall as the
// model at that object's size, upright and turned to the camera; its picture is chosen by the per-object
// value iCell, and it is cut out at the leaves' edges and fogged like everything else.
import * as THREE from 'three';

// parts: [{ geo, mat }] (the model, 1 unit = its own scale, foot at the origin). variants: per-object values
// for each picture, e.g. [{ iLeaf: 1 }, { iLeaf: 0.3 }]. cell: [w, h] pixels a picture.
export function bakeImpostor(renderer, scene, parts, { variants = [{}], cell = [256, 512] } = {}) {
  // The model's size.
  const box = new THREE.Box3(), b = new THREE.Box3();
  for (const p of parts) { if (!p.geo.boundingBox) p.geo.computeBoundingBox(); box.union(b.copy(p.geo.boundingBox)); }
  const halfW = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) * 1.02, y0 = box.min.y, y1 = box.max.y * 1.01;
  // A little scene: the model, the scene's lights (the sun as a direction), its sky light and environment.
  const tmp = new THREE.Scene();
  tmp.environment = scene.environment;
  // The sun: the shadow-casting (else the brightest) directional light. Any other directional light is the
  // game's fill, which shines from the camera's side: here it shines from the picture's camera.
  const dirs = [];
  scene.traverse((o) => {
    if (o.isDirectionalLight) dirs.push(o);
    else if (o.isHemisphereLight || o.isAmbientLight) tmp.add(o.clone());
  });
  const sun = dirs.find((o) => o.castShadow) ?? dirs.reduce((a, o) => (!a || o.intensity > a.intensity ? o : a), null);
  const sunDir = sun ? new THREE.Vector3().subVectors(sun.getWorldPosition(new THREE.Vector3()), sun.target.getWorldPosition(new THREE.Vector3())).normalize() : new THREE.Vector3(0.5, 1, 0.3).normalize();
  // Looking from across the sun (horizontal), so the picture is half in the sun.
  const side = new THREE.Vector3(-sunDir.z, 0, sunDir.x);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  for (const o of dirs) {
    const l = new THREE.DirectionalLight(o.color, o.intensity);
    l.position.copy(o === sun ? sunDir : side.clone().setY(0.04)).multiplyScalar(50); // (the fill: from the eye, a little above)
    tmp.add(l);
  }
  const D = 100; // (far enough that nothing near-camera kicks in: the leaves' fade, the darker near trees)
  const cam = new THREE.OrthographicCamera(-halfW, halfW, y1, y0, D - halfW * 2, D + halfW * 2);
  cam.position.copy(side).multiplyScalar(D);
  cam.up.set(0, 1, 0);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld();

  const n = variants.length;
  // Drawn into a target with a depth buffer, then copied into one without (kept: colour and its mip levels
  // only). (No multisampling: the pictures are only ever seen much smaller than this, from their mip levels.)
  const W = cell[0] * n, H = cell[1];
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, depthBuffer: true });
  const out = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  rt.texture.colorSpace = out.texture.colorSpace = THREE.LinearSRGBColorSpace;
  const meshes = [];
  for (const p of parts) {
    const geo = p.geo.clone();
    const m = new THREE.InstancedMesh(geo, p.mat, 1);
    m.setMatrixAt(0, new THREE.Matrix4());
    m.frustumCulled = false;
    meshes.push(m);
    tmp.add(m);
  }
  const prev = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadow: renderer.shadowMap.enabled };
  renderer.setRenderTarget(rt);
  // Cleared to nothing (black, no alpha): a texel's colour is then the leaves' colour times how much of it they
  // cover (the edges' samples averaged with black), as are its mip levels' averages; the material divides it
  // back out, so edges and far-off (small mip) pictures keep the leaves' own colour instead of darkening.
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.autoClear = false;
  renderer.shadowMap.enabled = false;
  for (let v = 0; v < n; v++) {
    for (const m of meshes) for (const [k, val] of Object.entries(variants[v])) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array([val]), 1);
      m.geometry.setAttribute(k, a);
    }
    rt.viewport.set(v * cell[0], 0, cell[0], cell[1]);
    rt.scissor.set(v * cell[0], 0, cell[0], cell[1]);
    rt.scissorTest = true;
    renderer.setRenderTarget(rt);
    renderer.render(tmp, cam);
  }
  rt.scissorTest = false;
  // The copy (as is: no blending, tone mapping or colour conversion).
  const copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: rt.texture, blending: THREE.NoBlending, toneMapped: false, depthTest: false, depthWrite: false }));
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  renderer.setRenderTarget(out);
  renderer.render(copy, flat);
  copy.geometry.dispose(); copy.material.dispose(); rt.dispose();
  renderer.setRenderTarget(prev.target);
  renderer.setClearColor(prev.color, prev.alpha);
  renderer.autoClear = prev.auto;
  renderer.shadowMap.enabled = prev.shadow;
  for (const m of meshes) { m.geometry.dispose(); m.dispose(); }
  return { texture: out.texture, target: out, cells: n, halfW, y0, y1 };
}

// The quad (foot at 0, 1 high, 1 wide, centred) and its material for a baked impostor.
export function impostorQuad() { return new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0); }
export function impostorMaterial(imp, { alphaTest = 0.42 } = {}) {
  const m = new THREE.MeshBasicMaterial({ map: imp.texture, alphaTest, fog: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb /= max(diffuseColor.a, 1e-3); // (the picture is stored times its cover)');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float iCell;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
vMapUv = vec2((floor(iCell + 0.5) + uv.x) / ${imp.cells.toFixed(1)}, uv.y);`)
      .replace('#include <project_vertex>', `
// Upright, turned to the camera (round the vertical only), as big as the model at this object's size.
vec3 iPos = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
float iSx = length(instanceMatrix[0].xyz), iSy = length(instanceMatrix[1].xyz), iSz = length(instanceMatrix[2].xyz);
vec3 iRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
iRight = normalize(vec3(iRight.x, 0.0, iRight.z) + vec3(1e-5, 0.0, 0.0));
float iW = ${(imp.halfW * 2).toFixed(4)} * 0.5 * (iSx + iSz), iY0 = ${imp.y0.toFixed(4)} * iSy, iH = ${(imp.y1 - imp.y0).toFixed(4)} * iSy;
vec3 iWorld = iPos + iRight * position.x * iW + vec3(0.0, iY0 + position.y * iH, 0.0);
vec4 mvPosition = viewMatrix * vec4(iWorld, 1.0);
gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => `impostor-${imp.cells}-${imp.halfW.toFixed(3)}-${imp.y0.toFixed(3)}-${imp.y1.toFixed(3)}`;
  return m;
}
