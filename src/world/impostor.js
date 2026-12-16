// Impostors: each object drawn from every side ahead of time, all of them packed into ONE texture, and far away
// drawn as a single camera-facing quad that shows the picture taken from the side the camera is on.
//
//  - ImpostorAtlas: add() each object (its parts: geometry and material), then bake() draws each from GRID x GRID
//    directions over the upper half of a sphere round it (hemi-octahedral: spread evenly, none wasted underneath)
//    into its own block of the one texture: its colour on the left of the block, its surface direction (normal)
//    on the right. Unlit, so it's lit in the game like everything else (the sun, shadows, the sky), whichever way
//    each copy is turned.
//  - impostorMaterial(): a MeshStandardMaterial whose vertex shader turns the quad to face the camera and works
//    out which pictures are nearest the camera's direction (in the copy's own frame: copies can be turned and
//    scaled), and whose fragment shader blends the four nearest (so it doesn't snap from one to the next as you
//    walk round) and lights the result with the baked normals. impostorDepth(): the same for the shadow pass, so
//    a far tree still casts its shadow.
//  - Near and far cross-fade (iLod, per copy: world/cull.js): the real model and the impostor share one dither
//    pattern, so as one gives up a pixel the other takes it: no pop, and nothing drawn twice.
import * as THREE from 'three';

// grid: pictures across and down for each object (grid x grid directions); cell: pixels up each picture (a big
// object; a small one, `small`, gets half; across: as much less as the object is narrower than it is tall from
// any side, a pine's pictures are slim), and the atlas's width, by graphics setting ('phone': Balanced on a phone,
// where the copies are small on a small screen and graphics memory is short: about 19 MB instead of 34).
export const IMPOSTOR = {
  grid: 8,
  cell: { high: 144, medium: 96, phone: 72, low: 56 },
  width: { high: 4096, medium: 4096, phone: 2048, low: 2048 },
  alphaTest: 0.45, pad: 1.04,
};

// A render target that is only read from now on: let its depth buffer go (it was only for drawing into it).
// It must never be drawn into again.
export function dropDepth(renderer, rt) {
  const p = renderer.properties.get(rt), gl = renderer.getContext(), rb = p.__webglDepthbuffer;
  if (!rb || !p.__webglFramebuffer) return;
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, p.__webglFramebuffer);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, null);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, null);
  renderer.state.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteRenderbuffer(rb); p.__webglDepthbuffer = null;
  rt.depthBuffer = false;
}

// The 4x4 dither (0..1) the real model and its impostor share: the model keeps a pixel while it's at or over
// the copy's iLod, the impostor takes it below.
export const DITHER = 'float impDither() { vec2 q = mod(floor(gl_FragCoord.xy), 4.0); return (mod(q.x * 2.0 + q.y * 3.0 + q.x * q.y, 4.0) * 4.0 + mod(q.x + q.y * 2.0, 4.0) + 0.5) / 16.0; }';

// The direction of picture (i, j) (0..grid-1), from the object's middle: hemi-octahedral.
function cellDir(i, j, n, out) {
  const u = ((i + 0.5) / n) * 2 - 1, v = ((j + 0.5) / n) * 2 - 1;
  const x = (u + v) / 2, z = (u - v) / 2, y = 1 - Math.abs(x) - Math.abs(z);
  return out.set(x, y, z).normalize();
}

// A material's colour (or, `normals`, its surface direction) as a picture: a copy that writes it out unlit. Its
// colour is stored as its square root (finer steps in the dark greens: squared again when read).
function bakeMaterial(mat, normals) {
  const m = mat.clone();
  const own = mat.onBeforeCompile, key = mat.customProgramCacheKey?.bind(mat);
  m.transparent = false; m.blending = THREE.NoBlending; m.depthWrite = true; m.depthTest = true;
  m.side = THREE.DoubleSide; m.fog = false; m.toneMapped = false;
  if (!m.alphaTest && (mat.alphaTest || mat.transparent || mat.alphaMap)) m.alphaTest = IMPOSTOR.alphaTest;
  m.onBeforeCompile = (sh, r) => {
    own?.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', normals
      ? '#include <dithering_fragment>\ngl_FragColor = vec4(normalize(inverseTransformDirection(normal, viewMatrix)) * 0.5 + 0.5, 1.0);'
      : '#include <dithering_fragment>\ngl_FragColor = vec4(sqrt(clamp(diffuseColor.rgb, 0.0, 1.0)), 1.0);');
  };
  m.customProgramCacheKey = () => `bake-${normals ? 'n' : 'c'}-${key ? key() : m.uuid}`;
  return m;
}

