// More inside the left sofa's gutter tunnel (world/sofaInterior.js builds the tunnel and hands this its parts):
// - The drain fan: a big rusty fan in the far end wall behind a grate, idling. Shoot its power box and it roars
//   up: smoke, floating rubbish, loose loot and anyone in front of it pulled toward it; the lever beside the box
//   shuts it down again (Pick up / use).
// - A floating loot raft: a crate on a rubber ring drifting down the channel each round (offline: online loot is
//   the server's), its loot thrown onto the nearest ledge when someone wades up to it; it sinks at the culvert.
// - Things to climb and use: a cable and ladder up to a steel ledge high on the east wall (to snipe from); a
//   rope hung from the vault to swing across the channel from a crate on one ledge to a crate on the other; the
//   sluice's hand wheel by the gate (Pick up / use) to let a surge go early.
// - The breaker box by the stair: shot or switched, every light in the tunnel goes out; only the glow of the
//   mushrooms, the daylight down the grates, muzzle flashes and the torch on your gun (a circle of light where
//   you aim) are left. Switched or shot again (or a new round) the lights come back.
// - A rats' nest that boils over: a shot or a grenade at it sends a swarm out along the ledge, squealing,
//   swerving round anyone in the way (which shows where people are), into cracks in the walls.
// - Water on the lens: drops after a splash or a soaking, running down the screen; mist near the pours; under
//   the water a green murk that wobbles.
// - Anything loose floats: dropped guns and supplies, and the CPU soldiers knocked down in the water, carried
//   down the channel (and in a flood anywhere) to pile up at the culvert's grate.
// - Graffiti: spray your tag on the walls in your colour (one each a round; Spray key, or the Use button facing
//   a wall), seen by everyone online. And bullets chip the bricks: dust, and bits that plop into the water.
// Online, the fan, the breaker, the wheel and the tags go to the others ('tun' messages: server/src/room.js).
//   buildSofaExtras(ctx) -> { ascents, ziplines, update(dt, o, st), shot(p), blast(p), use(), spray(),
//     pullAt(p), floatItems(items, dt), floatBodies(roots, dt), lensSplash(k), net(m), netState(s), reset() }
import * as THREE from 'three';
import { play, fanSound } from '../fx/audio.js';

