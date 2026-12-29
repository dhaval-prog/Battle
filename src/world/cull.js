// Culling each copy of the instanced scenery on the GPU: what's outside the view, or hidden behind the ground (a
// hill, the mountain, the sofa, the TV unit), isn't drawn at all; what's far is drawn as its impostor
// (world/impostor.js), cross-faded with the real model in between.
//
// WebGL 2 has no compute shaders, so the "compute" pass is a fragment shader over a small render target: one
// pixel per copy (64 across). Each pixel reads its copy's bounding sphere from a float texture, tests it against
// the six planes of the view, then against the horizon: rays from the camera to three points on the sphere's
// upper half (its top and either side), each marched over a heightmap of the map (the highest solid surface,
// shrunk so thin things, a rope bridge, don't hide what's under them). If the ground rises over all three rays,
// the copy is behind it. The answer is read back without stalling (readRenderTargetPixelsAsync, a frame or two
// late: the spheres are padded so nothing shows up late at an edge), then the CPU packs the copies that are
// drawn into the front of each InstancedMesh and sets its count.
//
// A copy that casts a shadow and is culled still has its shadow cast by its impostor (a mesh that writes no
// colour: shadow only), so a tree behind a hill or behind you still darkens the ground you can see.
import * as THREE from 'three';
import { DITHER } from './impostor.js';

export const CULL = {
  width: 64, // pixels across the pass (one per copy)
  steps: 24, // heightmap samples along each ray
  pad: 1.15, padM: 1.5, // the spheres grown by this much (and m) for the late answer
  rise: 0.35, // m the ground must be over a ray to hide it
  erode: 2, // cells the heightmap is shrunk by (thin things don't hide)
};

const VERT = 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
precision highp float;
uniform sampler2D uInst; uniform sampler2D uHeight;
uniform vec4 uBounds; // x0, z0, 1 / width, 1 / depth (m)
uniform vec3 uCam; uniform vec4 uPlanes[6]; uniform int uN; uniform float uRise;
out vec4 outColor;
float hAt(vec2 xz) {
  vec2 uv = (xz - uBounds.xy) * uBounds.zw;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return -1e5;
  return texture(uHeight, uv).r;
}
bool clearTo(vec3 t) {
  vec3 d = t - uCam;
  for (int i = 1; i < ${CULL.steps}; i++) {
    float s = (float(i) + 0.5) / ${CULL.steps + 1}.0;
    vec3 p = uCam + d * s;
    if (hAt(p.xz) > p.y + uRise) return false;
  }
  return true;
}
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy);
  int id = px.y * ${CULL.width} + px.x;
  if (id >= uN) { outColor = vec4(0.0); return; }
  vec4 s = texelFetch(uInst, px, 0);
  bool inView = true;
  for (int i = 0; i < 6; i++) if (dot(uPlanes[i].xyz, s.xyz) + uPlanes[i].w < -s.w) inView = false;
  bool seen = true;
  vec3 toC = s.xyz - uCam;
  if (dot(toC, toC) > s.w * s.w) {
    vec3 side = normalize(vec3(-toC.z, 0.0, toC.x) + vec3(1e-4, 0.0, 0.0)) * s.w * 0.7;
    vec3 top = s.xyz + vec3(0.0, s.w * 0.95, 0.0), up = s.xyz + vec3(0.0, s.w * 0.45, 0.0);
    seen = clearTo(top) || clearTo(up + side) || clearTo(up - side);
  }
  // r: drawn, g: in the view, b: hidden by the ground
  outColor = vec4(inView && seen ? 1.0 : 0.0, inView ? 1.0 : 0.0, seen ? 0.0 : 1.0, 1.0);
}`;

// A shader bit for a real model's cross-fade (forest materials): `attribute float iLod;` and the discard.
export const LOD_VERT = 'attribute float iLod; varying float vLod;';
export const LOD_VERT_SET = 'vLod = iLod;';
export const LOD_FRAG = `varying float vLod;\n${DITHER}`;
export const LOD_CUT = 'if (impDither() < vLod) discard;';

// A copy of a plain material that cross-fades with its impostor (iLod per copy).
export function lodMaterial(src) {
  const m = src.clone(), own = src.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    own?.call(src, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${LOD_VERT}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${LOD_VERT_SET}`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\n${LOD_FRAG}`).replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${LOD_CUT}`);
  };
  m.customProgramCacheKey = () => `lod-${src.customProgramCacheKey?.() ?? ''}-${src.type}`;
  return m;
}