export class ImpostorAtlas {
  constructor(quality = 'high') {
    this.quality = quality; this.list = []; this.tex = null; this.rt = null;
  }

  // parts: [{ geo, mat }] in the object's own frame; scale: drawn this many times bigger (for materials that
  // depend on the height in the world, as the forest's paint does: the copies' size); small: half the pixels.
  // Returns its entry ({ rect, center, radius }: filled in by bake()).
  add(parts, { scale = 1, small = false, name = '' } = {}) {
    const box = new THREE.Box3();
    for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
    const sphere = box.getBoundingSphere(new THREE.Sphere()), c = sphere.center;
    // (a picture's half width: the farthest point from the upright axis through the middle, as the camera's
    // right is always level; its half height: the sphere's radius)
    let rH = 0;
    for (const p of parts) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) rH = Math.max(rH, Math.hypot(a.getX(i) - c.x, a.getZ(i) - c.z)); }
    const R = sphere.radius * IMPOSTOR.pad, ext = new THREE.Vector2(Math.min(R, rH * IMPOSTOR.pad), R);
    const ch = Math.round((IMPOSTOR.cell[this.quality] ?? IMPOSTOR.cell.high) * (small ? 0.5 : 1)), cw = Math.max(8, Math.round(ch * ext.x / ext.y));
    const e = { parts, scale, name, cw, ch, center: c.clone(), ext, rect: new THREE.Vector4(), atlas: this };
    this.list.push(e);
    return e;
  }

  // Packs the blocks (shelves, biggest first), then draws every object from every side into the one texture.
  bake(renderer) {
    const n = IMPOSTOR.grid, W = IMPOSTOR.width[this.quality] ?? IMPOSTOR.width.high;
    let x = 0, y = 0, shelf = 0;
    for (const e of [...this.list].sort((a, b) => b.ch - a.ch || b.cw - a.cw)) {
      const w = e.cw * n * 2, h = e.ch * n;
      if (x + w > W) { x = 0; y += shelf; shelf = 0; }
      e.px = [x, y]; x += w; shelf = Math.max(shelf, h);
    }
    const H = Math.ceil((y + shelf) / 4) * 4; // (WebGL 2: any size mipmaps)
    for (const e of this.list) e.rect.set(e.px[0] / W, e.px[1] / H, (e.cw * n * 2) / W, (e.ch * n) / H);
    const rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
    rt.texture.name = 'impostor_atlas';
    const was = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), auto: renderer.autoClear, shadows: renderer.shadowMap.autoUpdate };
    renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
    rt.scissorTest = false; rt.viewport.set(0, 0, W, H);
    renderer.setRenderTarget(rt); renderer.clear(true, true, true);
    rt.scissorTest = true;
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10), d = new THREE.Vector3();
    for (const e of this.list) {
      const scene = new THREE.Scene(), meshes = { c: [], n: [] };
      for (const p of e.parts) for (const k of ['c', 'n']) {
        const m = new THREE.Mesh(p.geo, bakeMaterial(p.mat, k === 'n'));
        m.scale.setScalar(e.scale); m.frustumCulled = false;
        scene.add(m); meshes[k].push(m);
      }
      const R = e.ext.y * e.scale, X = e.ext.x * e.scale, mid = e.center.clone().multiplyScalar(e.scale);
      Object.assign(cam, { left: -X, right: X, top: R, bottom: -R, near: R * 0.01, far: R * 4 }); cam.updateProjectionMatrix();
      for (const [k, x0] of [['c', 0], ['n', e.cw * n]]) {
        for (const m of meshes.c) m.visible = k === 'c';
        for (const m of meshes.n) m.visible = k === 'n';
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          cellDir(i, j, n, d);
          cam.position.copy(mid).addScaledVector(d, R * 2); cam.up.set(0, 1, 0);
          if (Math.abs(d.y) > 0.999) cam.up.set(0, 0, -1); // (straight down: any up will do)
          cam.lookAt(mid); cam.updateMatrixWorld();
          const px = e.px[0] + x0 + i * e.cw, py = e.px[1] + j * e.ch;
          rt.viewport.set(px, py, e.cw, e.ch); rt.scissor.set(px, py, e.cw, e.ch);
          renderer.setRenderTarget(rt);
          renderer.clear(true, true, true);
          renderer.render(scene, cam);
        }
      }
      for (const m of [...meshes.c, ...meshes.n]) m.material.dispose();
    }
    rt.scissorTest = false; rt.viewport.set(0, 0, W, H); rt.scissor.set(0, 0, W, H);
    renderer.setRenderTarget(was.target);
    renderer.setClearColor(was.color, was.alpha); renderer.autoClear = was.auto; renderer.shadowMap.autoUpdate = was.shadows;
    dropDepth(renderer, rt); // (the atlas is only read from now on: its depth buffer, as big as the atlas, goes)
    this.rt = rt; this.tex = rt.texture; this.size = [W, H];
    for (const e of this.list) delete e.parts; // (their geometry and materials stay with their owners)
    return this;
  }
}

