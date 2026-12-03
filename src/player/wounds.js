// Wounds on the body: torn cloth where a bullet or grenade fragment hit, with blood soaking out
// around it. Painted into a mask in the body texture's UV space and blended in by the body's
// own material:
//   R: torn cloth (a ragged hole showing skin, with a frayed, darker edge) - stays for good
//   G: blood (strongest at the wound, fading outwards)            - cleared by a bandage
// How far the blood has spread follows the health lost (setBlood).
// Finding the spot: on a hit, a sample of the body's vertices is skinned to their current
// pose and the one nearest the shot's line, closest to where it came from, is the hit.
import * as THREE from 'three';

const STRIDE = 3; // every 3rd vertex is a candidate hit spot (~16k on the soldier)

// Small seeded random, so a wound redraws the same after the blood is cleared.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Wounds {
  // mesh: the body SkinnedMesh (its material gets the wound blend); size: mask size in pixels.
  constructor(mesh, { size = 1024 } = {}) {
    this.mesh = mesh;
    this.size = size;
    this.list = []; // { u, v, r (hole radius, px), bleed (blood radius, px), seed, blood }
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = size;
    this.ctx = this.canvas.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.flipY = false; // glTF UVs: v = 0 at the top of the image
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.generateMipmaps = false;
    this.tex.minFilter = THREE.LinearFilter;
    this._paint();
    this.uniforms = { woundMap: { value: this.tex }, bloodAmt: { value: 0 } };

    // Candidate vertices and their UVs.
    const g = mesh.geometry;
    const pos = g.attributes.position, uv = g.attributes.uv;
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const n = Math.floor(pos.count / STRIDE);
    this.n = n;
    this.bind = new Float32Array(n * 3); // positions after the bind matrix
    this.uv = new Float32Array(n * 2);
    this.si = new Uint16Array(n * 4);
    this.sw = new Float32Array(n * 4);
    this.world = new Float32Array(n * 3); // filled on each hit
    const v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const i = k * STRIDE;
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix);
      this.bind.set([v.x, v.y, v.z], k * 3);
      this.uv[k * 2] = uv.getX(i);
      this.uv[k * 2 + 1] = uv.getY(i);
      for (let j = 0; j < 4; j++) {
        this.si[k * 4 + j] = si.getComponent(i, j);
        this.sw[k * 4 + j] = sw.getComponent(i, j);
      }
    }
    this._bones = null;
    this._addToMaterial(mesh);
  }

  // The body material blends the mask in (diffuse colour and roughness).
  _addToMaterial(mesh) {
    const mat = mesh.material.clone(); // the face and eyes may share the original
    mat.name = (mat.name || 'body') + '+wounds';
    const prev = mat.onBeforeCompile;
    const U = this.uniforms;
    mat.onBeforeCompile = (sh, r) => {
      prev?.call(mat, sh, r);
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
uniform sampler2D woundMap;
uniform float bloodAmt;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y);
}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
  vec4 wnd = texture2D(woundMap, vMapUv);
  // Torn cloth: a hole (skin, shadowed towards its edge) inside a darker, frayed rim.
  float wHole = smoothstep(0.58, 0.68, wnd.r);
  float wRim = smoothstep(0.1, 0.5, wnd.r) * (1.0 - wHole);
  vec3 wSkin = vec3(0.36, 0.19, 0.14) * mix(0.35, 1.0, smoothstep(0.68, 0.95, wnd.r));
  diffuseColor.rgb *= 1.0 - wRim * 0.75;
  diffuseColor.rgb = mix(diffuseColor.rgb, wSkin, wHole);
  // Blood: spreads further out as more health is lost; darker and thicker near the wound.
  // The soak's edge wanders with the weave (noise), and it is heavier towards the wound.
  float wN = wNoise(vMapUv * 180.0) * 0.6 + wNoise(vMapUv * 520.0) * 0.4;
  float wEdge = mix(0.8, 0.1, bloodAmt) + (wN - 0.5) * 0.25;
  float wBlood = smoothstep(wEdge, wEdge + 0.1, wnd.g);
  float wSoak = mix(0.6, 0.95, smoothstep(0.25, 0.85, wnd.g));
  vec3 wBloodCol = mix(vec3(0.11, 0.006, 0.004), vec3(0.03, 0.0, 0.001), smoothstep(0.3, 1.0, wnd.g));
  diffuseColor.rgb = mix(diffuseColor.rgb, wBloodCol, wBlood * wSoak);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 1.0, wRim * 0.5);
  roughnessFactor = mix(roughnessFactor, 0.25, wBlood * smoothstep(0.3, 0.8, wnd.g)); // wet near the wound`);
    };
    const key = mat.customProgramCacheKey?.bind(mat);
    mat.customProgramCacheKey = () => (key ? key() : '') + '|wounds';
    mesh.material = mat;
    this.material = mat;
  }

  // Current world positions of the candidate vertices.
  _skin() {
    const m = this.mesh, sk = m.skeleton;
    m.updateMatrixWorld(true);
    const nb = sk.bones.length;
    this._bones ??= new Float32Array(nb * 16);
    const M = new THREE.Matrix4();
    for (let b = 0; b < nb; b++) {
      // world <- mesh <- bindInverse <- bone <- boneInverse (positions already have the bind matrix)
      M.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).premultiply(m.bindMatrixInverse).premultiply(m.matrixWorld);
      this._bones.set(M.elements, b * 16);
    }
    const B = this._bones, P = this.bind, W = this.world, I = this.si, S = this.sw;
    for (let k = 0; k < this.n; k++) {
      const x = P[k * 3], y = P[k * 3 + 1], z = P[k * 3 + 2];
      let ox = 0, oy = 0, oz = 0;
      for (let j = 0; j < 4; j++) {
        const w = S[k * 4 + j];
        if (w === 0) continue;
        const e = I[k * 4 + j] * 16;
        ox += w * (B[e] * x + B[e + 4] * y + B[e + 8] * z + B[e + 12]);
        oy += w * (B[e + 1] * x + B[e + 5] * y + B[e + 9] * z + B[e + 13]);
        oz += w * (B[e + 2] * x + B[e + 6] * y + B[e + 10] * z + B[e + 14]);
      }
      W[k * 3] = ox; W[k * 3 + 1] = oy; W[k * 3 + 2] = oz;
    }
  }

  // Shots along from -> towards (world points). kind: 'bullet' (one wound) or 'shrapnel'
  // (smaller). Call begin() first when making several in one go (skins the body once).
  begin() { this._skin(); this._fresh = true; }

  // ok(x, y, z): whether a spot can be seen (not under the vest or the bag); if not, nothing is
  // painted and null is returned.
  hit(from, towards, { kind = 'bullet', ok = null } = {}) {
    if (!this._fresh) this._skin();
    const W = this.world;
    const d = new THREE.Vector3().subVectors(towards, from).normalize();
    // Nearest the line (within 4 cm), then the first along it.
    let best = -1, bestT = Infinity, near = -1, nearD = Infinity;
    for (let k = 0; k < this.n; k++) {
      const px = W[k * 3] - from.x, py = W[k * 3 + 1] - from.y, pz = W[k * 3 + 2] - from.z;
      const t = px * d.x + py * d.y + pz * d.z;
      if (t <= 0) continue;
      const qx = px - d.x * t, qy = py - d.y * t, qz = pz - d.z * t;
      const r2 = qx * qx + qy * qy + qz * qz;
      if (r2 < 0.0016 && t < bestT) { bestT = t; best = k; }
      if (r2 < nearD) { nearD = r2; near = k; }
    }
    const k = best >= 0 ? best : near;
    if (k < 0) return null;
    if (ok && !ok(W[k * 3], W[k * 3 + 1], W[k * 3 + 2])) return null;
    // Texture pixels per metre round the spot, from nearby vertices (median, so seams don't count).
    const ratios = [];
    const cx = W[k * 3], cy = W[k * 3 + 1], cz = W[k * 3 + 2];
    for (let j = 0; j < this.n; j++) {
      const dx = W[j * 3] - cx, dy = W[j * 3 + 1] - cy, dz = W[j * 3 + 2] - cz;
      const dw = Math.hypot(dx, dy, dz);
      if (dw < 0.012 || dw > 0.08) continue;
      ratios.push(Math.hypot(this.uv[j * 2] - this.uv[k * 2], this.uv[j * 2 + 1] - this.uv[k * 2 + 1]) / dw);
    }
    ratios.sort((a, b) => a - b);
    // (Clamped near the body's typical scale: a stretched patch of UVs would smear the hole.)
    this._perM ??= this._typicalPerM();
    const perM = THREE.MathUtils.clamp(ratios.length ? ratios[ratios.length >> 1] : 1, this._perM * 0.6, this._perM * 1.4) * this.size;
    const R = Math.random;
    const hole = (kind === 'bullet' ? 0.022 + R() * 0.01 : 0.011 + R() * 0.008) * perM;
    const bleed = kind === 'bullet' ? 0.065 + R() * 0.025 : 0.04 + R() * 0.02; // metres
    // Blood soaks outwards over the body's surface (painted at each nearby vertex's own UV, so
    // it crosses texture seams), running further downwards, with a ragged edge.
    const up = new THREE.Vector3(0, 1, 0);
    const dots = [];
    const dotR = Math.max(2, 0.022 * perM);
    for (let j = 0; j < this.n; j++) {
      const dx = W[j * 3] - cx, dy = W[j * 3 + 1] - cy, dz = W[j * 3 + 2] - cz;
      const down = Math.max(0, -(dx * up.x + dy * up.y + dz * up.z));
      const dw = Math.hypot(dx, dy, dz) - down * 0.45; // runs down: below the wound counts as nearer
      const f = 1 - dw / (bleed * (0.7 + R() * 0.5));
      if (f > 0) dots.push(this.uv[j * 2], this.uv[j * 2 + 1], f);
    }
    this.list.push({ u: this.uv[k * 2], v: this.uv[k * 2 + 1], r: hole, dots, dotR, seed: (R() * 2 ** 31) | 0, blood: true });
    this._paint();
    return new THREE.Vector3(cx, cy, cz);
  }

  end() { this._fresh = false; }

  // Median texture units per metre between neighbouring candidates over the whole body.
  _typicalPerM() {
    const W = this.world, out = [];
    for (let k = 0; k + 1 < this.n; k += 7) {
      const j = k + 1; // consecutive vertices are usually neighbours
      const dw = Math.hypot(W[j * 3] - W[k * 3], W[j * 3 + 1] - W[k * 3 + 1], W[j * 3 + 2] - W[k * 3 + 2]);
      if (dw < 0.005 || dw > 0.06) continue;
      out.push(Math.hypot(this.uv[j * 2] - this.uv[k * 2], this.uv[j * 2 + 1] - this.uv[k * 2 + 1]) / dw);
    }
    out.sort((a, b) => a - b);
    return out.length ? out[out.length >> 1] : 1;
  }

  // Blood spread, 0..1 (from the health lost).
  setBlood(amount) { this.uniforms.bloodAmt.value = amount; }

  // A bandage: the blood goes, the torn cloth stays.
  clearBlood() {
    let any = false;
    for (const w of this.list) if (w.blood) { w.blood = false; any = true; }
    if (any) this._paint();
  }

  clearAll() {
    if (!this.list.length) return;
    this.list.length = 0;
    this._paint();
  }

  get bleeding() { return this.list.some((w) => w.blood); }

  _paint() {
    const g = this.ctx, S = this.size;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighten'; // per channel max: R and G don't disturb each other
    for (const w of this.list) {
      const x = w.u * S, y = w.v * S, rand = rng(w.seed);
      // Blood (G): an uneven soak of overlapping blobs, plus runs.
      if (w.blood) {
        for (let i = 0; i < w.dots.length; i += 3) {
          const bx = w.dots[i] * S, by = w.dots[i + 1] * S, c = Math.min(255, w.dots[i + 2] * 270) | 0;
          const gr = g.createRadialGradient(bx, by, 0, bx, by, w.dotR);
          gr.addColorStop(0, `rgb(0,${c},0)`);
          gr.addColorStop(0.5, `rgb(0,${(c * 0.85) | 0},0)`);
          gr.addColorStop(1, 'rgb(0,0,0)');
          g.fillStyle = gr;
          g.beginPath(); g.arc(bx, by, w.dotR, 0, Math.PI * 2); g.fill();
        }
      }
      // Torn cloth (R): a frayed rim of threads, then the ragged hole.
      g.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const a = rand() * Math.PI * 2, r0 = w.r * (0.6 + rand() * 0.3), r1 = w.r * (1.3 + rand() * 0.9);
        g.strokeStyle = `rgb(${(70 + rand() * 80) | 0},0,0)`;
        g.lineWidth = Math.max(1, w.r * (0.06 + rand() * 0.08));
        g.beginPath();
        g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
        const b = a + (rand() - 0.5) * 0.5;
        g.lineTo(x + Math.cos(b) * r1, y + Math.sin(b) * r1);
        g.stroke();
      }
      const ragged = (scale, colour) => {
        g.fillStyle = colour;
        g.beginPath();
        const pts = 16;
        for (let i = 0; i <= pts; i++) {
          const a = (i / pts) * Math.PI * 2, rr = w.r * scale * (0.65 + rand() * 0.55);
          const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.fill();
      };
      ragged(1.5, 'rgb(115,0,0)'); // scorched / pulled edge of the cloth
      const hole = g.createRadialGradient(x, y, 0, x, y, w.r);
      hole.addColorStop(0, 'rgb(255,0,0)');
      hole.addColorStop(1, 'rgb(175,0,0)'); // just over the hole threshold: shadowed skin at the edge
      ragged(1, hole);
    }
    this.tex.needsUpdate = true;
  }
}
