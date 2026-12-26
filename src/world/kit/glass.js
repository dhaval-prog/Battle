// The glass in the kit buildings' windows (kit/assemble.js panes: four to a window, between its frame's bars), and
// how it breaks. Seen only: it stops nothing (the windows stay as open to walk, climb and shoot through as they
// were, and the multiplayer server's map doesn't have it), but whatever goes through a pane breaks it:
//  - a shot (the player's, a CPU soldier's) through it, before what stops the shot;
//  - a grenade's blast near it (KIT_GLASS.blast m);
//  - a soldier climbing or walking through the window.
// Broken, a pane is gone (its six corners marked, the shader drops it), shards fly (fx/shards.js) and the glass
// breaks loudly (main.js onBreak). It is all whole again at the next match (reset). Each player's own: not sent
// online (it changes nothing anyone could shoot or stand on).
//   const glass = new KitGlass(kitBuildings, { onBreak(box, at, dir, { shards, quiet }) {} })
//   glass.shot(from, dir, far)   glass.blast(pos)   glass.touch(pos)   glass.reset()
import * as THREE from 'three';

export const KIT_GLASS = { blast: 7, blastShards: 10, touch: 0.45, body: 1.75 };

// One building's glass: a mesh of every pane (two triangles each, both faces) and the panes in world space.
export function buildGlass(k, entry) {
  const list = entry.out.panes ?? [];
  const pos = new Float32Array(list.length * 18), nor = new Float32Array(list.length * 18), broken = new Float32Array(list.length * 6);
  const panes = [], o = new THREE.Vector3(), a = new THREE.Vector3(), n = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), base = k.group.position;
  list.forEach((q, i) => {
    o.fromArray(q.o); a.fromArray(q.a); n.fromArray(q.n);
    const c = [o.clone(), o.clone().addScaledVector(a, q.w), o.clone().addScaledVector(a, q.w).addScaledVector(up, q.h), o.clone().addScaledVector(up, q.h)];
    [0, 1, 2, 0, 2, 3].forEach((j, v) => { c[j].toArray(pos, (i * 6 + v) * 3); n.toArray(nor, (i * 6 + v) * 3); });
    const wo = o.clone().add(base), box = new THREE.Box3().setFromPoints(c.map((p) => p.clone().add(base))).expandByVector(new THREE.Vector3(Math.abs(n.x) * 0.02, 0, Math.abs(n.z) * 0.02));
    panes.push({ i, o: wo, a: a.clone(), n: n.clone(), w: q.w, h: q.h, box, broken: false, mid: box.getCenter(new THREE.Vector3()) });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('kbroken', new THREE.BufferAttribute(broken, 1));
  g.computeBoundingSphere(); g.computeBoundingBox();
  const mesh = new THREE.Mesh(g, k.materials.glass);
  mesh.name = k.group.name + '_glass'; mesh.userData.ghost = true; mesh.renderOrder = 3;
  k.group.add(mesh);
  const box = new THREE.Box3(); for (const p of panes) box.union(p.box);
  return { mesh, panes, box: box.expandByScalar(0.5) };
}

export class KitGlass {
  constructor(kits, { onBreak = () => {} } = {}) {
    this.onBreak = onBreak;
    this.sets = kits.map((k) => k.glass).filter((s) => s && s.panes.length);
    this._ray = new THREE.Ray(); this._p = new THREE.Vector3(); this._q = new THREE.Vector3(); this._d = new THREE.Vector3();
  }

  _break(set, pane, at, dir, opts = {}) {
    if (pane.broken) return false;
    pane.broken = true;
    const b = set.mesh.geometry.attributes.kbroken;
    for (let v = 0; v < 6; v++) b.setX(pane.i * 6 + v, 1);
    b.needsUpdate = true;
    this.onBreak(pane.box, at, dir, opts);
    return true;
  }

  // A shot from `from` along unit `dir`, stopped at `far` m: every pane it went through breaks.
  shot(from, dir, far) {
    this._ray.set(from, dir);
    for (const set of this.sets) {
      const t0 = this._ray.intersectBox(set.box, this._p); if (!t0 || t0.distanceTo(from) > far) continue;
      for (const pane of set.panes) {
        if (pane.broken) continue;
        const dn = pane.n.dot(dir); if (Math.abs(dn) < 1e-5) continue;
        const t = pane.n.dot(this._q.subVectors(pane.o, from)) / dn; if (t <= 0 || t > far) continue;
        this._p.copy(from).addScaledVector(dir, t);
        this._q.subVectors(this._p, pane.o);
        const u = this._q.dot(pane.a), v = this._q.y;
        if (u >= 0 && u <= pane.w && v >= 0 && v <= pane.h) this._break(set, pane, this._p.clone(), dir);
      }
    }
  }

  // A grenade's blast at pos: the panes near it blow in or out, away from it (one sound for them all: the first).
  blast(pos, r = KIT_GLASS.blast) {
    let n = 0;
    for (const set of this.sets) {
      if (set.box.distanceToPoint(pos) > r) continue;
      for (const pane of set.panes) {
        if (pane.broken || pane.mid.distanceTo(pos) > r) continue;
        const dir = this._d.subVectors(pane.mid, pos).normalize().clone();
        this._break(set, pane, pane.mid.clone(), dir, { shards: KIT_GLASS.blastShards, quiet: n++ > 0 });
      }
    }
    return n;
  }

  // A soldier (feet at pos) going through a window: the panes it is in break, outward the way it faces the pane.
  touch(pos) {
    for (const set of this.sets) {
      if (!set.box.containsPoint(this._p.set(pos.x, Math.min(Math.max(pos.y + 1, set.box.min.y), set.box.max.y), pos.z))) continue;
      for (const pane of set.panes) {
        if (pane.broken || pane.box.min.y > pos.y + KIT_GLASS.body || pane.box.max.y < pos.y + 0.2) continue;
        this._q.copy(pos).setY(pane.mid.y);
        if (pane.box.distanceToPoint(this._q) > KIT_GLASS.touch) continue;
        const side = Math.sign(pane.n.dot(this._d.subVectors(pane.mid, this._q))) || 1;
        this._break(set, pane, pane.mid.clone(), pane.n.clone().multiplyScalar(side));
      }
    }
  }

  // Everything whole again (a new match).
  reset() {
    for (const set of this.sets) {
      for (const p of set.panes) p.broken = false;
      const b = set.mesh.geometry.attributes.kbroken; b.array.fill(0); b.needsUpdate = true;
    }
  }

  get broken() { let n = 0; for (const s of this.sets) for (const p of s.panes) n += p.broken; return n; }
}
