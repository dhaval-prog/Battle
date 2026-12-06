// The safe zone of a battle royale match: a circle that waits, then shrinks to a smaller one inside it, phase
// after phase, until nothing is left. Outside it you lose health every second, more in later phases.
//
// Each next circle is picked at random inside the current one (and inside the play area), from a seed, so two
// games given the same seed (an online match: the server's) get the same circles. Pure: no three.js, no DOM.

// Phases: wait (s) before shrinking, shrink (s) to radius r (m), dps: damage per second outside meanwhile.
export const PHASES = [
  { wait: 70, shrink: 45, r: 165, dps: 1 },
  { wait: 50, shrink: 35, r: 105, dps: 2 },
  { wait: 40, shrink: 30, r: 62, dps: 4 },
  { wait: 32, shrink: 25, r: 34, dps: 7 },
  { wait: 25, shrink: 20, r: 15, dps: 10 },
  { wait: 20, shrink: 20, r: 0, dps: 15 },
];

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

export class SafeZone {
  // area: { x0, x1, z0, z1 } (the play area); land(x, z): may a circle's middle go here (default: anywhere).
  constructor({ area, seed = 1, phases = PHASES, land = () => true } = {}) {
    this.area = area;
    this.phases = phases;
    const r = rng(seed);
    // The first circle: round the whole play area.
    const cx = (area.x0 + area.x1) / 2, cz = (area.z0 + area.z1) / 2;
    this.circles = [{ x: cx, z: cz, r: Math.hypot(area.x1 - area.x0, area.z1 - area.z0) / 2 + 5 }];
    for (const ph of phases) {
      const cur = this.circles[this.circles.length - 1];
      let best = null;
      for (let i = 0; i < 60 && !best; i++) {
        // A middle at most (cur.r - next.r) from the current one, so the next circle is inside it, and its
        // whole circle (or most of it, for big ones) on the play area.
        const room = Math.max(0, cur.r - ph.r), a = r() * Math.PI * 2, d = Math.sqrt(r()) * room;
        const x = cur.x + Math.cos(a) * d, z = cur.z + Math.sin(a) * d;
        const m = Math.min(ph.r, 60) * 0.6; // keep the middle this far inside the play area's edge
        if (x < area.x0 + m || x > area.x1 - m || z < area.z0 + m || z > area.z1 - m) continue;
        if (i < 45 && !land(x, z)) continue;
        best = { x, z, r: ph.r };
      }
      this.circles.push(best ?? { x: cur.x, z: cur.z, r: ph.r });
    }
    this.reset();
  }

  reset() { this.t = 0; this.phase = 0; this.cur = { ...this.circles[0] }; this.done = false; }

  // Where things stand: phase (0..), shrinking or waiting, seconds until the next change, the circles now.
  get next() { return this.circles[Math.min(this.phase + 1, this.circles.length - 1)]; }
  get shrinking() { const ph = this.phases[this.phase]; return !!ph && this.t >= ph.wait; }
  get timeLeft() { const ph = this.phases[this.phase]; return ph ? (this.t < ph.wait ? ph.wait - this.t : ph.wait + ph.shrink - this.t) : 0; }
  get dps() { return this.phases[Math.min(this.phase, this.phases.length - 1)].dps; }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    for (;;) {
      const ph = this.phases[this.phase];
      if (!ph) { this.done = true; return; }
      const a = this.circles[this.phase], b = this.circles[this.phase + 1];
      if (this.t < ph.wait) { Object.assign(this.cur, a); return; }
      const k = Math.min(1, (this.t - ph.wait) / ph.shrink);
      this.cur.x = a.x + (b.x - a.x) * k; this.cur.z = a.z + (b.z - a.z) * k; this.cur.r = a.r + (b.r - a.r) * k;
      if (k < 1) return;
      this.t -= ph.wait + ph.shrink;
      this.phase++;
      if (this.phase >= this.phases.length) { Object.assign(this.cur, b); this.done = true; return; }
    }
  }

  // How far outside the current circle (m; negative: inside).
  outside(x, z) { return Math.hypot(x - this.cur.x, z - this.cur.z) - this.cur.r; }
}