// The vertex part shared by the drawn and the shadow materials: the quad turned to the camera (or the light),
// the four nearest pictures and how much of each, and the cross-fade.
const VERT_HEAD = `
uniform vec3 uImpCenter; uniform vec2 uImpExt; uniform float uImpGrid;
attribute float iLod;
varying vec2 vImpUV; varying vec4 vImpCell; varying mat3 vImpRot; varying float vLod;
vec2 impEncode(vec3 d) {
  d.y = max(d.y, 0.0); d /= (abs(d.x) + abs(d.y) + abs(d.z));
  return vec2(d.x + d.z, d.x - d.z);
}`;
const VERT_BODY = `
  mat4 impM = modelMatrix * instanceMatrix;
  vec3 impC = (impM * vec4(uImpCenter, 1.0)).xyz;
  vec3 impS = vec3(length(impM[0].xyz), length(impM[1].xyz), length(impM[2].xyz));
  mat3 impR = mat3(impM[0].xyz / impS.x, impM[1].xyz / impS.y, impM[2].xyz / impS.z);
  vec3 impW = normalize(cameraPosition - impC);
  vec3 impL = normalize((transpose(impR) * impW) / impS); // (the camera's direction in the copy's own frame)
  vec2 impG = clamp((impEncode(impL) * 0.5 + 0.5) * uImpGrid - 0.5, 0.0, uImpGrid - 1.0);
  vec2 impF = min(floor(impG), uImpGrid - 2.0);
  vImpCell = vec4(impF, impG - impF);
  vImpRot = impR; vLod = iLod;
  vec3 impX = cross(vec3(0.0, 1.0, 0.0), impW);
  impX = length(impX) < 1e-3 ? impR[0] : normalize(impX);
  vec3 impY = cross(impW, impX);
  vec3 impP = impC + impX * position.x * uImpExt.x * impS.x + impY * position.y * uImpExt.y * max(impS.y, impS.x);
  vImpUV = position.xy;
  vec4 impWorld = vec4(impP, 1.0);
`;
const FRAG_HEAD = `
uniform sampler2D uImpTex; uniform float uImpGrid; uniform vec4 uImpRect;
varying vec2 vImpUV; varying vec4 vImpCell; varying mat3 vImpRot; varying float vLod;
${DITHER}
vec4 impAt(vec2 cell, float half_) {
  vec2 uv = (cell + clamp(vImpUV * 0.5 + 0.5, 0.004, 0.996)) / uImpGrid;
  return texture2D(uImpTex, uImpRect.xy + vec2(uv.x * 0.5 + half_, uv.y) * uImpRect.zw);
}
vec4 impSample(float half_) {
  vec2 c = vImpCell.xy, f = vImpCell.zw;
  vec4 a = impAt(c, half_), b = impAt(c + vec2(1.0, 0.0), half_), d = impAt(c + vec2(0.0, 1.0), half_), e = impAt(c + vec2(1.0, 1.0), half_);
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}`;
const CUT = 'if (impDither() >= vLod) discard;'; // (the real model has this pixel)

