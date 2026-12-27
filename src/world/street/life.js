// What moves about the street on its own (seen only; each player's own):
//  - Litter and leaves blown along the gutters and the open ground near the camera, tumbling, hopping in the gusts.
//  - Steam from the market stalls and from vents low on the alley walls, curling up and thinning.
//  - Birds perched along the power wires (world/street/props.js wires): they shuffle and peck, and fly off in a
//    flock when a shot or a blast is near (alarm), circling away and coming back to the wires after a while.
//  - A cat about the alleys: it walks between spots, sits and washes, and runs off when someone comes close or a
//    gun goes off.
//  - Box fans turning in a few open windows.
// calm (0..1) says how quiet it's been (birds back, the street's sounds back: main.js's ambience).
//   buildLife(scene, layout, town, { lite, wires, stalls, fronts }) -> { update(dt, camera, movers), alarm(at), reset(), calm }
import * as THREE from 'three';
import { Builder, seeded, canvas, canvasTex, place } from './build.js';
import { STREET } from './layout.js';
import { propsMaterial } from './props.js';
import { zoneAt } from './ground.js';

export const LIFE = {
  litter: { n: 70, near: 24, wind: [0.9, 0.35], speed: 1.1 },
  steam: { n: 90, life: 3.2, rise: 0.55 },
  birds: { n: 18, scare: 26, away: 18, back: [14, 24] },
  cat: { walk: 0.9, run: 4.2, wary: 3.5 },
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _v = new THREE.Vector3();

export function buildLife(scene, layout, town, { lite = false, wires = [], stalls = [], vents = [] } = {}) {
  const L = LIFE, rnd = seeded(503), group = new THREE.Group(); group.name = 'street_life';
  const mat = propsMaterial();
  // ---- litter and leaves ----
  const nL = lite ? 24 : L.litter.n;
  const litterGeo = new THREE.PlaneGeometry(0.14, 0.1);
  const litter = new THREE.InstancedMesh(litterGeo, new THREE.MeshToonMaterial({ color: 0xffffff, side: THREE.DoubleSide }), nL);
  litter.frustumCulled = false; litter.name = 'street_litter'; litter.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const LCOL = [0xf2efe6, 0xe8d8a0, 0xd0c6b0, 0x9a6a2a, 0xb88a3a, 0x7a8a3a, 0xc85a2a, 0xffffff];
  const bits = [];
  for (let i = 0; i < nL; i++) { bits.push({ p: new THREE.Vector3(1e4, 0, 0), v: new THREE.Vector3(), r: new THREE.Vector3(rnd() * 6, rnd() * 6, rnd() * 6), w: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(6), s: 0.6 + rnd() * 0.8, hop: 0 }); litter.setColorAt(i, new THREE.Color(LCOL[i % LCOL.length])); }
  group.add(litter);
  const place1 = (b, cam) => {
    for (let k = 0; k < 8; k++) {
      const a = Math.random() * 6.28, d = 4 + Math.random() * L.litter.near, x = cam.x + Math.cos(a) * d, z = cam.z + Math.sin(a) * d;
      if (!layout.free(x, z, 0.1)) continue;
      b.p.set(x, layout.groundY(x, z) + 0.01, z); b.v.set(0, 0, 0); return true;
    }
    b.p.set(1e4, 0, 0); return false;
  };
  // ---- steam ----
  const nS = lite ? 30 : L.steam.n;
  const sc = canvas(64, 64), sx = sc.getContext('2d'), sg = sx.createRadialGradient(32, 32, 0, 32, 32, 32);
  sg.addColorStop(0, 'rgba(255,255,255,0.55)'); sg.addColorStop(0.6, 'rgba(255,255,255,0.18)'); sg.addColorStop(1, 'rgba(255,255,255,0)'); sx.fillStyle = sg; sx.fillRect(0, 0, 64, 64);
  const steamGeo = new THREE.BufferGeometry(), sPos = new Float32Array(nS * 3), sSize = new Float32Array(nS), sA = new Float32Array(nS);
  steamGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3)); steamGeo.setAttribute('size', new THREE.BufferAttribute(sSize, 1)); steamGeo.setAttribute('alpha', new THREE.BufferAttribute(sA, 1));
  const steamMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: canvasTex(sc) }, scale: { value: 300 } }, transparent: true, depthWrite: false,
    vertexShader: 'attribute float size; attribute float alpha; varying float vA; uniform float scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform sampler2D map; varying float vA; void main(){ vec4 c = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vec3(0.96, 0.96, 0.95), c.a * vA); }',
  });
  const steam = new THREE.Points(steamGeo, steamMat); steam.frustumCulled = false; steam.name = 'street_steam'; group.add(steam);
  const puffs = Array.from({ length: nS }, () => ({ age: 99, life: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), src: null }));
  const sources = [...stalls.map((s) => ({ p: s.clone().add(new THREE.Vector3(0, 0.1, 0)), rate: 6, up: 0.6 })), ...vents.map((v) => ({ p: v.p, out: v.out, rate: 4, up: 0.35 }))];
  // vents low on the alley walls: a grille, steam out of it (made here when none are given)
  if (!vents.length) {
    const B = new Builder();
    for (let k = 0, n = 0; k < 200 && n < 4; k++) {
      const run = layout.runs[Math.floor(rnd() * layout.runs.length)]; if (!run) continue;
      const len = Math.hypot(run.bx - run.ax, run.bz - run.az), t = 1 + rnd() * Math.max(0, len - 2), ux = (run.bx - run.ax) / len, uz = (run.bz - run.az) / len;
      const wx = run.ax + ux * t - run.nx * run.P, wz = run.az + uz * t - run.nz * run.P;
      if (zoneAt(layout, town, wx + run.nx * 1.2, wz + run.nz * 1.2) !== 'alley') continue;
      const y = (run.top ?? 0.1) + 0.5, m = place(wx, y, wz, Math.atan2(run.nx, run.nz));
      B.at(m).colour(0.5, 0.5, 0.5).box(-0.25, 0, 0, 0.25, 0.3, 0.05); for (let i = 0; i < 5; i++) B.colour(0.2, 0.2, 0.2).box(-0.22, 0.03 + i * 0.055, 0.05, 0.22, 0.05 + i * 0.055, 0.06);
      sources.push({ p: new THREE.Vector3(wx + run.nx * 0.08, y + 0.15, wz + run.nz * 0.08), out: new THREE.Vector3(run.nx, 0, run.nz), rate: 4, up: 0.3 });
      n++;
    }
    if (B.count) { const m = new THREE.Mesh(B.geometry(), mat); m.name = 'street_vents'; group.add(m); }
  }
  // ---- birds on the wires ----
  const nB = lite ? 8 : L.birds.n, perches = [];
  for (const pts of wires) for (let i = 1; i < pts.length - 1; i += 2) perches.push(pts[i].clone().add(new THREE.Vector3(0, 0.02, 0)));
  const bodyB = new Builder(), wingB = new Builder();
  bodyB.colour(0.32, 0.3, 0.28).box(-0.04, 0, -0.08, 0.04, 0.07, 0.07).colour(0.25, 0.23, 0.22).box(-0.03, 0.04, 0.06, 0.03, 0.1, 0.11).colour(0.2, 0.2, 0.2).box(-0.02, 0.02, -0.14, 0.02, 0.05, -0.07).colour(0.8, 0.6, 0.2).box(-0.008, 0.06, 0.11, 0.008, 0.075, 0.135);
  wingB.colour(0.28, 0.26, 0.25).quad(new THREE.Vector3(0, 0, -0.05), new THREE.Vector3(0.18, 0.012, -0.04), new THREE.Vector3(0.16, 0.012, 0.04), new THREE.Vector3(0, 0, 0.05)).quad(new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(-0.16, 0.012, 0.04), new THREE.Vector3(-0.18, 0.012, -0.04), new THREE.Vector3(0, 0, -0.05)); // (the wing tips' height scaled up and down: a flap)
  const bodies = new THREE.InstancedMesh(bodyB.geometry(), mat, nB), wings = new THREE.InstancedMesh(wingB.geometry(), new THREE.MeshToonMaterial({ vertexColors: true, side: THREE.DoubleSide }), nB);
  for (const m of [bodies, wings]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(m); }
  bodies.name = 'street_birds'; wings.name = 'street_bird_wings';
  const birds = [];
  for (let i = 0; i < nB && perches.length; i++) { const p = perches[Math.floor(rnd() * perches.length)]; birds.push({ home: p, p: p.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4)), yaw: rnd() * 6.28, state: 'perch', t: rnd() * 5, v: new THREE.Vector3(), flap: rnd() * 6 }); }
  if (!birds.length) bodies.count = wings.count = 0;
  // ---- the cat ----
  const catB = new Builder();
  const fur = [0.85, 0.55, 0.25];
  catB.colour(...fur).box(-0.09, 0.18, -0.25, 0.09, 0.34, 0.2).box(-0.08, 0.26, 0.18, 0.08, 0.42, 0.34).colour(fur[0] * 0.8, fur[1] * 0.8, fur[2] * 0.8);
  for (const sx of [-1, 1]) catB.box(sx * 0.07 - 0.025, 0.4, 0.22, sx * 0.07 + 0.025, 0.47, 0.27);
  catB.colour(0.95, 0.92, 0.85).box(-0.05, 0.27, 0.33, 0.05, 0.33, 0.35).colour(0.1, 0.1, 0.1).box(-0.06, 0.36, 0.34, -0.03, 0.38, 0.345).box(0.03, 0.36, 0.34, 0.06, 0.38, 0.345);
  const legs = [], catG = new THREE.Group(); catG.name = 'street_cat';
  const catBody = new THREE.Mesh(catB.geometry(), mat); catBody.castShadow = true; catG.add(catBody);
  for (const [lx, lz] of [[-0.06, 0.13], [0.06, 0.13], [-0.06, -0.18], [0.06, -0.18]]) { const lb = new Builder(); lb.colour(...fur).box(-0.025, -0.2, -0.025, 0.025, 0, 0.025); const leg = new THREE.Mesh(lb.geometry(), mat); leg.position.set(lx, 0.22, lz); catG.add(leg); legs.push(leg); }
  const tb = new Builder(); tb.colour(...fur).tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.12, -0.12), new THREE.Vector3(0, 0.3, -0.16)], 0.02, 4);
  const tail = new THREE.Mesh(tb.geometry(), mat); tail.position.set(0, 0.3, -0.24); catG.add(tail);
  const catSpots = [];
  for (let k = 0; k < 300 && catSpots.length < 8; k++) { const x = -32 + rnd() * 76, z = -26 + rnd() * 53; if (layout.free(x, z, 0.5) && zoneAt(layout, town, x, z) === 'alley') catSpots.push(new THREE.Vector3(x, layout.groundY(x, z), z)); }
  const cat = { p: catSpots[0]?.clone() ?? new THREE.Vector3(1e4, 0, 0), to: 0, state: 'sit', t: 3, yaw: 0, gait: 0 };
  if (catSpots.length > 1 && !lite) { group.add(catG); catG.position.copy(cat.p); } else cat.off = true;
  // ---- box fans in a few open windows ----
  const fans = [];
  {
    const ops = (town.openings ?? []).filter((o) => o.y0 > 0.3 && o.y1 - o.y0 > 0.9);
    for (let i = 0, n = 0; i < ops.length && n < (lite ? 0 : 3); i++) {
      const o = ops[Math.floor(rnd() * ops.length)], along = o.face === 'n' || o.face === 's';
      const wx = along ? o.x + (o.u0 + o.u1) / 2 : o.x + o.out, wz = along ? o.z + o.out : o.z + (o.u0 + o.u1) / 2, yaw = o.face === 's' ? 0 : o.face === 'n' ? Math.PI : o.face === 'e' ? Math.PI / 2 : -Math.PI / 2;
      const nx = Math.sin(yaw), nz = Math.cos(yaw);
      if (layout.inBuilding(wx + nx * 0.8, wz + nz * 0.8, 0)) continue;
      const y = o.y0 + 0.06 + 0.32, fb = new Builder();
      fb.colour(0.92, 0.92, 0.9).box(-0.32, -0.32, -0.08, 0.32, 0.32, -0.04).box(-0.32, -0.32, 0.04, 0.32, 0.32, 0.08); for (const s of [-1, 1]) fb.box(s * 0.3 - 0.02, -0.32, -0.08, s * 0.3 + 0.02, 0.32, 0.08); fb.box(-0.32, 0.3, -0.08, 0.32, 0.34, 0.08).box(-0.32, -0.34, -0.08, 0.32, -0.3, 0.08);
      const frame = new THREE.Mesh(fb.geometry(), mat); frame.position.set(wx - nx * 0.05, y, wz - nz * 0.05); frame.rotation.y = yaw; group.add(frame);
      const bb = new Builder(); bb.colour(0.6, 0.75, 0.85); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; bb.at(new THREE.Matrix4().makeRotationZ(a)).box(0.03, -0.05, -0.005, 0.27, 0.05, 0.005); } bb.at(new THREE.Matrix4()).colour(0.3, 0.3, 0.3).cyl(0, 0, 0.05, -0.01, 0.01, 8);
      const blades = new THREE.Mesh(bb.geometry(), mat); blades.position.set(0, 0, 0); frame.add(blades);
      fans.push({ blades, speed: 10 + rnd() * 6 });
      n++;
    }
  }
  group.traverse((o) => { o.userData.ghost = true; o.userData.kit = true; });
  scene.add(group);

  let quiet = 99, time = 0;
  const api = {
    get calm() { return Math.min(1, quiet / 25); },
    alarm(at) {
      quiet = 0;
      for (const b of birds) if (b.state !== 'fly' && b.p.distanceTo(at) < L.birds.scare) { b.state = 'fly'; b.t = 0; const away = b.p.clone().sub(at).setY(0).normalize(); b.v.copy(away.multiplyScalar(5 + Math.random() * 3)).setY(3 + Math.random() * 2); b.back = L.birds.back[0] + Math.random() * (L.birds.back[1] - L.birds.back[0]); }
      if (!cat.off && cat.p.distanceTo(at) < 30) { cat.state = 'flee'; cat.t = 0; cat.from = at.clone(); }
    },
    update(dt, camera, movers = []) {
      dt = Math.min(dt, 1 / 20); time += dt; quiet += dt;
      const cam = camera.position, gust = 0.6 + 0.4 * Math.sin(time * 0.37) * Math.sin(time * 0.11 + 1.3);
      // litter
      const [wx, wz] = L.litter.wind;
      bits.forEach((b, i) => {
        if (b.p.x > 1e3 || b.p.distanceTo(cam) > L.litter.near + 6) place1(b, cam);
        const g = layout.groundY(b.p.x, b.p.z) + 0.01, air = b.p.y - g;
        b.v.x += (wx * gust * b.s * L.litter.speed - b.v.x) * dt * 1.5; b.v.z += (wz * gust * b.s * L.litter.speed - b.v.z) * dt * 1.5;
        if (air < 0.02 && Math.random() < dt * gust * 0.6) b.v.y = 0.8 + Math.random() * 1.2;
        b.v.y -= 9.8 * dt * 0.35; b.p.addScaledVector(b.v, dt);
        if (b.p.y < g) { b.p.y = g; b.v.y = 0; }
        if (!layout.free(b.p.x, b.p.z, 0.02) && b.p.y < g + 0.5) { b.v.x *= -0.3; b.v.z *= -0.3; b.p.addScaledVector(b.v, dt * 2); }
        const spin = air > 0.03 ? 1 : 0.15 * Math.hypot(b.v.x, b.v.z);
        b.r.addScaledVector(b.w, dt * spin);
        _e.set(air > 0.03 ? b.r.x : -Math.PI / 2, b.r.y, air > 0.03 ? b.r.z : 0); _q.setFromEuler(_e); _s.setScalar(b.s);
        _m.compose(b.p, _q, _s); litter.setMatrixAt(i, _m);
      });
      litter.instanceMatrix.needsUpdate = true;
      // steam
      for (const src of sources) {
        if (src.p.distanceTo(cam) > 45) continue;
        src.acc = (src.acc ?? 0) + dt * src.rate;
        while (src.acc > 1) { src.acc -= 1; const p = puffs.find((q) => q.age >= q.life); if (!p) break; p.age = 0; p.life = L.steam.life * (0.7 + Math.random() * 0.6); p.p.copy(src.p).add(_v.set((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3)); p.v.set((Math.random() - 0.5) * 0.1, src.up, (Math.random() - 0.5) * 0.1); if (src.out) p.v.addScaledVector(src.out, 0.4); }
      }
      puffs.forEach((p, i) => {
        if (p.age < p.life) { p.age += dt; p.v.x += L.litter.wind[0] * 0.12 * dt; p.v.z += L.litter.wind[1] * 0.12 * dt; p.v.multiplyScalar(1 - 0.4 * dt); p.v.y += 0.05 * dt; p.p.addScaledVector(p.v, dt); }
        const k = Math.min(1, p.age / p.life);
        sPos.set(p.age < p.life ? [p.p.x, p.p.y, p.p.z] : [1e4, -1e4, 0], i * 3); sSize[i] = 0.25 + k * 0.9; sA[i] = p.age < p.life ? Math.sin(Math.PI * k) * 0.5 : 0;
      });
      steamGeo.attributes.position.needsUpdate = steamGeo.attributes.size.needsUpdate = steamGeo.attributes.alpha.needsUpdate = true;
      steamMat.uniforms.scale.value = (window.innerHeight || 800) * 0.5;
      // birds
      birds.forEach((b, i) => {
        b.t += dt;
        if (b.state === 'perch') {
          if (Math.random() < dt * 0.3) b.yaw += (Math.random() - 0.5) * 1.5; // (a shuffle, a turn)
          _q.setFromEuler(_e.set(Math.sin(b.t * 3) > 0.97 ? 0.5 : 0, b.yaw, 0)); _s.setScalar(1);
          _m.compose(b.p, _q, _s); bodies.setMatrixAt(i, _m); _s.set(0.5, 1, 0.9); _m.compose(_v.copy(b.p).setY(b.p.y + 0.055), _q, _s); wings.setMatrixAt(i, _m);
        } else if (b.state === 'fly' || b.state === 'return') {
          b.flap += dt * 22;
          if (b.state === 'fly') { b.v.y = Math.max(b.v.y - dt * 1.2, 0.6); b.v.applyAxisAngle(_v.set(0, 1, 0), dt * 0.4); if (b.t > b.back) { b.state = 'return'; b.t = 0; } }
          else { const to = b.home.clone().sub(b.p), d = to.length(); b.v.lerp(to.normalize().multiplyScalar(Math.min(7, d * 1.5 + 1)), dt * 2); if (d < 0.15) { b.state = 'perch'; b.p.copy(b.home); b.v.set(0, 0, 0); } }
          b.p.addScaledVector(b.v, dt);
          b.yaw = Math.atan2(b.v.x, b.v.z);
          _q.setFromEuler(_e.set(-0.2, b.yaw, 0)); _s.setScalar(1); _m.compose(b.p, _q, _s); bodies.setMatrixAt(i, _m);
          _s.set(1, Math.sin(b.flap) * 14, 1); _m.compose(_v.copy(b.p).setY(b.p.y + 0.055), _q, _s); wings.setMatrixAt(i, _m);
        }
      });
      if (birds.length) { bodies.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true; }
      // the cat
      if (!cat.off) {
        cat.t += dt;
        const near = movers.find((m) => Math.hypot(m.x - cat.p.x, m.z - cat.p.z) < L.cat.wary);
        if (near && cat.state !== 'flee') { cat.state = 'flee'; cat.t = 0; cat.from = new THREE.Vector3(near.x, 0, near.z); }
        let speed = 0;
        if (cat.state === 'sit' && cat.t > 4 + Math.random() * 6) { cat.state = 'walk'; cat.to = Math.floor(Math.random() * catSpots.length); cat.t = 0; }
        if (cat.state === 'walk' || cat.state === 'flee') {
          let dir;
          if (cat.state === 'flee') { dir = cat.p.clone().sub(cat.from).setY(0).normalize(); speed = L.cat.run; if (cat.t > 2.5) { cat.state = 'walk'; cat.to = catSpots.reduce((bi, s, j) => (s.distanceTo(cat.from) > catSpots[bi].distanceTo(cat.from) ? j : bi), 0); } }
          else { const to = catSpots[cat.to].clone().sub(cat.p).setY(0), d = to.length(); dir = to.normalize(); speed = L.cat.walk; if (d < 0.3) { cat.state = 'sit'; cat.t = 0; } }
          const nx = cat.p.x + dir.x * speed * dt, nz = cat.p.z + dir.z * speed * dt;
          if (layout.free(nx, nz, 0.2)) { cat.p.x = nx; cat.p.z = nz; } else if (cat.state === 'flee') { cat.state = 'walk'; cat.to = Math.floor(Math.random() * catSpots.length); }
          cat.p.y = layout.groundY(cat.p.x, cat.p.z);
          const want = Math.atan2(dir.x, dir.z); let dy = want - cat.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); cat.yaw += dy * Math.min(1, dt * 8);
        }
        cat.gait += dt * speed * 9;
        catG.position.copy(cat.p); catG.rotation.y = cat.yaw;
        legs.forEach((l, j) => { l.rotation.x = speed ? Math.sin(cat.gait + (j % 2 ? Math.PI : 0) + (j > 1 ? Math.PI / 2 : 0)) * 0.6 : 0; });
        catBody.position.y = speed ? Math.abs(Math.sin(cat.gait)) * 0.02 : (cat.state === 'sit' ? -0.08 : 0);
        catBody.rotation.x = cat.state === 'sit' ? -0.35 : 0;
        tail.rotation.z = Math.sin(time * 2.2) * 0.4; tail.rotation.x = speed > 2 ? 0.8 : 0;
      }
      for (const f of fans) f.blades.rotation.z += f.speed * dt;
    },
    reset() {
      quiet = 99;
      for (const b of birds) { b.state = 'perch'; b.p.copy(b.home); b.v.set(0, 0, 0); }
      if (!cat.off) { cat.p.copy(catSpots[0]); cat.state = 'sit'; cat.t = 0; }
    },
  };
  return api;
}
