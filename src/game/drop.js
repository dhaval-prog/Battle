// The drop-in at the start of a match: everyone hangs high over their start for the countdown, then falls,
// steering, and lands under a canopy.
//
// Chute (pure, tested in tests/drop.test.mjs) is what PlayerController reads while it is set (ctl.chute):
// each frame step(dt, above) (above: metres over whatever is below) gives the fall speed `vy` (negative,
// down) and the speed `speed` it steers at across the ground. Held (the countdown): it stays where it is.
// Free fall: down at up to `fall` m/s, steering fast; the canopy opens by itself `open` m over the ground
// (or earlier when pulled: Jump), and then it comes down slowly, steering slower, and lands softly (no fall
// damage: PlayerController keeps the fall's height at nothing while a chute is set).
// makeCanopy(): the canopy a jumper hangs under (made in code; open(t) unfolds it).
import * as THREE from 'three';

export const DROP = {
  height: 110, // m over the ground at the start
  fall: 28, // m/s, falling free
  fallSpeed: 14, // m/s across the ground, falling free
  open: 40, // m over the ground: the canopy opens by itself
  canopy: 5.5, // m/s down under the canopy
  canopySpeed: 9, // m/s across, under the canopy
  drag: 2.5, // how fast the fall speed settles (1/s; twice that with the canopy opening)
};

export class Chute {
  constructor(opts = {}) {
    this.o = { ...DROP, ...opts };
    this.hold = true; // the countdown: hanging still
    this.opened = false;
    this.openT = 0; // s since the canopy opened
    this.vy = 0;
    this.speed = 0;
  }
  // The countdown is over: fall.
  release() { this.hold = false; }
  // Open the canopy now (Jump), if falling.
  pull() { if (!this.hold) this.opened = true; }
  step(dt, above) {
    const o = this.o;
    if (this.hold) { this.vy = 0; this.speed = 0; return this; }
    if (!this.opened && above < o.open) this.opened = true;
    if (this.opened) this.openT += dt;
    const want = this.opened ? -o.canopy : -o.fall;
    this.vy += (want - this.vy) * (1 - Math.exp(-o.drag * (this.opened ? 2 : 1) * dt));
    this.speed = this.opened ? o.canopySpeed : o.fallSpeed;
    return this;
  }
}

// About how far across the ground a jumper can get from where it starts (falling free, then under the
// canopy, from `height` m up).
export function dropReach(o = DROP) {
  return ((o.height - o.open) / o.fall) * o.fallSpeed + (o.open / o.canopy) * o.canopySpeed;
}

// The canopy: a shallow ribbed dome, striped, with eight lines down to the jumper's shoulders. One shared
// geometry and material; each jumper gets its own group (put it on the character's root).
let _shared = null;
function shared() {
  if (_shared) return _shared;
  const W = 3.4, D = 2.2, H = 0.9, Y = 4.6; // half-width, half-depth, rise; height of its rim over the feet
  const seg = 16, rings = 5, pos = [], col = [], idx = [];
  const a = new THREE.Color(0xd8492f), b = new THREE.Color(0xf2ead8);
  for (let r = 0; r <= rings; r++) {
    const v = r / rings; // 0 at the top, 1 at the rim
    for (let s = 0; s <= seg; s++) {
      const u = s / seg, ang = u * Math.PI * 2;
      const rr = Math.sin(v * Math.PI / 2);
      const x = Math.cos(ang) * W * rr, z = Math.sin(ang) * D * rr;
      const ripple = 1 + 0.06 * Math.cos(ang * seg / 2) * v; // the cells between the ribs
      pos.push(x * ripple, Y + H * Math.cos(v * Math.PI / 2), z * ripple);
      const c = Math.floor(u * 8) % 2 ? a : b;
      col.push(c.r, c.g, c.b);
    }
  }
  for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) {
    const i = r * (seg + 1) + s, j = i + seg + 1;
    idx.push(i, j, i + 1, i + 1, j, j + 1);
  }
  const dome = new THREE.BufferGeometry();
  dome.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  dome.setIndex(idx);
  dome.computeVertexNormals();
  const lp = [];
  for (let k = 0; k < 8; k++) {
    const ang = (k + 0.5) / 8 * Math.PI * 2;
    lp.push(Math.cos(ang) * W * 0.98, Y, Math.sin(ang) * D * 0.98, Math.cos(ang) * 0.18, 1.45, Math.sin(ang) * 0.1);
  }
  const lines = new THREE.BufferGeometry();
  lines.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
  _shared = {
    dome, lines,
    domeMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }),
    lineMat: new THREE.LineBasicMaterial({ color: 0x2b2b2b }),
  };
  return _shared;
}

export function makeCanopy() {
  const s = shared();
  const g = new THREE.Group();
  g.name = 'canopy';
  const dome = new THREE.Mesh(s.dome, s.domeMat);
  dome.castShadow = true;
  g.add(dome, new THREE.LineSegments(s.lines, s.lineMat));
  g.visible = false;
  // t: s since it opened (0: closed). It unfolds over half a second, from a bundle over the shoulders.
  g.userData.open = (t) => {
    g.visible = t > 0;
    if (!g.visible) return;
    const k = Math.min(1, t / 0.5), e = 1 - (1 - k) ** 3;
    g.scale.set(0.15 + 0.85 * e, 0.3 + 0.7 * e, 0.15 + 0.85 * e);
  };
  return g;
}
