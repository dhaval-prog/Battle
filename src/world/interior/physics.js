// The indoor props' physics (world/interior/indoor.js draws them): every loose thing in the kit buildings, cups,
// bottles, books, boxes, pans, bins, chairs, stools, and the pieces furniture breaks into, is a rigid box with its own
// mass, bounce and friction. No physics library: each body's eight corners meet the floor (whatever `ground` says is
// under them: floors, table tops, counters, stairs) and the walls (`walls`: boxes that push corners out sideways or
// up onto their tops), with impulses at the corner that touched, so things tip, roll off edges, topple and settle
// flat on a face. Bodies push each other apart as spheres (a stack shoved falls over). A body that stays still
// sleeps and costs nothing until something wakes it (a shot, a blast, someone walking into it, the table under it
// breaking). At most PROP_PHYS.max are awake (lite: .lite): past that the longest-awake freezes where it is.
// Things on a wall (pictures, clocks) hang until hit: a hit knocks one crooked, a second (or a blast) brings it down.
// Glass and china break when they land hard, when shot, or close to a blast; chairs after a few hits.
// World metres. No browser needed (tests run it in node).
//   createPropPhysics({ ground(x, z, y) -> y, walls: [{ box, key?, on? }], lite, onHit(b, speed), onBreak(b, why), onRelease(b) })
//     -> { bodies, add(spec), step(dt), shot(from, dir, maxT), blast(at, power), push(pos, vel, r, h), setWall(key, on),
//          wakeIn(box), impulse(b, at, J), awake(), reset() }
import * as THREE from 'three';

export const PROP_PHYS = {
  g: 9.8, max: 40, lite: 15, dt: 1 / 60, maxSteps: 3,
  sleepV: 0.1, sleepW: 0.2, sleepT: 0.45, maxV: 12, maxW: 30,
  contactAng: 2.2, air: 0.04, // (spin lost per second while touching; drag in the air)
  shotJ: 1.6, shotDv: 7, // (a bullet's push, N s; the most it changes a light thing's speed)
  blast: { reach: 4.5, dv: 9, up: 0.55 }, // (how far a grenade moves things; how hard; how much of it upward)
  breakV: 3.6, // (glass and china land harder than this: they break)
  push: { r: 0.36, h: 1.1, k: 0.9 }, // (a soldier: how wide, how tall; how much of their speed goes into what they walk into)
  cell: 2,
};
// What each is made of: bounce, friction; its sounds are named by `mat` (fx/audio.js prop_*).
export const PROP_MATS = {
  wood: { bounce: 0.22, fric: 0.6 }, glass: { bounce: 0.15, fric: 0.35 }, ceramic: { bounce: 0.12, fric: 0.4 },
  metal: { bounce: 0.3, fric: 0.35 }, paper: { bounce: 0.05, fric: 0.8 }, plastic: { bounce: 0.35, fric: 0.45 }, fabric: { bounce: 0.02, fric: 0.9 },
};

const _c = new THREE.Vector3(), _r = new THREE.Vector3(), _vp = new THREE.Vector3(), _t = new THREE.Vector3(), _x = new THREE.Vector3();
const _m = new THREE.Matrix3(), _mt = new THREE.Matrix3(), _I = new THREE.Matrix3(), _q = new THREE.Quaternion(), _n = new THREE.Vector3();
const _corr = new THREE.Vector3(), _d = new THREE.Vector3();
const SIGNS = [[-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]];

