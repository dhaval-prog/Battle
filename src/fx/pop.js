// Cartoon pop effects: flat sprites with a black outline (smoke puffs, star bursts, "POW!" bubbles, a shock
// ring, a twinkle) that pop in bigger than their size, settle, then shrink away to nothing. One draw call;
// the sprites are cut out (alpha test), so they need no sorting and keep a crisp edge.
import * as THREE from 'three';
import { SMOKE_UNIFORMS, SMOKE_GLSL } from './sunLit.js';

const COLS = 4, ROWS = 3, S = 256; // atlas: 4 x 3 tiles of 256 px
export const TILE = { PUFF: 0, PUFF2: 1, STAR: 2, POW: 3, BAM: 4, ZAP: 5, TWINKLE: 6, RING: 7, BALL: 8, SPARK: 9, CHIP: 10, DIZZY: 11 };
const INK = '#141414';

function paint() {
  const c = document.createElement('canvas');
  c.width = S * COLS;
  c.height = S * ROWS;
  const g = c.getContext('2d');
  g.lineJoin = 'round';
  const at = (i, fn) => { g.save(); g.translate((i % COLS) * S + S / 2, Math.floor(i / COLS) * S + S / 2); fn(); g.restore(); };
  // A cloud of circles: the outline is every circle drawn a little bigger in ink, then the fill on top, then
  // a soft grey shade on the lower right of each.
  const cloud = (circles) => {
    g.fillStyle = INK;
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r + 9, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#ffffff';
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
    g.fillStyle = '#cfd3d8';
    for (const [x, y, r] of circles) {
      g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
      g.beginPath(); g.arc(x - r * 0.3, y - r * 0.32, r * 1.02, 0, Math.PI * 2); g.rect(x - r * 2, y - r * 2, r * 4, r * 4); g.fill('evenodd'); g.restore();
    }
    g.fillStyle = '#ffffff';
    for (const [x, y, r] of circles) { g.beginPath(); g.arc(x - r * 0.38, y - r * 0.4, r * 0.16, 0, Math.PI * 2); g.fill(); } // a glint
  };
  const star = (n, r0, r1, rot = 0) => {
    g.beginPath();
    for (let k = 0; k < n * 2; k++) {
      const a = rot + (k / (n * 2)) * Math.PI * 2, r = k % 2 ? r0 : r1;
      k ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  };
  const burst = (n, r0, r1, rot, fill, line = 10) => { star(n, r0, r1, rot); g.fillStyle = fill; g.fill(); g.lineWidth = line; g.strokeStyle = INK; g.stroke(); };
  const word = (text, fill, tilt) => {
    burst(12, 74, 112, 0.13, '#ff3b30');
    burst(12, 58, 90, 0.4, '#ffd60a', 8);
    g.rotate(tilt);
    g.font = '900 64px "Arial Black", Impact, "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 14;
    g.strokeStyle = INK;
    g.strokeText(text, 0, 4);
    g.fillStyle = fill;
    g.fillText(text, 0, 4);
  };
  at(TILE.PUFF, () => cloud([[-40, 18, 52], [34, 22, 48], [0, -28, 58], [-8, 44, 40]]));
  at(TILE.PUFF2, () => cloud([[-30, -8, 56], [38, -18, 44], [26, 36, 46], [-34, 42, 34]]));
  at(TILE.STAR, () => { burst(9, 46, 112, 0.2, '#ff8a00'); burst(9, 30, 70, 0.55, '#ffe14d', 8); g.beginPath(); g.arc(0, 0, 24, 0, Math.PI * 2); g.fillStyle = '#fffbe0'; g.fill(); });
  at(TILE.POW, () => word('POW!', '#ffffff', -0.16));
  at(TILE.BAM, () => word('BAM!', '#ffffff', 0.12));
  at(TILE.ZAP, () => { burst(12, 74, 112, 0.13, '#4fd11a'); burst(12, 58, 90, 0.4, '#c8ff8a', 8); g.rotate(-0.1); g.font = '900 64px "Arial Black", Impact, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 14; g.strokeStyle = INK; g.strokeText('SPLAT!', 0, 4); g.fillStyle = '#ffffff'; g.fillText('SPLAT!', 0, 4); });
  at(TILE.TWINKLE, () => { burst(4, 22, 110, 0, '#ffffff', 9); });
  at(TILE.RING, () => { g.lineWidth = 34; g.strokeStyle = INK; g.beginPath(); g.arc(0, 0, 92, 0, Math.PI * 2); g.stroke(); g.lineWidth = 16; g.strokeStyle = '#ffffff'; g.stroke(); });
  // A bullet seen end-on: a white ball (tinted yellow or blue) with an ink outline and a glint.
  at(TILE.BALL, () => {
    g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(0, 0, 76, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
    g.beginPath(); g.arc(-26, -26, 22, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill();
  });
  // A spray of spikes fanning out to the right (+x): a bullet going through, turned to the way it flew.
  at(TILE.SPARK, () => {
    const spikes = [[-0.5, 0.95], [-0.22, 1], [0, 0.8], [0.25, 1], [0.52, 0.85]];
    for (const pass of [0, 1]) for (const [a, l] of spikes) {
      g.save(); g.rotate(a);
      g.beginPath(); g.moveTo(-6, -15); g.lineTo(l * 118, 0); g.lineTo(-6, 15); g.closePath();
      if (pass === 0) { g.lineWidth = 16; g.strokeStyle = INK; g.stroke(); } else { g.fillStyle = '#ffe14d'; g.fill(); }
      g.restore();
    }
    g.beginPath(); g.arc(-4, 0, 28, 0, Math.PI * 2); g.fillStyle = INK; g.fill();
    g.beginPath(); g.arc(-4, 0, 18, 0, Math.PI * 2); g.fillStyle = '#fffbe0'; g.fill();
  });
  // A chip of dirt: a chunky outlined pebble (tinted).
  at(TILE.CHIP, () => {
    g.beginPath(); const pts = [[-70, -30], [-20, -78], [55, -52], [80, 10], [30, 70], [-48, 58]];
    pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = 20; g.strokeStyle = INK; g.stroke();
  });
  // A dizzy star: five points, yellow, outlined.
  at(TILE.DIZZY, () => {
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k / 10) * Math.PI * 2, r = k % 2 ? 44 : 104; k ? g.lineTo(Math.cos(a) * r, Math.sin(a) * r) : g.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    g.closePath(); g.fillStyle = '#ffd60a'; g.fill(); g.lineWidth = 16; g.strokeStyle = INK; g.stroke();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Soft smoke (Pops with soft: true): painted billows with no outline, light on top and shaded underneath,
// soft at the edges, half see-through. Tiles 0-3 are four different clumps.
function paintSoft() {
  const c = document.createElement('canvas');
  c.width = S * COLS;
  c.height = S * ROWS;
  const g = c.getContext('2d');
  const clumps = [
    [[-36, 14, 58], [32, 20, 54], [0, -26, 64], [-6, 40, 44]],
    [[-28, -6, 62], [36, -16, 50], [24, 34, 50], [-34, 40, 40]],
    [[0, 0, 72], [-46, 26, 40], [44, 22, 42]],
    [[-40, 0, 50], [10, -20, 62], [44, 24, 46], [-6, 38, 46]],
  ];
  clumps.forEach((blobs, i) => {
    g.save();
    g.translate((i % COLS) * S + S / 2, Math.floor(i / COLS) * S + S / 2);
    g.filter = 'blur(7px)';
    // Shade first (lower and to the right), then the lit body over it, then a highlight on top.
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x + r * 0.15, y + r * 0.25, 0, x + r * 0.15, y + r * 0.25, r);
      gr.addColorStop(0, 'rgba(176,182,194,0.95)'); gr.addColorStop(0.75, 'rgba(176,182,194,0.75)'); gr.addColorStop(1, 'rgba(176,182,194,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x + r * 0.15, y + r * 0.25, r, 0, Math.PI * 2); g.fill();
    }
    for (const [x, y, r] of blobs) {
      const gr = g.createRadialGradient(x - r * 0.25, y - r * 0.3, 0, x - r * 0.1, y - r * 0.1, r * 0.92);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(236,238,242,0.9)'); gr.addColorStop(1, 'rgba(220,224,230,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x - r * 0.1, y - r * 0.1, r * 0.92, 0, Math.PI * 2); g.fill();
    }
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const VERT = /* glsl */ `
uniform vec3 camRight;
uniform vec3 camUp;
attribute vec3 iPos;
attribute vec3 iSRT;  // size, rotation, tile
attribute vec4 iCol;  // fill tint, alpha (soft smoke)
varying vec2 vUv;
varying vec2 vQ;
varying vec4 vCol;
varying float vDepth;
void main() {
  float c = cos(iSRT.y), s = sin(iSRT.y);
  vec2 o = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iSRT.x;
  vec3 wp = iPos + camRight * o.x + camUp * o.y;
  vec4 mv = viewMatrix * vec4(wp, 1.0);
  mv.z += 0.05 * iSRT.x; // (drawn a little towards the camera so a puff isn't cut by what it sits on)
  gl_Position = projectionMatrix * mv;
  float t = iSRT.z;
  vUv = (vec2(mod(t, ${COLS}.0), ${ROWS - 1}.0 - floor(t / ${COLS}.0)) + uv) / vec2(${COLS}.0, ${ROWS}.0);
  vCol = iCol;
  vQ = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * 2.0;
  vDepth = -mv.z;
}`;
const FRAG = /* glsl */ `
uniform sampler2D map;
varying vec2 vUv;
varying vec2 vQ;
varying vec4 vCol;
varying float vDepth;
#ifdef SOFT
uniform vec3 camRight;
uniform vec3 camUp;
${SMOKE_GLSL}
#endif
void main() {
  vec4 t = texture2D(map, vUv);
#ifdef SOFT
  float a = t.a * vCol.a * softWall(vDepth); // (soft where it meets a wall: fx/sunLit.js)
  if (a < 0.003) discard;
  gl_FragColor = vec4(smokeLight(t.rgb * vCol.rgb, vQ, camRight, camUp), a); // (lit by the sun)
#else
  if (t.a < 0.5) discard;
  // The tint colours the fill; the ink outline stays black.
  gl_FragColor = vec4(t.rgb * vCol.rgb, 1.0);
#endif
  #include <colorspace_fragment>
}`;

const ease = (k) => { const c = 2.2; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }; // overshoot ("back")

export class Pops {
  // soft: smoke (fx/pop.js paintSoft): see-through billows that grow and fade, instead of cut-out pops.
  constructor(scene, max = 400, { soft = false } = {}) {
    this.max = max;
    this.soft = soft;
    this.list = [];
    const base = new THREE.PlaneGeometry(1, 1);
    const geo = (this.geo = new THREE.InstancedBufferGeometry());
    geo.index = base.index;
    geo.setAttribute('position', base.getAttribute('position'));
    geo.setAttribute('uv', base.getAttribute('uv'));
    const attr = (name, n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * n), n); a.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(name, a); return a; };
    this.aPos = attr('iPos', 3);
    this.aSRT = attr('iSRT', 3);
    this.aCol = attr('iCol', 4);
    geo.instanceCount = 0;
    this.uniforms = { map: { value: soft ? paintSoft() : paint() }, camRight: { value: new THREE.Vector3(1, 0, 0) }, camUp: { value: new THREE.Vector3(0, 1, 0) } };
    if (soft) Object.assign(this.uniforms, SMOKE_UNIFORMS);
    const mat = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
      ...(soft ? { defines: { SOFT: '' }, transparent: true, depthWrite: false } : {}) });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noAO = true;
    scene.add(this.mesh);
  }

  // o: pos, vel, drag, gravity, life, size, tile, rot, spin, color [r,g,b] (fill tint), delay,
  //    pop (fraction of the life spent popping in), hold (fraction before it starts to shrink)
  spawn(o) {
    if (this.list.length >= this.max) this.list.shift();
    this.list.push({
      pos: o.pos.clone(), vel: o.vel ? o.vel.clone() : new THREE.Vector3(), drag: o.drag ?? 0, gravity: o.gravity ?? 0,
      life: o.life ?? 0.5, age: -(o.delay ?? 0), size: o.size ?? 0.3, tile: o.tile ?? 0,
      rot: o.rot ?? Math.random() * Math.PI * 2, spin: o.spin ?? 0, color: o.color ?? [1, 1, 1],
      pop: o.pop ?? 0.22, hold: o.hold ?? 0.45,
      grow: o.grow ?? 2.2, alpha: o.alpha ?? 0.8, // (soft smoke: how much it grows, how thick it starts)
    });
  }

  // A burst of puffs flying out from a point and popping away (smoke, dust).
  // drift: a velocity added to each (smoke blown back past the shooter).
  // (Soft smoke: alpha and grow too, and the puffs drift on longer.)
  puffs(pos, { n = 4, size = 0.25, speed = 1.5, up = 0.6, life = 0.55, color = [1, 1, 1], spread = 0.08, drift = null, alpha = 0.8, grow = 2.2 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.8;
      const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(speed * (0.6 + Math.random() * 0.6));
      v.y = up * (0.5 + Math.random());
      if (drift) v.add(drift);
      this.spawn({
        pos: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread)),
        vel: v, drag: 5, gravity: 0.4, life: life * (0.8 + Math.random() * 0.4), size: size * (0.75 + Math.random() * 0.5),
        tile: this.soft ? Math.floor(Math.random() * 4) : Math.random() < 0.5 ? TILE.PUFF : TILE.PUFF2, spin: (Math.random() - 0.5) * (this.soft ? 0.8 : 2), color, delay: Math.random() * 0.04, alpha, grow,
      });
    }
  }

  // A sprite for this frame only (a bullet's head): drawn at the next update, then gone.
  once(pos, size, tile, color = [1, 1, 1], rot = 0) {
    (this._once ??= []).push({ pos: pos.clone(), size, tile, color, rot });
  }

  update(dt, camera) {
    const e = camera.matrixWorld.elements;
    this.uniforms.camRight.value.set(e[0], e[1], e[2]).normalize();
    this.uniforms.camUp.value.set(e[4], e[5], e[6]).normalize();
    const P = this.aPos.array, SRT = this.aSRT.array, C = this.aCol.array;
    let n = 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.age += dt;
      if (p.age >= p.life) { this.list.splice(i, 1); continue; }
      if (p.age < 0) continue;
      p.vel.multiplyScalar(Math.exp(-p.drag * dt));
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      p.rot += p.spin * dt;
      const k = p.age / p.life;
      let s, a = 1;
      if (this.soft) { // billow out (fast, then slower) and thin away
        s = 0.45 + (p.grow - 0.45) * (1 - Math.pow(1 - k, 2.4));
        a = p.alpha * Math.min(1, k / 0.06) * (1 - THREE.MathUtils.smoothstep(k, 0.25, 1));
      } else s = k < p.pop ? ease(k / p.pop) : k < p.hold ? 1 : 1 - THREE.MathUtils.smootherstep(k, p.hold, 1); // pop in (overshooting), hold, shrink away
      p._a = a; p._s = s;
    }
    // Soft smoke: back to front.
    const live = this.list.filter((p) => p.age >= 0);
    if (this.soft) {
      const cp = camera.position;
      for (const p of live) p._d = p.pos.distanceToSquared(cp);
      live.sort((x, y) => y._d - x._d);
    }
    for (const p of live) {
      P[n * 3] = p.pos.x; P[n * 3 + 1] = p.pos.y; P[n * 3 + 2] = p.pos.z;
      SRT[n * 3] = p.size * Math.max(0, p._s); SRT[n * 3 + 1] = p.rot; SRT[n * 3 + 2] = p.tile;
      C[n * 4] = p.color[0]; C[n * 4 + 1] = p.color[1]; C[n * 4 + 2] = p.color[2]; C[n * 4 + 3] = p._a;
      n++;
    }
    for (const o of this._once ?? []) {
      if (n >= this.max) break;
      P[n * 3] = o.pos.x; P[n * 3 + 1] = o.pos.y; P[n * 3 + 2] = o.pos.z;
      SRT[n * 3] = o.size; SRT[n * 3 + 1] = o.rot; SRT[n * 3 + 2] = o.tile;
      C[n * 4] = o.color[0]; C[n * 4 + 1] = o.color[1]; C[n * 4 + 2] = o.color[2]; C[n * 4 + 3] = 1;
      n++;
    }
    if (this._once) this._once.length = 0;
    this.geo.instanceCount = n;
    for (const a of [this.aPos, this.aSRT, this.aCol]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}