export const FAN = { range: 26, pull: 2.6, smoke: 5, spin: 14, idle: 0.6, auto: 60 }; // (m in front it reaches; m/s on people; on smoke; turns/s flat out, idling; s it runs by itself)
export const RAFT = { speed: 0.55, reach: 1.3 }; // (m/s down the channel when calm; how near to open its crate)
export const SWARM = { n: 34, nLite: 14, speed: 3.6, again: 45 }; // (rats; m/s; s before the nest's full again)
const PALETTE = [0xff4d6d, 0x3ad6ff, 0xffd23a, 0x7dff5a, 0xc77dff, 0xff8a3a, 0x39f0c0, 0xff5ad8];
export const tagColour = (name) => { let h = 7; for (const ch of String(name || 'You')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };

export function buildSofaExtras(c) {
  const { group, lite, X0, X1, Z0, Z1, CH0, CH1, XC, GATE, CULV, archY, std, add, box, cyl, solid, ring, sparks, give, pick, lamps, fairy, den, glow, rain, shaftMat } = c;
  const CHC = (CH0 + CH1) / 2;
  const rnd = (a, b) => a + (b - a) * Math.random();
  const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
  const rust = std({ color: 0x7a4a2c, roughness: 0.9, metalness: 0.35 }), steel = std({ color: 0x4a5258, roughness: 0.5, metalness: 0.7 }), dark = std({ color: 0x15181a, roughness: 0.9 });
  const yellow = std({ color: 0xd8b020, roughness: 0.6 }), wood = std({ color: 0x8a6438, roughness: 0.9 }), red = std({ color: 0xb02a20, roughness: 0.6 });
  let cam = null, fx = null, time = 0;
  const spoutC = (p, n, up, col, size) => c.spout(fx, p, n, up, col, size);

  // ======== 1. the drain fan in the far end wall, its power box and lever on the west wall ========
  const fan = (() => {
    const at = new THREE.Vector3(-52.0, 3.0, Z1 - 0.35), R = 1.55, g = new THREE.Group(); g.position.copy(at); group.add(g);
    const housing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.08, 0.16, 8, lite ? 18 : 32), rust); g.add(housing);
    const back = new THREE.Mesh(new THREE.CircleGeometry(R + 0.05, lite ? 18 : 32), dark); back.position.z = 0.25; back.rotation.y = Math.PI; g.add(back);
    const hub = new THREE.Mesh(cyl(0.22, 0.3, 14), rust); hub.rotation.x = Math.PI / 2; g.add(hub);
    const rotor = new THREE.Group(); g.add(rotor);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(box(0.34, R * 0.95, 0.04), rust); b.position.y = R * 0.5; const arm = new THREE.Group(); arm.rotation.z = (i * Math.PI) / 3; b.rotation.y = 0.45; arm.add(b); rotor.add(arm); }
    const gm = std({ color: 0x30363a, roughness: 0.6, metalness: 0.6 }); // (the grate in front: bars, and a ring)
    for (let i = -4; i <= 4; i++) { const h = 2 * Math.sqrt(Math.max(0, (R + 0.1) ** 2 - (i * 0.36) ** 2)); const b = new THREE.Mesh(box(0.04, h, 0.04), gm); b.position.set(i * 0.36, 0, -0.2); g.add(b); }
    for (let i = -4; i <= 4; i++) { const w = 2 * Math.sqrt(Math.max(0, (R + 0.1) ** 2 - (i * 0.36) ** 2)); const b = new THREE.Mesh(box(w, 0.04, 0.04), gm); b.position.set(0, i * 0.36, -0.2); g.add(b); }
    solid(at.x, at.y - R - 0.2, Z1 - 0.3, 2 * R + 0.6, 2 * R + 0.4, 0.5); // (the grate: you can't walk into the blades)
    // the power box (shoot it: the fan roars up) and the lever beside it (pull it: the fan stops)
    const boxAt = new THREE.Vector3(X0 + 0.12, 1.5, 37.6), pb = new THREE.Group(); pb.position.copy(boxAt); group.add(pb);
    pb.add(new THREE.Mesh(box(0.16, 0.55, 0.42), std({ color: 0x5a6a50, roughness: 0.7, metalness: 0.3 })));
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), yellow); warn.position.set(0.085, 0.12, 0); warn.rotation.y = Math.PI / 2; pb.add(warn);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x40ff60, toneMapped: false }); const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), lampMat); lamp.position.set(0.09, -0.1, 0.12); pb.add(lamp);
    const cable = new THREE.Mesh(cyl(0.025, at.y - 1.5 + 1.0, 6), dark); cable.position.set(X0 + 0.1, (1.8 + at.y + 0.6) / 2, 38.6); group.add(cable);
    const leverAt = new THREE.Vector3(X0 + 0.12, 1.25, 38.5), lv = new THREE.Group(); lv.position.copy(leverAt); group.add(lv);
    lv.add(new THREE.Mesh(box(0.1, 0.3, 0.16), steel));
    const handle = new THREE.Group(); lv.add(handle); const h = new THREE.Mesh(cyl(0.025, 0.4, 6), red); h.position.y = 0.2; handle.add(h); handle.position.x = 0.07;
    return { at, R, rotor, lampMat, boxAt, leverAt, handle, on: false, k: FAN.idle / FAN.spin, onT: 0 };
  })();
  const fanSet = (on, local = true) => {
    if (fan.on === on) return;
    fan.on = on; fan.onT = 0;
    if (on) { sparks(fan.boxAt, 16); play('shortOut', { volume: 0.7, pos: fan.boxAt, camera: cam, wet: 0.5, echo: 0.4 }); play('rumble', { volume: 0.8, rate: 0.7, pos: fan.at, camera: cam, wet: 0.6, echo: 0.5 }); }
    else play('breaker', { volume: 0.8, pos: fan.leverAt, camera: cam, wet: 0.5, echo: 0.4 });
    if (local) send({ k: 'fan', v: on ? 1 : 0 });
  };
  // the pull toward the fan for someone at p (m/s), or null
  const pullAt = (p) => {
    if (fan.k < 0.25 || p.y > fan.at.y + 3) return null;
    const dz = fan.at.z - p.z; if (dz < 0 || dz > FAN.range) return null;
    const dx = fan.at.x - p.x, lat = Math.abs(dx); if (lat > 6 + dz * 0.2) return null;
    const k = fan.k * (1 - dz / FAN.range) * (1 - lat / (6 + dz * 0.2)) * FAN.pull;
    return { x: (dx / Math.max(1, Math.hypot(dx, dz))) * k, z: k };
  };

  // ======== 2. the loot raft ========
  const raft = (() => {
    const g = new THREE.Group(); group.add(g);
    const tube = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.2, 8, lite ? 14 : 22), std({ color: 0x23262a, roughness: 0.55 })); tube.rotation.x = Math.PI / 2; g.add(tube);
    const deck = new THREE.Mesh(cyl(0.6, 0.05, lite ? 12 : 18), wood); deck.position.y = 0.05; g.add(deck);
    const crate = new THREE.Mesh(box(0.62, 0.42, 0.5), std({ color: 0x5d7a3a, roughness: 0.8 })); crate.position.y = 0.3; g.add(crate);
    const lid = new THREE.Group(); lid.position.set(0, 0.51, -0.25); g.add(lid); const lm = new THREE.Mesh(box(0.64, 0.05, 0.52), std({ color: 0x4e6a30, roughness: 0.8 })); lm.position.z = 0.26; lid.add(lm);
    const stripe = new THREE.Mesh(box(0.63, 0.06, 0.51), yellow); stripe.position.y = 0.3; g.add(stripe);
    const glint = c.sprite ? c.sprite(0xfff0a0, 0.5, 0.8, 0.8) : null; if (glint) { glint.position.y = 0.75; g.add(glint); }
    g.visible = false;
    return { g, lid, glint, z: GATE.z - 2, x: CHC, open: false, t: 0, live: false, sink: 0 };
  })();
  const raftStart = () => { raft.live = true; raft.open = false; raft.t = 0; raft.sink = 0; raft.z = GATE.z - 2; raft.x = CHC + rnd(-1, 1); raft.lid.rotation.x = 0; raft.g.visible = true; };

  // ======== 3. things to climb and use ========
  // a steel ledge high on the east wall, under the vault, up a ladder (the climbing cable runs up beside it)
  const LEDGE = { x0: X1 - 1.9, z0: 22.0, z1: 26.0, y: 2.6 };
  {
    const L = LEDGE, w = X1 - L.x0, d = L.z1 - L.z0, cx = (L.x0 + X1) / 2, cz = (L.z0 + L.z1) / 2;
    solid(cx, L.y - 0.2, cz, w, 0.2, d, 0, 'metal');
    const grid = add(box(w, 0.08, d), std({ color: 0x3c4448, roughness: 0.5, metalness: 0.7 }), cx, L.y - 0.04, cz);
    grid.castShadow = !lite;
    for (const z of [L.z0 + 0.3, L.z1 - 0.3]) { const br = add(box(0.08, 0.08, 0.08), steel, L.x0 + 0.2, L.y - 0.3, z); br.scale.set(1, 1, 1); const st = add(box(0.06, 0.06, Math.hypot(w, 1.2)), steel, cx + 0.2, L.y - 0.7, z); st.rotation.set(0, Math.PI / 2, 0); st.rotation.z = Math.atan2(1.2, w); }
    // rails: the two ends and the inner edge, with a gap at the ladder
    const railMat = std({ color: 0xd8b020, roughness: 0.5, metalness: 0.4 }), gap = [cz - 0.65, cz + 0.65];
    for (const z of [L.z0 + 0.03, L.z1 - 0.03]) { add(box(w, 0.05, 0.05), railMat, cx, L.y + 0.95, z); add(box(w, 0.04, 0.04), railMat, cx, L.y + 0.5, z); solid(cx, L.y, z, w, 1.0, 0.08); }
    for (const [za, zb] of [[L.z0, gap[0]], [gap[1], L.z1]]) { const zc = (za + zb) / 2, len = zb - za; add(box(0.05, 0.05, len), railMat, L.x0 + 0.03, L.y + 0.95, zc); add(box(0.04, 0.04, len), railMat, L.x0 + 0.03, L.y + 0.5, zc); solid(L.x0 + 0.04, L.y, zc, 0.08, 1.0, len); }
    for (const z of [L.z0, gap[0], gap[1], L.z1]) add(box(0.05, 1.0, 0.05), railMat, L.x0 + 0.03, L.y + 0.5, THREE.MathUtils.clamp(z, L.z0 + 0.03, L.z1 - 0.03));
    // the ladder up the ledge's front, and a sign
    const lx = L.x0 - 0.05, lad = std({ color: 0x8a9298, roughness: 0.45, metalness: 0.8 });
    for (const dz of [-0.28, 0.28]) add(box(0.05, L.y + 1.0, 0.05), lad, lx, (L.y + 1.0) / 2, cz + dz);
    for (let y = 0.3; y < L.y + 0.9; y += 0.3) add(cyl(0.02, 0.56, 6), lad, lx, y, cz).rotation.x = Math.PI / 2;
  }
  const ascents = [{ foot: new THREE.Vector3(LEDGE.x0 - 0.7, 0, (LEDGE.z0 + LEDGE.z1) / 2), dir: new THREE.Vector3(1, 0, 0), deck: LEDGE.y, edge: 0.7, exit: 0.6, top: 4.72 }];

  // the rope swing across the channel: a crate (and a step up to it) each side, a rope from the vault
  const SW = { z: 8.0, xw: CH0 - 1.1, xe: CH1 + 1.1, top: 1.0, hands: 2.05, dip: 0.62 };
  for (const [x, s] of [[SW.xw, -1], [SW.xe, 1]]) {
    const cr = std({ color: 0x8a6438, roughness: 0.9 });
    add(box(1.2, SW.top, 1.2), cr, x, SW.top / 2, SW.z); solid(x, 0, SW.z, 1.2, SW.top, 1.2, 0, 'wood');
    add(box(0.9, 0.5, 1.1), cr, x + s * 1.05, 0.25, SW.z); solid(x + s * 1.05, 0, SW.z, 0.9, 0.5, 1.1, 0, 'wood');
    for (const yy of [0.2, 0.8]) add(box(1.22, 0.06, 1.22), std({ color: 0x5a4024, roughness: 0.9 }), x, yy, SW.z);
  }
  const anchor = new THREE.Vector3(CHC, archY(CHC) - 0.12, SW.z);
  add(new THREE.TorusGeometry(0.12, 0.03, 6, 12), steel, anchor.x, anchor.y + 0.02, anchor.z);
  const ropeMat = std({ color: 0xa08a5a, roughness: 0.95 });
  const rope = new THREE.Mesh(cyl(0.035, 1, 6), ropeMat); group.add(rope);
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), ropeMat); group.add(knot);
  const mkZip = (x0, x1) => {
    const from = new THREE.Vector3(x0, SW.top + SW.hands, SW.z), to = new THREE.Vector3(x1, SW.top + SW.hands, SW.z), dir = new THREE.Vector3(Math.sign(x1 - x0), 0, 0);
    return { from, to, dir, length: Math.abs(x1 - x0) * 1.12, board: new THREE.Vector3(x0, SW.top, SW.z), swing: true,
      point(s, out = new THREE.Vector3()) { return out.set(x0 + (x1 - x0) * s, from.y - SW.dip * Math.sin(Math.PI * s) - 0.15 * Math.sin(Math.PI * s) ** 4, SW.z + 0.25 * Math.sin(Math.PI * s)); } };
  };
  const ziplines = [mkZip(SW.xw + 0.1, SW.xe - 0.1), mkZip(SW.xe - 0.1, SW.xw + 0.1)];
  let ropeRest = SW.xw + 0.25, ropeEnd = new THREE.Vector3(SW.xw + 0.25, SW.top + SW.hands, SW.z), ropeSw = 0, ropeSwV = 0, rodeWas = false;
  const ropeTo = (end) => { _v.subVectors(end, anchor); const L = Math.max(0.01, _v.length()); rope.position.copy(anchor).addScaledVector(_v, 0.5); rope.scale.set(1, L, 1); rope.quaternion.setFromUnitVectors(_w.set(0, 1, 0), _v.divideScalar(L)); knot.position.copy(end); };

  // the sluice's hand wheel by the gate, on the west ledge
  const wheel = (() => {
    const at = new THREE.Vector3(CH0 - 0.9, 1.15, GATE.z - 0.8), g = new THREE.Group(); g.position.copy(at); group.add(g);
    add(cyl(0.08, at.y, 10), steel, at.x, at.y / 2, at.z);
    const w = new THREE.Group(); w.position.y = 0.05; g.add(w);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 18), red); rim.rotation.x = Math.PI / 2; w.add(rim);
    for (let i = 0; i < 3; i++) { const sp = new THREE.Mesh(box(0.62, 0.025, 0.04), red); sp.rotation.y = (i * Math.PI) / 3; w.add(sp); }
    return { at, w, turning: 0, cool: 0 };
  })();

  // ======== 5. the breaker box by the stair: the tunnel's lights out ========
  const brk = (() => {
    const at = new THREE.Vector3(X1 - 0.12, 1.45, 30.6), g = new THREE.Group(); g.position.copy(at); group.add(g);
    g.add(new THREE.Mesh(box(0.18, 0.7, 0.5), std({ color: 0x6a7078, roughness: 0.6, metalness: 0.5 })));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.12), yellow); sign.position.set(-0.095, 0.22, 0); sign.rotation.y = -Math.PI / 2; g.add(sign);
    const sw = new THREE.Group(); sw.position.set(-0.1, -0.05, 0); g.add(sw); const hd = new THREE.Mesh(box(0.06, 0.2, 0.06), dark); hd.position.y = 0.08; sw.add(hd);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0x40ff60, toneMapped: false }); const lp = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), lampMat); lp.position.set(-0.1, -0.25, 0.15); g.add(lp);
    return { at, sw, lampMat, off: false, k: 0 };
  })();
  const dark0 = document.createElement('div'); // (the dark: all but a circle of torchlight where you aim)
  dark0.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:none;background:radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 13vmin, rgba(2,4,6,0.78) 30vmin, rgba(1,2,3,0.94) 60vmin)';
  const flood0 = document.createElement('div'); // (the flood's alarm: red pulsing at the edges)
  flood0.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(ellipse at 50% 50%, rgba(255,0,0,0) 45%, rgba(255,20,10,0.55) 100%)';
  const brkSet = (off, local = true) => {
    if (brk.off === off) return;
    brk.off = off; play('breaker', { volume: 0.9, pos: brk.at, camera: cam, wet: 0.6, echo: 0.6 });
    if (off) { sparks(brk.at, 10); play('shortOut', { volume: 0.5, pos: brk.at, camera: cam, wet: 0.5, echo: 0.4 }); }
    if (local) send({ k: 'brk', v: off ? 1 : 0 });
  };

  // ======== 6. the rat swarm out of the nest ========
  const NEST = new THREE.Vector3(X0 + 1.8, 0, Z1 - 2.2);
  const swarm = (() => {
    const n = lite ? SWARM.nLite : SWARM.n;
    const body = new THREE.SphereGeometry(0.1, 7, 5); body.scale(0.8, 0.7, 1.7); body.translate(0, 0.08, 0);
    const head = new THREE.ConeGeometry(0.07, 0.16, 6); head.rotateX(Math.PI / 2); head.translate(0, 0.08, 0.22);
    const tail = new THREE.CylinderGeometry(0.012, 0.006, 0.32, 4); tail.rotateX(Math.PI / 2 - 0.25); tail.translate(0, 0.05, -0.3);
    const parts = [body, head, tail].map((g) => g.toNonIndexed()); const pos = []; for (const g of parts) pos.push(...g.attributes.position.array);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
    const im = new THREE.InstancedMesh(geo, std({ color: 0x3a3028, roughness: 0.95 }), n); im.count = 0; im.frustumCulled = false; group.add(im);
    return { im, n, list: [], cool: 0, talk: 0 };
  })();
  const burst = () => {
    if (swarm.cool > 0) return; swarm.cool = SWARM.again; swarm.list.length = 0;
    for (let i = 0; i < swarm.n; i++) swarm.list.push({ x: NEST.x + rnd(-0.5, 0.5), z: NEST.z + rnd(-0.5, 0.5), vx: 0, vz: -1, delay: i * 0.06 + rnd(0, 0.3), end: rnd(-2, 26), lane: rnd(X0 + 0.5, CH0 - 0.9), a: Math.PI, done: false, ph: rnd(0, 6) });
    play('scrabble', { volume: 0.9, pos: NEST, camera: cam, wet: 0.6, echo: 0.5 }); for (let i = 0; i < 3; i++) play('ratSqueak', { volume: 0.6, rate: rnd(0.8, 1.3), pos: NEST, camera: cam, wet: 0.6, echo: 0.4, delay: i * 0.15 });
  };

  // ======== 7. water on the lens ========
  const lens = (() => {
    const cv = document.createElement('canvas'); cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:4';
    const uw = document.createElement('div'); uw.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(ellipse at 50% 30%, rgba(60,140,120,0.45), rgba(10,40,36,0.85))';
    const mist = document.createElement('div'); mist.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(ellipse at 50% 60%, rgba(230,245,245,0.0) 20%, rgba(220,240,240,0.55) 100%)';
    return { cv, ctx: cv.getContext('2d'), uw, mist, drops: [], uwK: 0, mistK: 0, w: 0, h: 0 };
  })();
  const lensSplash = (k = 1) => { const n = Math.round(4 + 14 * k); for (let i = 0; i < n && lens.drops.length < 60; i++) lens.drops.push({ x: Math.random(), y: Math.random() * 0.9, r: rnd(0.008, 0.03) * (0.6 + k * 0.6), vy: 0, t: 0, life: rnd(1.5, 4), stick: rnd(0.2, 1.2), trail: [] }); };
  const drawLens = (dt) => {
    const L = lens, cv = L.cv, W = Math.round(innerWidth / 2), H = Math.round(innerHeight / 2);
    if (!L.drops.length && L.w === 0) return;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    L.w = L.drops.length; const g = L.ctx; g.clearRect(0, 0, W, H);
    for (let i = L.drops.length - 1; i >= 0; i--) {
      const d = L.drops[i]; d.t += dt; if (d.t > d.life || d.y > 1.1) { L.drops.splice(i, 1); continue; }
      if (d.t > d.stick) { d.vy += dt * 0.25 * (d.r * 30); d.y += d.vy * dt; if (Math.random() < dt * 8) d.trail.push([d.x, d.y, d.r * 0.4]); if (d.trail.length > 12) d.trail.shift(); }
      const a = Math.min(1, (d.life - d.t) / 0.6), x = d.x * W, y = d.y * H, r = d.r * H;
      for (const [tx, ty, tr] of d.trail) { g.fillStyle = `rgba(200,230,235,${0.18 * a})`; g.beginPath(); g.arc(tx * W, ty * H, tr * H, 0, 6.283); g.fill(); }
      const gr = g.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${0.55 * a})`); gr.addColorStop(0.5, `rgba(180,215,220,${0.22 * a})`); gr.addColorStop(1, `rgba(40,60,60,${0.35 * a})`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill();
    }
  };
  { const parent = c.canvas?.parentNode ?? document.body; for (const el of [dark0, flood0, lens.uw, lens.mist, lens.cv]) parent.appendChild(el); }

  // ======== 8. floating ========
  const floatAt = (x, z, y, st) => { // (the water's top where something lies, if it floats there, else null)
    if (!(x > X0 && x < X1 && z > Z0 && z < Z1)) return null;
    const inCh = x > CH0 && x < CH1, lvl = st.levelAt(z);
    if (inCh && y < lvl + 0.5) return lvl;
    if (st.deep && y < st.level + 0.5) return st.level;
    return null;
  };

  // ======== 10. graffiti and chipped bricks ========
  const tags = new Map(); // (who -> mesh)
  const tagTex = (name, col) => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 128; const g = cv.getContext('2d');
    const hex = '#' + col.toString(16).padStart(6, '0'), txt = String(name || 'You').slice(0, 12);
    g.translate(128, 66); g.rotate(-0.08); g.font = `italic 900 ${txt.length > 7 ? 38 : 50}px Impact, "Arial Black", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = 'rgba(10,10,14,0.92)'; g.strokeText(txt, 0, 0);
    g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.strokeText(txt, 0, 0); g.fillStyle = hex; g.fillText(txt, 0, 0);
    g.fillStyle = hex; for (let i = 0; i < 6; i++) { const x = rnd(-90, 90), l = rnd(8, 26); g.fillRect(x, 12, 3, l); g.beginPath(); g.arc(x + 1.5, 12 + l, 2.6, 0, 6.283); g.fill(); }
    g.font = 'bold 30px sans-serif'; g.fillText('★', 100, -30);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const putTag = (who, p, face, col, name) => {
    const old = tags.get(who); if (old) { group.remove(old); old.material.map.dispose(); old.material.dispose(); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.85), new THREE.MeshStandardMaterial({ map: tagTex(name, col), transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    const N = [[1, 0], [-1, 0], [0, 1], [0, -1]][face] ?? [1, 0]; m.position.set(p[0] + N[0] * 0.03, p[1], p[2] + N[1] * 0.03); m.rotation.y = Math.atan2(N[0], N[1]); m.renderOrder = 3; m.userData.ghost = true;
    group.add(m); tags.set(who, m);
  };
  const wallHit = (o) => { // (where the camera's aim meets a wall of the tunnel within reach of the hero: {p, face}, or null)
    if (!cam || !o.hero) return null; const d = cam.getWorldDirection(_v), s = cam.position; let best = null;
    const tryPlane = (axis, val, face) => { const dv = axis === 'x' ? d.x : d.z; if (Math.abs(dv) < 1e-3) return; const t = ((val) - (axis === 'x' ? s.x : s.z)) / dv; if (t <= 0) return; const hp = s.clone().addScaledVector(d, t);
      if (hp.y < 0.35 || hp.y > 3.4 || hp.distanceTo(o.hero) > 3.6) return; if (axis === 'x' ? hp.z < Z0 + 0.6 || hp.z > Z1 - 0.6 : hp.x < X0 + 0.6 || hp.x > X1 - 0.6) return; if (!best || t < best.t) best = { t, p: [hp.x, hp.y, hp.z], face }; };
    tryPlane('x', X0 + 0.06, 0); tryPlane('x', X1 - 0.06, 1); tryPlane('z', Z0 + 0.06, 2); tryPlane('z', Z1 - 0.06, 3);
    return best;
  };
  let myTagged = false, lastO = {};
  const spray = () => {
    const o = lastO; if (myTagged || !o.hero || !c.inside(o.hero)) return false;
    const h = wallHit(o); if (!h) return false;
    const name = o.tagName || 'You', col = tagColour(name);
    putTag('me', h.p, h.face, col, name); myTagged = true;
    play('spray', { volume: 0.7, pos: _v.set(...h.p), camera: cam, wet: 0.4, echo: 0.3 });
    spoutC(_v.set(...h.p), 4, 0.4, [((col >> 16) & 255) / 255, ((col >> 8) & 255) / 255, (col & 255) / 255], 0.12);
    send({ k: 'tag', p: h.p.map((v) => Math.round(v * 100) / 100), f: h.face, c: col, s: name.slice(0, 12) });
    return true;
  };

  // ======== the Use prompt (Pick up / use near the wheel, the lever, the breaker; the Spray on a touch screen) ========
  const useEl = document.createElement('button');
  useEl.type = 'button'; useEl.style.cssText = 'position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:30;display:none;padding:8px 14px;border-radius:18px;border:2px solid rgba(255,255,255,0.7);background:rgba(10,16,18,0.72);color:#fff;font:600 14px system-ui,sans-serif;letter-spacing:0.02em;touch-action:none';
  useEl.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); use(); });
  (c.canvas?.parentNode ?? document.body).appendChild(useEl);
  let useWhat = null;
  const nearUse = (o) => {
    const p = o.hero; if (!p || !c.inside(p)) return null;
    const near = (q, r = 1.7) => Math.hypot(p.x - q.x, p.z - q.z) < r && Math.abs(p.y + 1 - q.y) < 1.6;
    if (near(wheel.at) && wheel.turning <= 0) return { k: 'wheel', label: wheel.cool > 0 ? 'Wheel jammed' : 'Turn the sluice wheel' };
    if (near(fan.leverAt) && fan.on) return { k: 'lever', label: 'Pull the fan lever' };
    if (near(brk.at)) return { k: 'brk', label: brk.off ? 'Lights on' : 'Lights out' };
    if (o.isTouch && !myTagged && wallHit(o)) return { k: 'spray', label: 'Spray your tag' };
    return null;
  };
  function use() {
    const w = useWhat; if (!w) return false;
    if (w.k === 'wheel') { if (wheel.cool > 0) { play('creak', { volume: 0.5, rate: 1.3, pos: wheel.at, camera: cam }); return true; } wheel.turning = 1.8; play('creak', { volume: 0.8, pos: wheel.at, camera: cam, wet: 0.5, echo: 0.4 }); return true; }
    if (w.k === 'lever') { fanSet(false); return true; }
    if (w.k === 'brk') { brkSet(!brk.off); return true; }
    if (w.k === 'spray') return spray();
    return false;
  }

  // ======== online ========
  let sendFn = null;
  const send = (m) => { try { sendFn?.(m); } catch (e) { console.warn('tun send', e); } };
  const net = (m) => {
    if (m.k === 'fan') fanSet(!!m.v, false);
    else if (m.k === 'brk') brkSet(!!m.v, false);
    else if (m.k === 'wheel') c.startSurge?.();
    else if (m.k === 'tag' && Array.isArray(m.p)) putTag('p' + m.id, m.p, m.f | 0, m.c | 0, m.s);
  };
  const netState = (s) => { if (!s) return; fanSet(!!s.fan, false); brkSet(!!s.brk, false); for (const t of s.tags ?? []) putTag('p' + t.id, t.p, t.f | 0, t.c | 0, t.s); };

  // ======== every frame ========
  let awayDone = false, swept = false, sirenT = 0, flashT = 0, darkK = 0, floodVis = 0, wasFire = false;
  const update = (dt, o, st) => {
    time += dt; cam = o.camera; fx = st.effects; lastO = o; sendFn = o.send ?? null;
    const hero = o.hero, here = st.here;
    // --- the fan ---
    if (fan.on) { fan.onT += dt; if (fan.onT > FAN.auto) fanSet(false); }
    fan.k += ((fan.on ? 1 : FAN.idle / FAN.spin) - fan.k) * Math.min(1, dt * (fan.on ? 0.7 : 0.35));
    fan.rotor.rotation.z -= fan.k * FAN.spin * Math.PI * 2 * dt;
    fan.lampMat.color.setHex(fan.on ? (Math.sin(time * 9) > 0 ? 0xff3020 : 0x401010) : 0x40ff60);
    fan.handle.rotation.z = fan.on ? -0.9 : 0.4;
    { const d = cam ? cam.position.distanceTo(fan.at) : 99; fanSound(fan.k, here ? Math.max(0, 1 - d / 40) : 0); }
    if (fan.k > 0.25 && fx?.smoke) { // (smoke drawn toward it)
      for (const p of fx.smoke.list) { const dz = fan.at.z - p.pos.z; if (dz < 0 || dz > FAN.range || p.pos.x < X0 || p.pos.x > X1) continue; _v.subVectors(fan.at, p.pos); const L = _v.length(); if (L < 0.8) { p.age = p.life; continue; } p.pos.addScaledVector(_v, (FAN.smoke * fan.k * (1 - dz / FAN.range)) / L * dt); }
      if (here && Math.random() < dt * 6 * fan.k) spoutC(_v.set(fan.at.x + rnd(-1, 1), fan.at.y + rnd(-1, 1), fan.at.z - 3), 1, 0.2, [0.7, 0.72, 0.7], 0.1);
    }
    // --- the raft ---
    if (o.canCarry && !raft.live && !raft.done) { raftStart(); raft.done = true; }
    if (raft.live) {
      const fl = st.deep ? 2.2 : RAFT.speed + 3.2 * st.surge;
      if (!raft.open || raft.sink <= 0) raft.z -= fl * dt;
      raft.x += Math.sin(time * 0.4) * 0.15 * dt; raft.x = THREE.MathUtils.clamp(raft.x, CH0 + 0.8, CH1 - 0.8);
      const pull = pullAt(_v.set(raft.x, 0, raft.z)); if (pull) { raft.x += pull.x * dt * 0.6; raft.z += pull.z * dt * 0.6; }
      if (raft.z < Z0 + 2.2) raft.sink += dt;
      const y = st.levelAt(raft.z) + 0.02 - raft.sink * 0.4 + Math.sin(time * 2.1) * 0.015;
      raft.g.position.set(raft.x, y, raft.z); raft.g.rotation.z = Math.sin(time * 1.3) * 0.05; raft.g.rotation.x = Math.sin(time * 1.7) * 0.04; raft.g.rotation.y += dt * 0.08;
      if (raft.glint) raft.glint.material.opacity = raft.open ? 0 : 0.35 + 0.3 * Math.sin(time * 3);
      if (!raft.open && hero && o.canCarry && Math.hypot(hero.x - raft.x, hero.z - raft.z) < RAFT.reach && hero.y < 1.5) {
        raft.open = true; play('magIn', { volume: 0.7, rate: 0.6, pos: raft.g.position, camera: cam }); play('splash', { volume: 0.5, rate: 1.1, pos: raft.g.position, camera: cam });
        const xl = Math.abs(hero.x - CH0) < Math.abs(hero.x - CH1) ? CH0 - 0.8 : CH1 + 0.8; give([[pick(), xl, raft.z - 0.4], [pick(), xl, raft.z + 0.4], [pick(), xl, raft.z + 1.1]]);
      }
      if (raft.open) raft.lid.rotation.x = Math.max(raft.lid.rotation.x - dt * 5, -1.9);
      if (raft.sink > 2) { raft.live = false; raft.g.visible = false; ring(raft.x, st.level, raft.z, 1.4, 1.2); }
    }
    // --- the rope swing ---
    { const z = o.heroZip; const rides = !!(z && z.swing && o.heroGrip);
      if (rides) { ropeEnd.copy(o.heroGrip); ropeRest = z.to.x; ropeSw = 0; ropeSwV = (z.dir.x) * 0.3; if (!rodeWas) play('whoosh', { volume: 0.5, pos: o.heroGrip, camera: cam }); }
      else { ropeSwV += (-ropeSw * 3 - ropeSwV * 0.5) * dt; ropeSw += ropeSwV * dt; const tx = ropeRest + ropeSw; ropeEnd.x += (tx - ropeEnd.x) * Math.min(1, dt * 3); ropeEnd.y += (SW.top + SW.hands - ropeEnd.y) * Math.min(1, dt * 3); ropeEnd.z += (SW.z - ropeEnd.z) * Math.min(1, dt * 3); }
      if (rodeWas && !rides && hero) play('magDrop', { volume: 0.3, rate: 0.7, pos: hero, camera: cam });
      rodeWas = rides; ropeTo(ropeEnd); }
    // --- the wheel ---
    wheel.cool = Math.max(0, wheel.cool - dt);
    if (wheel.turning > 0) { wheel.turning -= dt; wheel.w.rotation.y += dt * 5; if (hero && Math.hypot(hero.x - wheel.at.x, hero.z - wheel.at.z) > 2.2) wheel.turning = 0;
      else if (wheel.turning <= 0) { if (c.startSurge?.()) { wheel.cool = 60; send({ k: 'wheel' }); play('clang', { volume: 0.8, rate: 0.7, pos: wheel.at, camera: cam, wet: 0.6, echo: 0.5 }); } else play('creak', { volume: 0.5, rate: 1.3, pos: wheel.at, camera: cam }); } }
    else if (st.surge > 0.05) wheel.w.rotation.y += dt * st.surge * 2;
    // --- the lights out ---
    darkK += ((brk.off ? 1 : 0) - darkK) * Math.min(1, dt * (brk.off ? 8 : 3));
    brk.sw.rotation.z = brk.off ? 0.8 : -0.4; brk.lampMat.color.setHex(brk.off ? 0xff2010 : 0x40ff60);
    if (darkK > 0.01) {
      for (const L of lamps) { L.bulbMat.color.multiplyScalar(1 - darkK); L.halo.material.opacity *= 1 - darkK; L.wash.material.opacity *= 1 - darkK; L.fl.material.opacity *= 1 - darkK; L.glint.material.opacity *= 1 - darkK; }
      for (const sp of fairy.spans) { for (const b of sp.bulbs) { if (!sp.dead) b.m.color.setHex(darkK > 0.5 ? 0x2a2418 : 0xffd89a); if (b.h) b.h.visible = !sp.dead && darkK < 0.5; } sp.wash.material.opacity = (sp.dead ? sp.wash.material.opacity : 0.16) * (1 - darkK); }
      den.glow.forEach((m) => { m.material.opacity *= 1 - darkK; }); den.lampHalo.material.opacity *= 1 - darkK;
      shaftMat.opacity *= 1 - 0.4 * darkK;
      glow.halos.forEach((h2) => { h2.material.opacity = Math.min(1, h2.material.opacity * (1 + 0.8 * darkK)); }); // (the mushrooms stand out)
    }
    const fire = !!o.heroFire; if (fire && !wasFire) flashT = 0.07; if (fire && Math.random() < dt * 14) flashT = 0.06; wasFire = fire; flashT = Math.max(0, flashT - dt);
    dark0.style.opacity = (here ? darkK * st.inK * (flashT > 0 ? 0.35 : 1) : 0).toFixed(3);
    // --- the flood: the siren, red light everywhere, the red edge of the screen; swept off your feet ---
    const flood = st.flood && st.phase !== 'calm';
    floodVis += ((flood ? 1 : 0) - floodVis) * Math.min(1, dt * 2);
    if (flood && here) { sirenT -= dt; if (sirenT <= 0) { sirenT = 3.1; play('siren', { volume: 0.9, pos: st.gateAt, camera: cam, wet: 0.7, echo: 0.6 }); play('siren', { volume: 0.7, rate: 0.97, pos: _v.set(CHC, 3, Z0 + 1), camera: cam, wet: 0.7, echo: 0.6, delay: 0.4 }); } }
    else sirenT = 0;
    if (floodVis > 0.01) { const pulse = 0.5 + 0.5 * Math.sin(time * 6); for (const L of lamps) { L.bulbMat.color.lerp(_w.set(1, 0.08 * pulse, 0.05), floodVis).multiplyScalar(0.5 + 0.5 * pulse); L.wash.material.color.setRGB(1, 0.75 - 0.6 * floodVis, 0.45 - 0.4 * floodVis); } }
    else for (const L of lamps) L.wash.material.color.setHex(0xffc070);
    flood0.style.opacity = (here ? floodVis * st.inK * (0.25 + 0.35 * Math.max(0, Math.sin(time * 6))) : 0).toFixed(3);
    if (flood && st.surge > 0.6 && hero && here && hero.x > CH0 && hero.x < CH1 && hero.y < st.level && !swept) { swept = true; o.swept?.(); lensSplash(1.2); }
    if (!flood) swept = false;
    // --- the rats ---
    swarm.cool = Math.max(0, swarm.cool - dt);
    if (swarm.list.length) {
      let live = 0;
      for (let i = 0; i < swarm.list.length; i++) { const r = swarm.list[i]; if (r.done) continue; if (r.delay > 0) { r.delay -= dt; live++; continue; } live++;
        let tx = r.lane - r.x, tz = r.end - r.z; const d = Math.hypot(tx, tz); if (d < 0.4) { r.done = true; continue; } tx /= d; tz /= d;
        for (const p of o.people ?? []) { const dx = r.x - p.x, dz = r.z - p.z, dd = Math.hypot(dx, dz); if (dd < 1.6 && dd > 1e-3 && Math.abs(p.y) < 1) { tx += (dx / dd) * (1.6 - dd) * 2.2; tz += (dz / dd) * (1.6 - dd) * 0.6; } }
        const L = Math.hypot(tx, tz) || 1, sp = SWARM.speed * (0.8 + 0.3 * Math.sin(time * 9 + r.ph));
        r.vx += ((tx / L) * sp - r.vx) * Math.min(1, dt * 6); r.vz += ((tz / L) * sp - r.vz) * Math.min(1, dt * 6);
        r.x = THREE.MathUtils.clamp(r.x + r.vx * dt, X0 + 0.25, CH0 - 0.4); r.z += r.vz * dt; r.a = Math.atan2(r.vx, r.vz);
        _m.compose(_v.set(r.x, Math.abs(Math.sin(time * 18 + r.ph)) * 0.025, r.z), _q.setFromEuler(_e.set(0, r.a, Math.sin(time * 20 + r.ph) * 0.1)), _s); swarm.im.setMatrixAt(i, _m); }
      swarm.im.count = swarm.list.length; swarm.im.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < swarm.list.length; i++) if (swarm.list[i].done) { _m.makeScale(0, 0, 0); swarm.im.setMatrixAt(i, _m); }
      swarm.talk -= dt; if (swarm.talk < 0 && live) { swarm.talk = rnd(0.2, 0.5); const r = swarm.list[Math.floor(Math.random() * swarm.list.length)]; if (!r.done) play('ratSqueak', { volume: 0.4, rate: rnd(0.8, 1.4), pos: _v.set(r.x, 0.2, r.z), camera: cam, wet: 0.6, echo: 0.4 }); }
      if (!live) { swarm.list.length = 0; swarm.im.count = 0; }
    }
    // --- water on the lens; the murk under the water; mist by the pours ---
    if (here && cam) {
      const under = cam.position.y < st.camLevel - 0.02; lens.uwK += ((under ? 1 : 0) - lens.uwK) * Math.min(1, dt * 6);
      if (st.soak > 0 && Math.random() < dt * 0.8 * Math.min(1, st.soak / 10)) lensSplash(0.15);
      if (st.storm > 0.3) for (const g2 of rain.list) if (Math.abs(cam.position.x - g2.x) < g2.w && Math.abs(cam.position.z - g2.z) < 1.2 && Math.random() < dt * 3) lensSplash(0.1);
      let mk = 0; for (const s of st.pours) { const d = Math.hypot(cam.position.x - s.x, cam.position.z - s.z); mk = Math.max(mk, 1 - d / 3.5); } lens.mistK += (Math.max(0, mk) - lens.mistK) * Math.min(1, dt * 2);
      if (under && lens.uwK > 0.5 && Math.random() < dt * 2) lensSplash(0.4);
    } else { lens.uwK = Math.max(0, lens.uwK - dt * 4); lens.mistK = Math.max(0, lens.mistK - dt * 2); }
    lens.uw.style.opacity = lens.uwK.toFixed(3); lens.mist.style.opacity = (lens.mistK * 0.8).toFixed(3);
    if (!lite && c.canvas) { const want = lens.uwK > 0.3 ? `blur(${(1.5 * lens.uwK).toFixed(2)}px) hue-rotate(-10deg)` : ''; if (c.canvas.style.filter !== want) c.canvas.style.filter = want; }
    if (lens.uwK > 0.01) lens.uw.style.transform = `scale(${1.04 + 0.02 * Math.sin(time * 2.3)}) translate(${(Math.sin(time * 1.7) * 6).toFixed(1)}px, ${(Math.sin(time * 1.3) * 4).toFixed(1)}px)`;
    drawLens(dt);
    // --- the Use prompt ---
    useWhat = nearUse(o);
    if (useWhat) { const t = (o.isTouch ? '' : `${o.useKey ?? 'F'}  `) + useWhat.label; if (useEl.textContent !== t) useEl.textContent = t; useEl.style.display = 'block'; } else useEl.style.display = 'none';
  };

  // things floating: loot on the water (gearDrops items: { ground, at }) and knocked-down CPU soldiers
  let fst = null;
  const floatItems = (items, dt) => {
    if (!fst) return;
    for (const it of items) { const g = it.ground; if (!g || !it.at) continue; const top = floatAt(g.position.x, g.position.z, g.position.y, fst); if (top === null) { it.fl = null; continue; }
      const f = it.fl ?? (it.fl = { ph: Math.random() * 6, vx: 0 }), inCh = g.position.x > CH0 && g.position.x < CH1;
      let vz = -(inCh ? (fst.deep ? 2.2 : 0.7 + 3.3 * fst.surge) : fst.deep ? 0.8 : 0), vx = 0;
      const pl = pullAt(g.position); if (pl) { vx += pl.x * 0.5; vz += pl.z * 0.5; }
      g.position.x += vx * dt; g.position.z = Math.max(Z0 + 1.0, g.position.z + vz * dt); if (inCh && !fst.deep) g.position.x = THREE.MathUtils.clamp(g.position.x, CH0 + 0.3, CH1 - 0.3);
      g.position.y = top + 0.03 + Math.sin(time * 2 + f.ph) * 0.02; g.rotation.y += dt * 0.3 * Math.sin(f.ph);
      it.at.x = g.position.x; it.at.y = g.position.z; }
  };
  const floatBodies = (roots, dt) => {
    if (!fst) return;
    for (const r of roots) { const p = r.position, top = floatAt(p.x, p.z, p.y, fst); if (top === null) continue;
      const inCh = p.x > CH0 && p.x < CH1, vz = -(inCh ? (fst.deep ? 2 : 0.6 + 3 * fst.surge) : fst.deep ? 0.7 : 0);
      p.z = Math.max(Z0 + 1.2, p.z + vz * dt); p.y = top - 0.25 + Math.sin(time * 1.6 + p.x) * 0.03; r.rotation.y += dt * 0.15; }
  };

  return {
    ascents, ziplines, LEDGE, fan, raft, wheel, brk, swarm, tags, lens, NEST,
    get dark() { return brk.off; }, get fanOn() { return fan.on; },
    update(dt, o, st) { fst = st; awayDone = false; update(dt, o, st); },
    away() { if (awayDone) return; awayDone = true; fanSound(0, 0); for (const el of [dark0, flood0, lens.uw, lens.mist]) el.style.opacity = '0'; lens.drops.length = 0; lens.cv.getContext('2d').clearRect(0, 0, lens.cv.width, lens.cv.height); useEl.style.display = 'none'; useWhat = null; if (c.canvas && c.canvas.style.filter) c.canvas.style.filter = ''; },
    pullAt, floatItems, floatBodies, lensSplash, use, spray, net, netState,
    // a bullet's hit: the fan's box (roars up), the breaker (lights out), the nest (rats), the bricks chipped
    shot(p) {
      if (p.distanceTo(fan.boxAt) < 0.45) { fanSet(true); return true; }
      if (p.distanceTo(brk.at) < 0.5) { brkSet(!brk.off); return true; }
      if (Math.hypot(p.x - NEST.x, p.z - NEST.z) < 2.2 && p.y < 1.5) burst();
      const wall = Math.min(Math.abs(p.x - X0), Math.abs(p.x - X1)) < 0.35 || p.y > archY(p.x) - 0.4 || Math.abs(p.z - Z0) < 0.35 || Math.abs(p.z - Z1) < 0.35;
      if (wall) { spoutC(p, 5, 0.9, [0.62, 0.36, 0.28], 0.07); spoutC(p, 3, 1.6, [0.45, 0.25, 0.2], 0.035);
        if (p.x > CH0 && p.x < CH1 && p.y > 1.5) { p = p.clone(); const t = Math.sqrt((2 * (p.y - (fst?.level ?? 0.2))) / 9.8); setTimeout(() => { ring(p.x, fst?.level ?? 0.2, p.z, 0.4, 0.7); play('plop', { volume: 0.4, rate: rnd(0.9, 1.2), pos: p, camera: cam, wet: 0.6, echo: 0.4 }); }, t * 1000); } }
      return false;
    },
    blast(p) { if (p.distanceTo(NEST) < 9) burst(); if (p.distanceTo(fan.boxAt) < 3) fanSet(true); if (p.distanceTo(brk.at) < 3 && !brk.off) brkSet(true); lensSplash(0.2); },
    reset() {
      fanSet(false, false); fan.k = FAN.idle / FAN.spin; brkSet(false, false); darkK = 0;
      raft.live = false; raft.done = false; raft.g.visible = false;
      swarm.list.length = 0; swarm.im.count = 0; swarm.cool = 0; wheel.cool = 0; wheel.turning = 0;
      for (const [who, m] of tags) { group.remove(m); m.material.map.dispose(); m.material.dispose(); tags.delete(who); } myTagged = false;
      lens.drops.length = 0; swept = false;
    },
  };
}