export function createPropPhysics({ ground, walls = [], lite = false, onHit = () => {}, onBreak = () => {}, onRelease = () => {}, onSettle = () => {} } = {}) {
  const P = PROP_PHYS, bodies = [], grid = new Map(), keyed = new Map();
  let clock = 0, acc = 0, ids = 0;
  // Online, whose doing it was: what this player moved (their shot, grenade, shove) is theirs to tell the others
  // about once it comes to rest (onSettle); what someone else moved, theirs. Set before each shot, blast or push.
  let mine = true;
  const cause = (m) => { mine = !!m; };
  const cellOf = (v) => Math.floor(v / P.cell);
  const addWall = (w) => {
    w.on ??= true;
    const [x0, , z0, x1, , z1] = w.box;
    for (let i = cellOf(x0); i <= cellOf(x1); i++) for (let k = cellOf(z0); k <= cellOf(z1); k++) { const key = i * 4096 + k; (grid.get(key) ?? grid.set(key, []).get(key)).push(w); }
    if (w.key != null) (keyed.get(w.key) ?? keyed.set(w.key, []).get(w.key)).push(w);
  };
  walls.forEach(addWall);
  const wallsAt = (x, z) => grid.get(cellOf(x) * 4096 + cellOf(z));

  function add(spec) {
    const M = PROP_MATS[spec.mat] ?? PROP_MATS.wood, h = new THREE.Vector3(...spec.half);
    const m = spec.mass ?? 1, s = h.clone().multiplyScalar(2);
    const b = {
      type: spec.type, mat: spec.mat ?? 'wood', half: h, mass: m, inv: 1 / m, bounce: M.bounce, fric: M.fric,
      Ib: new THREE.Vector3(12 / (m * (s.y * s.y + s.z * s.z)), 12 / (m * (s.x * s.x + s.z * s.z)), 12 / (m * (s.x * s.x + s.y * s.y))), // (the inverse of its inertia about its axes)
      r: h.length(), rr: (h.x + h.y + h.z) / 3 * 1.05,
      pos: new THREE.Vector3(...spec.pos), q: spec.q ? spec.q.clone() : new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), spec.yaw ?? 0),
      v: spec.v ? spec.v.clone() : new THREE.Vector3(), w: spec.w ? spec.w.clone() : new THREE.Vector3(),
      sleep: !spec.v, still: 0, woke: 0, hp: spec.hp ?? Infinity, hp0: spec.hp ?? Infinity, breaks: spec.breaks ?? null,
      hung: spec.hung ? { ...spec.hung, state: 'hung' } : null, temp: !!spec.temp, gone: false, colour: spec.colour ?? null, scale: spec.scale ?? null,
      lastHit: 0, data: spec.data ?? null, i: bodies.length, dirty: true, mine: false,
      id: spec.temp ? -1 : ids++, // (the same on every player's screen: the rooms are dressed the same, in the same order)
    };
    b.home = { pos: b.pos.clone(), q: b.q.clone() };
    if (!b.sleep) b.woke = clock;
    bodies.push(b);
    return b;
  }

  function awake() { let n = 0; for (const b of bodies) if (!b.sleep && !b.gone && !b.hung) n++; return n; }
  function wake(b) {
    if (b.gone || !b.sleep) return;
    if (b.hung && b.hung.state !== 'free') return;
    if (awake() >= (lite ? P.lite : P.max)) { // (too many moving: the longest-awake freezes where it is)
      let old = null; for (const o of bodies) if (!o.sleep && !o.gone && !o.hung && (!old || o.woke < old.woke)) old = o;
      if (old) { old.sleep = true; old.v.set(0, 0, 0); old.w.set(0, 0, 0); }
    }
    b.sleep = false; b.still = 0; b.woke = clock; b.mine = mine;
  }
  // world inverse inertia: R diag(Ib) R^T
  function invI(b) {
    _m.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(b.q));
    _mt.copy(_m).transpose();
    _I.set(b.Ib.x, 0, 0, 0, b.Ib.y, 0, 0, 0, b.Ib.z);
    return _I.premultiply(_m).multiply(_mt);
  }
  const iMat = new THREE.Matrix3();
  function applyImpulse(b, r, J) { // (J a vector, at r from its middle)
    b.v.addScaledVector(J, b.inv);
    b.w.add(_x.copy(r).cross(J).applyMatrix3(iMat));
  }
  function impulse(b, at, J) {
    if (b.gone) return;
    if (b.hung && b.hung.state !== 'free') return;
    wake(b); iMat.copy(invI(b));
    applyImpulse(b, _r.copy(at).sub(b.pos), J);
    clampV(b);
  }
  function clampV(b) { if (b.v.length() > P.maxV) b.v.setLength(P.maxV); if (b.w.length() > P.maxW) b.w.setLength(P.maxW); }

  // One body against the floor and walls: each corner below its middle (or in a wall) pushed out with an impulse.
  function contacts(b, dt) {
    iMat.copy(invI(b));
    let touched = false, hardest = 0;
    const cts = []; let cx0 = 0, cx1 = 0, cz0 = 0, cz1 = 0, cy = 0;
    for (const sg of SIGNS) {
      _c.set(sg[0] * b.half.x, sg[1] * b.half.y, sg[2] * b.half.z).applyQuaternion(b.q).add(b.pos);
      let pen = 0; _n.set(0, 0, 0);
      if (_c.y < b.pos.y + 0.02) { const g = ground(_c.x, _c.z, _c.y + 0.3); if (g > -50 && _c.y < g) { pen = g - _c.y; _n.set(0, 1, 0); } }
      const ws = wallsAt(_c.x, _c.z);
      if (ws) for (const w of ws) {
        if (!w.on) continue;
        const [x0, y0, z0, x1, y1, z1] = w.box;
        if (_c.x <= x0 || _c.x >= x1 || _c.z <= z0 || _c.z >= z1 || _c.y <= y0 || _c.y >= y1) continue;
        // (out the side the body's middle is on, so a corner deep in a thin wall isn't pushed on through it)
        const all = [[_c.x - x0, -1, 0, 0, b.pos.x <= x0], [x1 - _c.x, 1, 0, 0, b.pos.x >= x1], [_c.z - z0, 0, 0, -1, b.pos.z <= z0], [z1 - _c.z, 0, 0, 1, b.pos.z >= z1], [y1 - _c.y, 0, 1, 0, b.pos.y >= y1]];
        const side = all.filter((f) => f[4]), o = (side.length ? side : all).sort((a, c) => a[0] - c[0])[0];
        if (o[0] > pen) { pen = o[0]; _n.set(o[1], o[2], o[3]); }
      }
      if (pen <= 0) continue;
      touched = true;
      if (_n.y > 0.5) cy = Math.max(cy, pen); else if (_n.x < -0.5) cx0 = Math.max(cx0, pen); else if (_n.x > 0.5) cx1 = Math.max(cx1, pen); else if (_n.z < -0.5) cz0 = Math.max(cz0, pen); else cz1 = Math.max(cz1, pen);
      const r = _c.clone().sub(b.pos), n = _n.clone();
      _vp.copy(b.w).cross(r).add(b.v);
      const vn = _vp.dot(n);
      hardest = Math.max(hardest, -vn);
      cts.push({ r, n, e: -vn > 0.8 ? b.bounce : 0, k: b.inv + n.dot(_x.copy(r).cross(n).applyMatrix3(iMat).cross(r)), acc: 0 });
    }
    // the impulses, worked over a few times (sequential impulses: corners touching at once share the load), each
    // corner's total kept from pulling, friction up to fric × its push
    for (let it = 0; it < 4; it++) for (const c of cts) {
      _vp.copy(b.w).cross(c.r).add(b.v);
      const vn = _vp.dot(c.n);
      let j = -(1 + (it === 0 ? c.e : 0)) * vn / c.k;
      const old = c.acc; c.acc = Math.max(0, old + j); j = c.acc - old;
      if (j !== 0) applyImpulse(b, c.r, _t.copy(c.n).multiplyScalar(j));
      _vp.copy(b.w).cross(c.r).add(b.v);
      _t.copy(_vp).addScaledVector(c.n, -_vp.dot(c.n));
      const vt = _t.length();
      if (vt > 1e-4) {
        _t.divideScalar(vt);
        const kt = b.inv + _t.dot(_x.copy(c.r).cross(_t).applyMatrix3(iMat).cross(c.r)), jt = Math.min(vt / kt, b.fric * Math.max(j, c.acc * 0.25));
        applyImpulse(b, c.r, _t.multiplyScalar(-jt));
      }
    }
    b.pos.x += cx1 - cx0; b.pos.z += cz1 - cz0; b.pos.y += cy;
    if (touched) {
      const rest = hardest < 0.5; // (resting on something rather than landing: the rocking dies away quickly)
      b.w.multiplyScalar(Math.exp(-(rest ? 7 : P.contactAng) * dt)); const k = Math.exp(-(rest ? 5 : 1.2) * dt); b.v.x *= k; b.v.z *= k;
      if (rest && b.v.y > 0) b.v.y *= k;
    }
    b.touch = touched;
    return hardest;
  }

  function stepOne(dt) {
    clock += dt;
    for (const b of bodies) {
      if (b.sleep || b.gone || (b.hung && b.hung.state !== 'free')) continue;
      b.v.y -= P.g * dt;
      b.v.multiplyScalar(Math.exp(-P.air * dt));
      b.pos.addScaledVector(b.v, dt);
      const wl = b.w.length();
      if (wl > 1e-6) { b.q.premultiply(_q.setFromAxisAngle(_d.copy(b.w).divideScalar(wl), wl * dt)); b.q.normalize(); }
      const hard = contacts(b, dt);
      if (b.pos.y < -20) { b.gone = true; continue; }
      clampV(b);
      b.dirty = true;
      if (hard > 1.2 && clock - b.lastHit > 0.12) { b.lastHit = clock; onHit(b, hard); }
      if (hard > P.breakV && b.breaks) { brk(b, 'land'); continue; }
      const sv = b.touch ? 1.6 : 1; // (lying on something: a little rocking left is still at rest)
      if (b.v.length() < P.sleepV * sv && b.w.length() < P.sleepW * sv) { b.still += dt; if (b.still > P.sleepT) { b.sleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); if (b.mine) onSettle(b); } }
      else b.still = 0;
    }
    // bodies against each other (as spheres): pushed apart, the other woken by a hard knock
    for (const a of bodies) {
      if (a.sleep || a.gone || a.hung) continue;
      for (const b of bodies) {
        if (b === a || b.gone || (b.hung && b.hung.state !== 'free')) continue;
        const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z, R = a.rr + b.rr, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R * R || d2 < 1e-8) continue;
        const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, over = R - d, ta = a.mass / (a.mass + b.mass);
        const rv = (b.v.x - a.v.x) * nx + (b.v.y - a.v.y) * ny + (b.v.z - a.v.z) * nz;
        if (b.sleep && rv > -0.6 && Math.abs(ny) > 0.7) continue; // (resting on or under a sleeper: let it be)
        if (b.sleep) { const m0 = mine; mine = a.mine; wake(b); mine = m0; } // (knocked by something: whoever moved that)
        a.pos.x -= nx * over * (1 - ta); a.pos.y -= ny * over * (1 - ta) * 0.5; a.pos.z -= nz * over * (1 - ta);
        b.pos.x += nx * over * ta; b.pos.y += ny * over * ta * 0.5; b.pos.z += nz * over * ta;
        if (rv < 0) {
          const j = -(1.2) * rv / (a.inv + b.inv);
          a.v.x -= nx * j * a.inv; a.v.y -= ny * j * a.inv; a.v.z -= nz * j * a.inv;
          b.v.x += nx * j * b.inv; b.v.y += ny * j * b.inv; b.v.z += nz * j * b.inv;
        }
        a.dirty = b.dirty = true;
      }
    }
  }
  function step(dt) {
    acc = Math.min(acc + dt, P.dt * P.maxSteps);
    while (acc >= P.dt) { stepOne(P.dt); acc -= P.dt; }
  }

  function brk(b, why) { if (b.gone) return; b.gone = true; b.dirty = true; if (why !== 'land') b.mine = mine; onBreak(b, why); if (b.mine) onSettle(b); }
  // Something on a wall hit: crooked, then down.
  function knock(b, hard) {
    const H = b.hung;
    if (H.state === 'hung' && !hard) { H.state = 'crooked'; H.tilt = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.25); b.q.premultiply(_q.setFromAxisAngle(_n.set(...H.normal), H.tilt)); b.dirty = true; b.mine = mine; if (mine) onSettle(b); return; }
    H.state = 'free'; b.sleep = true; wake(b);
    b.v.set(H.normal[0] * 0.8, 0.3, H.normal[2] * 0.8); b.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4);
    onRelease(b);
  }

  // A bullet along dir from `from`, stopping at maxT (a wall): the first body it meets (as a sphere) is pushed (or
  // breaks). Returns { body, t } or null. (It goes on: these are too light to stop it.)
  function shot(from, dir, maxT) {
    let best = null, bt = maxT;
    for (const b of bodies) {
      if (b.gone) continue;
      _d.copy(b.pos).sub(from);
      const tc = _d.dot(dir); if (tc < 0 || tc - b.r > bt) continue;
      const r = Math.min(b.r, Math.max(b.half.x, b.half.y, b.half.z) * 1.1), d2 = _d.lengthSq() - tc * tc;
      if (d2 > r * r) continue;
      const t = tc - Math.sqrt(r * r - d2);
      if (t < bt) { bt = t; best = b; }
    }
    if (!best) return null;
    const at = from.clone().addScaledVector(dir, bt);
    if (best.hung && best.hung.state !== 'free') { knock(best, false); return { body: best, t: bt, at }; }
    if (best.breaks) { brk(best, 'shot'); return { body: best, t: bt, at }; }
    if (--best.hp <= 0) { brk(best, 'shot'); return { body: best, t: bt, at }; }
    const J = Math.min(P.shotJ, best.mass * P.shotDv);
    impulse(best, at, _t.copy(dir).multiplyScalar(J));
    return { body: best, t: bt, at };
  }
  // A grenade at `at` (power 1): everything within reach thrown out by how near and how light, glass broken close in,
  // chairs smashed right by it, what hangs knocked down.
  function blast(at, power = 1) {
    const B = P.blast, reach = B.reach * Math.sqrt(power);
    for (const b of bodies) {
      if (b.gone) continue;
      _d.copy(b.pos).sub(at); const d = _d.length();
      if (d > reach) continue;
      const f = (1 - d / reach) ** 2 * power;
      if (b.hung && b.hung.state !== 'free') { if (f > 0.12) knock(b, true); else { knock(b, false); continue; } }
      if (b.breaks && f > 0.35) { brk(b, 'blast'); continue; }
      if (b.hp < 99 && f > 0.6) { brk(b, 'blast'); continue; }
      wake(b);
      const dv = Math.min(P.maxV, B.dv * f / Math.sqrt(Math.max(0.3, b.mass / 2)));
      if (d > 1e-3) _d.divideScalar(d); else _d.set(0, 1, 0);
      b.v.addScaledVector(_d, dv * (1 - B.up)).add(_t.set(0, dv * B.up + f * 2, 0));
      b.w.add(_t.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14 * f));
      clampV(b);
    }
  }
  // A soldier (feet at pos, moving at vel) walking into things: shoved out of the way, chairs and bins skidding.
  function push(pos, vel, r = P.push.r, h = P.push.h) {
    for (const b of bodies) {
      if (b.gone || b.mass > 40 || (b.hung && b.hung.state !== 'free')) continue;
      if (b.pos.y < pos.y - 0.1 || b.pos.y - b.half.y > pos.y + h) continue;
      const dx = b.pos.x - pos.x, dz = b.pos.z - pos.z, R = r + Math.max(b.half.x, b.half.z) * 0.9, d = Math.hypot(dx, dz);
      if (d >= R || d < 1e-4) continue;
      const nx = dx / d, nz = dz / d, sp = Math.max(0, vel.x * nx + vel.z * nz);
      if (sp < 0.3 && b.sleep && d > R - 0.05) continue;
      wake(b);
      b.pos.x += nx * (R - d) * 0.6; b.pos.z += nz * (R - d) * 0.6;
      const want = sp * P.push.k + 0.4, have = b.v.x * nx + b.v.z * nz;
      if (have < want) { b.v.x += nx * (want - have); b.v.z += nz * (want - have); }
      b.w.y += (Math.random() - 0.5) * 2 * sp;
      clampV(b);
    }
  }
  // Wake whatever is in (or on) a box: the table under it broke.
  function wakeIn([x0, y0, z0, x1, y1, z1], pad = 0.15) {
    for (const b of bodies) if (!b.gone && b.pos.x > x0 - pad && b.pos.x < x1 + pad && b.pos.z > z0 - pad && b.pos.z < z1 + pad && b.pos.y > y0 - pad && b.pos.y < y1 + 1.2) { wake(b); b.v.y -= 0.01; }
  }
  function setWall(key, on) { for (const w of keyed.get(key) ?? []) { w.on = on; if (!on) wakeIn(w.box); } }
  function reset() {
    for (let i = bodies.length - 1; i >= 0; i--) if (bodies[i].temp) bodies.splice(i, 1);
    for (const [i, b] of bodies.entries()) {
      b.i = i; b.gone = false; b.sleep = true; b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.pos.copy(b.home.pos); b.q.copy(b.home.q); b.hp = b.hp0; b.dirty = true;
      if (b.hung) { b.hung.state = 'hung'; b.hung.tilt = 0; }
    }
    for (const ws of keyed.values()) for (const w of ws) w.on = true;
  }
  // Online: a body as another player's game left it (net 'props': where it came to rest, hanging crooked or fallen,
  // or broken). s: 0 at rest, 1 hanging crooked, 2 fallen off the wall, 3 broken.
  const byId = new Map();
  function netState(id, x, y, z, qx, qy, qz, qw, s) {
    if (!byId.size) for (const b of bodies) if (b.id >= 0) byId.set(b.id, b);
    const b = byId.get(id); if (!b) return null;
    if (s === 3) { if (!b.gone) { const m0 = mine; mine = false; brk(b, 'net'); mine = m0; } return b; }
    if (b.gone) b.gone = false; // (broken here, not there: theirs holds)
    b.pos.set(x, y, z); b.q.set(qx, qy, qz, qw).normalize();
    b.v.set(0, 0, 0); b.w.set(0, 0, 0); b.sleep = true; b.mine = false; b.dirty = true;
    if (b.hung) b.hung.state = s === 1 ? 'crooked' : s === 2 ? 'free' : 'hung';
    return b;
  }
  // What's told of a body: [id, x, y, z, qx, qy, qz, qw, s] (cm, and the turn to a thousandth).
  const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
  function packState(b) {
    const s = b.gone ? 3 : b.hung?.state === 'crooked' ? 1 : b.hung?.state === 'free' ? 2 : 0;
    return [b.id, r2(b.pos.x), r2(b.pos.y), r2(b.pos.z), r3(b.q.x), r3(b.q.y), r3(b.q.z), r3(b.q.w), s];
  }
  return { bodies, add, step, shot, blast, push, setWall, wakeIn, impulse, awake, wake, reset, addWall, knock, cause, netState, packState, P };
}