// Send only the first n copies' values of an instanced attribute to the graphics card (the rest aren't drawn).
function used(a, n) {
  if (!a) return;
  if (n <= 0) return; // (nothing drawn: nothing to send; an empty range would send it all)
  a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}

export class Culler {
  // heightAt(x, z): the top of what's solid there (m); bounds: [x0, z0, x1, z1]; res: heightmap cells across.
  constructor(renderer, { heightAt, bounds, res = 160 }) {
    this.lodK = 1; // models hand over to their pictures this much sooner (<1) by the graphics profile
    this.renderer = renderer; this.sets = []; this.n = 0; this.flags = null; this.pending = false; this.frame = 0;
    this.stats = { objects: 0, drawn: 0, offView: 0, behind: 0, impostors: 0, tris: 0, trisDrawn: 0, trisBehind: 0, trisOffView: 0, ms: 0 };
    const [x0, z0, x1, z1] = bounds, nx = res, nz = Math.max(2, Math.round(res * (z1 - z0) / (x1 - x0)));
    const raw = new Float32Array(nx * nz), h = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) raw[j * nx + i] = heightAt(x0 + (i + 0.5) / nx * (x1 - x0), z0 + (j + 0.5) / nz * (z1 - z0));
    const r = CULL.erode; // (shrunk: the lowest round each cell)
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      let m = Infinity;
      for (let b = Math.max(0, j - r); b <= Math.min(nz - 1, j + r); b++) for (let a = Math.max(0, i - r); a <= Math.min(nx - 1, i + r); a++) m = Math.min(m, raw[b * nx + a]);
      h[j * nx + i] = m;
    }
    this.height = new THREE.DataTexture(h, nx, nz, THREE.RedFormat, THREE.FloatType);
    this.height.needsUpdate = true;
    this.heightRaw = { h, nx, nz, bounds };
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: { uInst: { value: null }, uHeight: { value: this.height }, uBounds: { value: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) }, uCam: { value: new THREE.Vector3() }, uPlanes: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uN: { value: 0 }, uRise: { value: CULL.rise } },
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.mat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._fr = new THREE.Frustum(); this._pm = new THREE.Matrix4();
  }

  // A set of copies: meshes (one InstancedMesh per part of the model, all the same copies), impostor (an
  // InstancedMesh of impostor quads, or none), near / far: m where it starts and ends handing over to the
  // impostor; shadow: a shadow-only impostor mesh for the copies culled (if they cast shadows); per: other
  // per-copy attributes to pack ([geometry attribute name]: on each mesh's geometry); tris: per copy. impostor
  // may be a list, with pick(i): which one copy i uses (the maples: green or orange).
  add({ name, meshes, impostor = null, pick = null, shadow = null, near = Infinity, far = Infinity, per = [], sphere }) {
    const base = meshes[0], n = base.count, src = Float32Array.from(base.instanceMatrix.array.subarray(0, n * 16));
    const col = base.instanceColor ? Float32Array.from(base.instanceColor.array.subarray(0, n * 3)) : null;
    const extra = per.map((k) => { const a = base.geometry.attributes[k]; return { k, size: a.itemSize, src: Float32Array.from(a.array.subarray(0, n * a.itemSize)) }; });
    // (each copy's bounding sphere: the model's, moved and scaled with it)
    if (!sphere) { base.geometry.computeBoundingSphere(); sphere = base.geometry.boundingSphere.clone(); for (const m of meshes) { m.geometry.computeBoundingSphere(); sphere.union(m.geometry.boundingSphere); } }
    const M = new THREE.Matrix4(), c = new THREE.Vector3(), centers = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      M.fromArray(src, i * 16); c.copy(sphere.center).applyMatrix4(M);
      centers.set([c.x, c.y, c.z, sphere.radius * M.getMaxScaleOnAxis() * CULL.pad + CULL.padM], i * 4);
    }
    const tris = meshes.reduce((t, m) => t + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
    const imps = impostor ? [impostor].flat() : [];
    for (const m of [...meshes, ...imps, shadow].filter(Boolean)) {
      m.frustumCulled = false; // (culled here, copy by copy)
      if (!m.geometry.attributes.iLod) m.geometry.setAttribute('iLod', new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    const set = { name, meshes, imps, pick: pick ?? (() => 0), shadow, near, far, n, src, col, extra, centers, tris, first: this.n, show: new Uint8Array(n), why: new Uint8Array(n) };
    this.sets.push(set); this.n += n;
    this._pack = null;
    return set;
  }

  // A single prop, culled whole (its .visible). If it casts a shadow, its sphere is grown by its height times
  // shadowReach, so it's only hidden when where its shadow falls is hidden too.
  addObject(obj, { name = obj.name, shadowReach = 1.5 } = {}) {
    if (!obj.visible) return null; // (hidden for its own reasons: a collision mesh; left alone)
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj), sp = box.getBoundingSphere(new THREE.Sphere());
    let tris = 0, cast = false;
    obj.traverse((o) => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (o.count ?? 1); cast ||= o.castShadow; } });
    const r = sp.radius * CULL.pad + CULL.padM + (cast ? (box.max.y - box.min.y) * shadowReach : 0);
    const set = { name, obj, meshes: [], imps: [], n: 1, centers: new Float32Array([sp.center.x, sp.center.y, sp.center.z, r]), tris, first: this.n, why: new Uint8Array(1) };
    this.sets.push(set); this.n += 1; this._pack = null;
    return set;
  }

  _build() {
    this.rt?.dispose(); this.inst?.dispose();
    const W = CULL.width, H = Math.max(1, Math.ceil(this.n / W)), d = new Float32Array(W * H * 4);
    for (const s of this.sets) d.set(s.centers, s.first * 4);
    this.inst = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); this.inst.needsUpdate = true;
    this.rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.buf = new Uint8Array(W * H * 4); this.flags = new Uint8Array(W * H * 4).fill(255);
    this.mat.uniforms.uInst.value = this.inst; this.mat.uniforms.uN.value = this.n;
    this._pack = true;
  }

  // Each frame: starts the GPU pass (unless the last one's answer isn't back), then packs every set by the newest
  // answer and the camera's distance.
  update(camera) {
    if (!this.n) return;
    if (!this._pack) this._build();
    const t0 = performance.now();
    if (!this.pending && !this.off) {
      const r = this.renderer, u = this.mat.uniforms;
      this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this._fr.setFromProjectionMatrix(this._pm);
      this._fr.planes.forEach((p, i) => u.uPlanes.value[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant));
      u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      const was = r.getRenderTarget(), shadows = r.shadowMap.autoUpdate, auto = r.autoClear;
      r.shadowMap.autoUpdate = false; r.autoClear = true;
      r.setRenderTarget(this.rt); r.render(this.scene, this.cam); r.setRenderTarget(was);
      r.shadowMap.autoUpdate = shadows; r.autoClear = auto;
      this.pending = true;
      const ask = this.frame;
      r.readRenderTargetPixelsAsync(this.rt, 0, 0, this.rt.width, this.rt.height, this.buf).then(() => {
        this.flags.set(this.buf); this.pending = false; this.answered = ask;
      }, () => { this.pending = false; this.off = true; }); // (no async read here: everything drawn)
    }
    this.frame++;
    // Repack only when there's a new answer or the camera has moved (a phone spends its time uploading what it
    // packs): standing still costs nothing.
    const cam = camera.getWorldPosition(this._cw ??= new THREE.Vector3());
    if (this.answered !== this._used || !this._at || this._at.distanceToSquared(cam) > 0.04 || this._dirty) {
      this._used = this.answered; (this._at ??= new THREE.Vector3()).copy(cam); this._dirty = false;
      this._apply(camera);
    }
    this.stats.ms = performance.now() - t0;
  }

  _apply(camera) {
    const f = this.flags, st = this.stats, cam = camera.getWorldPosition(this._c ??= new THREE.Vector3());
    Object.assign(st, { objects: 0, drawn: 0, offView: 0, behind: 0, impostors: 0, tris: 0, trisDrawn: 0, trisBehind: 0, trisOffView: 0 });
    for (const s of this.sets) {
      if (s.obj) { // (a single prop)
        const o = s.first * 4, vis = this.off || f[o] > 127, inView = this.off || f[o + 1] > 127;
        s.why[0] = vis ? 0 : inView ? 2 : 1; s.obj.visible = vis;
        st.objects++; st.tris += s.tris;
        if (vis) { st.drawn++; st.trisDrawn += s.tris; } else if (inView) { st.behind++; st.trisBehind += s.tris; } else { st.offView++; st.trisOffView += s.tris; }
        continue;
      }
      let nm = 0, ns = 0;
      const ni = s.imps.map(() => 0), sm = s.shadow?.instanceMatrix.array;
      for (let i = 0; i < s.n; i++) {
        if (s.gone?.[i]) { s.why[i] = 1; continue; } // (felled: not drawn, no shadow)
        const o = (s.first + i) * 4, vis = !this.off ? f[o] > 127 : true, inView = !this.off ? f[o + 1] > 127 : true;
        s.why[i] = vis ? 0 : inView ? 2 : 1; // (0 drawn, 1 off the view, 2 behind the ground)
        st.objects++; st.tris += s.tris;
        if (!vis) {
          if (inView) { st.behind++; st.trisBehind += s.tris; } else { st.offView++; st.trisOffView += s.tris; }
          if (sm) { sm.set(s.src.subarray(i * 16, i * 16 + 16), ns * 16); ns++; }
          continue;
        }
        st.drawn++;
        const c = s.centers, d = Math.hypot(c[i * 4] - cam.x, c[i * 4 + 1] - cam.y, c[i * 4 + 2] - cam.z);
        const t = s.imps.length ? THREE.MathUtils.clamp((d / this.lodK - s.near) / Math.max(1e-3, s.far - s.near), 0, 1) : 0; // (lodK: the graphics profile's, main.js)
        if (t < 1) { this._copy(s, i, nm, t); nm++; st.trisDrawn += s.tris; }
        if (t > 0) {
          const w = s.pick(i), m = s.imps[w], k = ni[w]++;
          m.instanceMatrix.array.set(s.src.subarray(i * 16, i * 16 + 16), k * 16);
          if (s.col && m.instanceColor) m.instanceColor.array.set(s.col.subarray(i * 3, i * 3 + 3), k * 3);
          m.geometry.attributes.iLod.array[k] = t; st.impostors++; st.trisDrawn += 2;
        }
      }
      for (const m of s.meshes) {
        m.count = nm; used(m.instanceMatrix, nm); used(m.geometry.attributes.iLod, nm);
        if (m.instanceColor) used(m.instanceColor, nm);
        for (const e of s.extra) if (m.geometry.attributes[e.k]) used(m.geometry.attributes[e.k], nm);
      }
      s.imps.forEach((m, w) => { m.count = ni[w]; used(m.instanceMatrix, ni[w]); used(m.geometry.attributes.iLod, ni[w]); if (m.instanceColor) used(m.instanceColor, ni[w]); });
      if (s.shadow) { s.shadow.count = ns; used(s.shadow.instanceMatrix, ns); }
      s.drawn = nm; s.imp = ni.reduce((a, b) => a + b, 0);
    }
  }

  // Copy i of the set drawing `mesh` gone (a tree felled: world/forestBreak.js) or back. False if no set draws it.
  hideCopy(mesh, i, gone = true) {
    const s = this.sets.find((t) => t.meshes?.includes(mesh));
    if (!s || i >= s.n) return false;
    (s.gone ??= new Uint8Array(s.n))[i] = gone ? 1 : 0;
    this._dirty = true;
    return true;
  }
  // Copy i's matrix (16 numbers) for now (a tree shaken by hits, leaning), or null: as it was placed.
  moveCopy(mesh, i, m) {
    const s = this.sets.find((t) => t.meshes?.includes(mesh));
    if (!s || i >= s.n) return false;
    s.orig ??= Float32Array.from(s.src);
    s.src.set(m ?? s.orig.subarray(i * 16, i * 16 + 16), i * 16);
    this._dirty = true;
    return true;
  }
  // Every copy as placed and drawn again (a new match).
  restoreCopies() {
    for (const s of this.sets) { if (s.orig) s.src.set(s.orig); s.gone = null; }
    this._dirty = true;
  }

  // (copy i of set s into slot k of its meshes: matrix, colour, the other attributes, how far handed over)
  _copy(s, i, k, t) {
    const mat = s.src.subarray(i * 16, i * 16 + 16);
    for (const m of s.meshes) {
      m.instanceMatrix.array.set(mat, k * 16);
      if (s.col && m.instanceColor) m.instanceColor.array.set(s.col.subarray(i * 3, i * 3 + 3), k * 3);
      for (const e of s.extra) { const a = m.geometry.attributes[e.k]; if (a) a.array.set(e.src.subarray(i * e.size, i * e.size + e.size), k * e.size); }
      m.geometry.attributes.iLod.array[k] = t;
    }
  }
}
