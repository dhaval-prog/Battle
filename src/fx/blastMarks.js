// What a grenade does to the furniture (the sofas, the TV unit, the TV; never the room's walls or floor, nor the
// shipping container): a little, on purpose. Where it goes off near a piece, the nearest face of it gets a
// scorched, torn hole (BLAST.hole: 1.2 m across right next to it, 0.6 m at the edge of reach), with a burst of
// what it's made of (stuffing and fibres from a sofa, splinters from the TV unit), dust and a little smoke; a
// few shrapnel pocks round it; and the TV's screen shatters if it's close. The shape and the collision are left
// as they were (you still stand and climb on it): it's damage you see, not a hole you fall through. The marks
// stay until the next match (clear()).
//   new BlastMarks(scene, { solids, impacts, surfaceAt }) -> { blast(at), clear() }
//   surfaceAt(p, dir) -> { normal, kind } (main.js: 'fabric' a sofa, 'wood' the TV unit; others aren't furniture)
import * as THREE from 'three';

export const BLAST = {
  reach: 2.6, // m: furniture this near the blast is holed
  hole: [1.2, 0.6], // m across: right next to it, at `reach`
  pocks: 5, reach2: 4, // shrapnel pocks, on furniture this near
  tv: 3.2, // m: the TV's screen this near shatters
  rays: 64, // directions looked along
  max: 48, // marks kept (the oldest go first)
  debris: { fabric: 6, wood: 5 }, // bursts of bits (fx/impacts.js hits) round the hole
};

// The scorched hole: a ragged black middle, a charred frayed rim, soot fading out round it.
function scorchTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d'), m = S / 2;
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const soot = g.createRadialGradient(m, m, S * 0.12, m, m, m);
  soot.addColorStop(0, 'rgba(12,10,8,1)'); soot.addColorStop(0.5, 'rgba(22,18,14,0.85)');
  soot.addColorStop(0.8, 'rgba(35,28,20,0.45)'); soot.addColorStop(1, 'rgba(40,32,24,0)');
  g.fillStyle = soot; g.fillRect(0, 0, S, S);
  // Streaks thrown out from the middle.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2, r0 = S * 0.18, r1 = S * (0.3 + rnd() * 0.18);
    g.strokeStyle = `rgba(15,12,10,${0.2 + rnd() * 0.35})`; g.lineWidth = 1 + rnd() * 4;
    g.beginPath(); g.moveTo(m + Math.cos(a) * r0, m + Math.sin(a) * r0); g.lineTo(m + Math.cos(a) * r1, m + Math.sin(a) * r1); g.stroke();
  }
  // The torn hole: a ragged outline, a brown burnt rim inside it, black in the middle.
  const ragged = (r, j) => { g.beginPath(); for (let k = 0; k <= 36; k++) { const a = (k / 36) * Math.PI * 2, q = r * (1 - j / 2 + j * rnd()); g[k ? 'lineTo' : 'moveTo'](m + Math.cos(a) * q, m + Math.sin(a) * q); } g.closePath(); };
  g.fillStyle = 'rgba(70,45,25,0.95)'; ragged(S * 0.3, 0.35); g.fill();
  g.fillStyle = 'rgba(6,5,4,1)'; ragged(S * 0.22, 0.45); g.fill();
  // Frayed threads and burnt flecks over the rim.
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2, r = S * (0.15 + rnd() * 0.14);
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,85,50,0.7)' : 'rgba(0,0,0,0.8)';
    g.fillRect(m + Math.cos(a) * r, m + Math.sin(a) * r, 1 + rnd() * 3, 1 + rnd() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _d = new THREE.Vector3(), _p = new THREE.Vector3();
const Z = new THREE.Vector3(0, 0, 1);

export class BlastMarks {
  // (o: { solids, impacts, surfaceAt }, read when a blast happens: getters where they're made later)
  constructor(scene, o) {
    this.o = o;
    const mat = new THREE.MeshBasicMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, BLAST.max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.marks = [];
    // The directions looked along from the blast (a Fibonacci sphere).
    this.dirs = [];
    for (let i = 0; i < BLAST.rays; i++) {
      const y = 1 - (2 * (i + 0.5)) / BLAST.rays, r = Math.sqrt(1 - y * y), a = i * 2.399963;
      this.dirs.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r));
    }
  }

  // A grenade went off at `at`.
  blast(at) {
    const S = this.o.solids, hits = [];
    let tv = null;
    for (const dir of this.dirs) {
      const t = S.ray(at, dir, BLAST.reach2, 'solid');
      if (t === Infinity || !S.furn[S.lastId]) continue;
      const pane = S.paneOf(S.lastId);
      if (pane) { if (t < BLAST.tv && !pane.broken && (!tv || t < tv.t)) tv = { pane, t, dir }; continue; }
      hits.push({ t, dir });
    }
    if (tv) S.breakPane(tv.pane, at.clone().addScaledVector(tv.dir, tv.t), tv.dir);
    if (!hits.length) return;
    hits.sort((a, b) => a.t - b.t);
    // The hole, on the nearest face within reach.
    const near = hits[0];
    if (near.t < BLAST.reach) {
      const p = at.clone().addScaledVector(near.dir, near.t), sf = this.o.surfaceAt(p, near.dir);
      if (sf && (sf.kind === 'fabric' || sf.kind === 'wood')) {
        const k = near.t / BLAST.reach, size = BLAST.hole[0] + (BLAST.hole[1] - BLAST.hole[0]) * k;
        this._mark(p, sf.normal, size);
        // What it's made of, flying out of it (a ring of hits round the hole), and a slow smoke over it.
        for (let i = 0; i < BLAST.debris[sf.kind]; i++) {
          _q.setFromUnitVectors(Z, sf.normal);
          _d.set(Math.cos(i * 2.4), Math.sin(i * 2.4), 0).multiplyScalar(size * 0.25 * Math.random()).applyQuaternion(_q);
          this.o.impacts.hit(_p.copy(p).add(_d), sf.normal, sf.kind, null, false);
        }
        this.o.impacts.smoke.spawn({ pos: p.clone().addScaledVector(sf.normal, 0.1), vel: sf.normal.clone().multiplyScalar(0.25).setY(0.35), drag: 0.8, size: size * 0.8, life: 3.5, tile: 0, spin: 0.3, color: [0.18, 0.17, 0.16], alpha: 0.45, grow: 2 });
      }
    }
    // Shrapnel pocks: a few more faces of furniture further round.
    let n = 0;
    for (let i = 1; i < hits.length && n < BLAST.pocks; i += 1 + ((hits.length / BLAST.pocks) | 0)) {
      const h = hits[i], p = at.clone().addScaledVector(h.dir, h.t), sf = this.o.surfaceAt(p, h.dir);
      if (!sf || (sf.kind !== 'fabric' && sf.kind !== 'wood')) continue;
      this.o.impacts.hit(p, sf.normal, sf.kind, h.dir, true);
      n++;
    }
  }

  _mark(p, n, size) {
    if (this.marks.length >= BLAST.max) this.marks.shift();
    _q.setFromUnitVectors(Z, n).multiply(_q2.setFromAxisAngle(Z, Math.random() * Math.PI * 2));
    this.marks.push(new THREE.Matrix4().compose(p.clone().addScaledVector(n, 0.01), _q.clone(), new THREE.Vector3(size, size, 1)));
    this.marks.forEach((m, i) => this.mesh.setMatrixAt(i, m));
    this.mesh.count = this.marks.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { this.marks.length = 0; this.mesh.count = 0; }
}