// (back: the shadow's quad set back from the light by the object's half width, so the drawn quad never falls
// in its own shadow: a hard light and dark seam across it)
function addVertex(sh, u, back = false) {
  Object.assign(sh.uniforms, u);
  sh.vertexShader = VERT_HEAD + '\n' + sh.vertexShader
    .replace('#include <project_vertex>', `#include <project_vertex>\n${VERT_BODY}${back ? '  impWorld.xyz -= impW * uImpExt.x * impS.x;\n' : ''}\n  mvPosition = viewMatrix * impWorld;\n  gl_Position = projectionMatrix * mvPosition;`)
    .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n  worldPosition = impWorld;');
}
const uniformsOf = (e) => ({ uImpTex: { value: e.atlas.tex }, uImpCenter: { value: e.center }, uImpExt: { value: e.ext }, uImpGrid: { value: IMPOSTOR.grid }, uImpRect: { value: e.rect } });

// The drawn material. e: an atlas entry; post(shader): more changes (the forest's colour grade: the world position
// is impWorld, in the vertex shader after the quad is placed).
export function impostorMaterial(e, { post = null, roughness = 0.9, key = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness, metalness: 0, side: THREE.DoubleSide });
  const u = uniformsOf(e);
  m.onBeforeCompile = (sh) => {
    addVertex(sh, u);
    sh.fragmentShader = FRAG_HEAD + '\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `{
  ${CUT}
  vec4 impC4 = impSample(0.0);
  if (impC4.a < ${IMPOSTOR.alphaTest.toFixed(2)}) discard;
  vec3 impRGB = impC4.rgb / max(impC4.a, 1e-3); // (the empty background is black: divided out)
  diffuseColor.rgb *= impRGB * impRGB;
}`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
  { vec4 impN = impSample(0.5); vec3 nw = normalize(vImpRot * (impN.xyz / max(impN.a, 1e-3) * 2.0 - 1.0)); normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz); }`);
    post?.(sh);
  };
  m.customProgramCacheKey = () => `impostor-${key}`;
  m.userData.impostor = u;
  return m;
}

// Its shadow: the same quad (turned to the light) and the same cut-out.
export function impostorDepth(e, key = '') {
  const m = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
  const u = uniformsOf(e);
  m.onBeforeCompile = (sh) => {
    addVertex(sh, u, true);
    sh.fragmentShader = FRAG_HEAD + '\n' + sh.fragmentShader.replace('#include <map_fragment>', `{ ${CUT} if (impSample(0.0).a < ${IMPOSTOR.alphaTest.toFixed(2)}) discard; }`);
  };
  m.customProgramCacheKey = () => `impostor-depth-${key}`;
  return m;
}

// An instanced quad for up to `count` copies, drawn with the impostor (its iLod: 1, all impostor, by default).
export function impostorMesh(e, count, opts = {}) {
  const g = new THREE.PlaneGeometry(2, 2);
  g.setAttribute('iLod', new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1));
  const m = new THREE.InstancedMesh(g, impostorMaterial(e, opts), count);
  m.customDepthMaterial = impostorDepth(e, opts.key);
  m.frustumCulled = false; // (the quad is placed in its shader: world/cull.js culls each copy)
  m.receiveShadow = true;
  m.name = `impostor_${e.name}`;
  return m;
}
