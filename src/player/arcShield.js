// The Arc Shield: Crimson Cruzeiro's energy shield from the loot boxes (world/lootbox.js, gearDrops.js SUPPLY.shield).
// A curved wall of hex tiles projected from a gauntlet on the left forearm, in front of the body from the floor
// to above the head: a dark glass layer inside, a grid of outlined tiles (dim and see-through in the middle,
// solid and bright towards the ragged edge, loose tiles drifting off it) and a deeper layer of smaller ones.
// Idle, a bright band climbs it every couple of seconds. A bullet from the front stops on it: the tiles where it
// lands are knocked out (a hole, shards flying off), a ripple of bright tiles runs out across it and the hole
// fills back in, with a flash and sparks.
//
// It's built once (the body's height), in the body's own frame (+z ahead), and turned with the body each frame;
// everything that moves is in its shader (uniforms), so a frame costs nothing but the draw.
//
//   createArcShield(THREE, scene) -> { build(hero), set(on), get on, update(dt, hero), blocks(from), hit(from) }
//   blocks(from): would a shot from `from` (world) land on it; hit(from): it did (the effect), returns the point.
//   covers(at): is a blast at `at` in front of it; heavy(at): one went off there (a shockwave over it all, knocked back).
//   weak(w): 0 strong .. 1 nearly gone (tiles go missing, the rest flicker); shatter(): broken, every tile flies off.
// Turned on, the tiles fly out of the gauntlet and click into place (nearest first); turned off, they fold back in.
export const ARC_SHIELD = { seconds: 8, rise: 0.22, hp: 150, weak: 0.35 }; // s it can be up in all (one pick-up); s the arm takes to come up / go down;
// its health (a bullet takes 9-13, a grenade or rocket going off in front 60); weak below this share of its time or health

const COL = { fill: [0.12, 0.45, 1.0], hot: [0.75, 0.92, 1.0], rim: [0.35, 0.7, 1.0], deep: [0.05, 0.25, 0.85], dark: [0.02, 0.07, 0.2], glass: [0.15, 0.4, 0.9] };
const GEO = { r: 0.62, az: 0.95, el: 1.12, cy: 0.55, back: 0.05, tile: 0.042 }; // × the body's height; rad
const SCAN = 2.4; // s between bands climbing it (idle)

export function createArcShield(THREE, scene) {
  let built = null, on = false, k = 0, t = 0, hitT = 99, sparkT = 99;
  let swT = 99, brkT = -1, shockT = 99, weakW = 0, flickT = 0, flickV = 1, bigFlash = 1;
  const SW = { on: 0.52, off: 0.43 }; // s the tiles take to fly out into place / fold back in, all told
  const BREAK = 1.25; // s the pieces fly
  const U = {
    uTime: { value: 0 }, uScan: { value: -1 }, uOn: { value: 0 }, uH: { value: 1 },
    uHitDir: { value: new THREE.Vector3(0, 0, 1) }, uHitT: { value: 99 },
    uSw: { value: 0 }, uSwT: { value: 99 }, uEm: { value: new THREE.Vector3() }, uBreakT: { value: -1 }, uWeak: { value: 0 }, uFlick: { value: 1 },
    uShockDir: { value: new THREE.Vector3(0, 0, 1) }, uShockT: { value: 99 }, uCapA: { value: 0 },
    uFill: { value: new THREE.Vector3(...COL.fill) }, uHot: { value: new THREE.Vector3(...COL.hot) }, uRim: { value: new THREE.Vector3(...COL.rim) }, uDeep: { value: new THREE.Vector3(...COL.deep) },
    uDark: { value: new THREE.Vector3(...COL.dark) }, uGlass: { value: new THREE.Vector3(...COL.glass) },
  };
  const root = new THREE.Group(); root.name = 'arcShield'; root.visible = false;
  const fx = new THREE.Group(); fx.name = 'arcShieldFx'; fx.visible = false; // (the gauntlet, its arcs, the hit's flash and sparks: in the world)
  scene.add(root, fx);
  const v = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0);

  const glowTex = (rgb) => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, `rgba(${rgb},0.9)`); gr.addColorStop(0.55, `rgba(${rgb},0.25)`); gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(cv);
  };

  // ---- built once, for a body H m tall
  function build(H) {
    let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const Rs = GEO.r * H, C0 = new THREE.Vector3(0, GEO.cy * H, -GEO.back * H), s = GEO.tile * H;
    const dirAt = (az, el) => new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), -el).applyAxisAngle(UP, az).normalize();
    const cells = [];
    for (let qq = -40; qq <= 40; qq++) for (let rr = -60; rr <= 60; rr++) {
      const az = (s * 1.5 * qq) / Rs, el = (s * Math.sqrt(3) * (rr + qq / 2)) / Rs, e = Math.hypot(az / GEO.az, el / GEO.el);
      if (e > 1.12) continue;
      const rag = 0.86 + 0.16 * Math.sin(az * 13 + el * 7) * Math.cos(el * 11 - az * 5) + rnd() * 0.08;
      if (e > rag + 0.1) continue;
      cells.push({ az, el, e, edge: e > rag - 0.08, loose: e > rag, r: [rnd(), rnd(), rnd(), rnd()] });
    }
    const hex = new THREE.CircleGeometry(1, 6).toNonIndexed().attributes.position, ring = new THREE.RingGeometry(0.86, 1, 6, 1).toNonIndexed().attributes.position;
    const A = { pos: [], ctr: [], nrm: [], info: [], kind: [] };
    const m = new THREE.Matrix4(), o = new THREE.Object3D();
    const put = (base, kind, ctr, n, sc, spin, I, cl) => {
      o.position.copy(ctr); o.lookAt(ctr.clone().add(n)); o.rotateZ(spin); o.scale.setScalar(sc); o.updateMatrix(); m.copy(o.matrix);
      for (let i = 0; i < base.count; i++) {
        v.fromBufferAttribute(base, i).applyMatrix4(m);
        A.pos.push(v.x, v.y, v.z); A.ctr.push(ctr.x, ctr.y, ctr.z); A.nrm.push(n.x, n.y, n.z);
        A.info.push(I, cl.loose ? 1 : 0, cl.r[0], cl.r[1]); A.kind.push(kind);
      }
    };
    for (const cl of cells) {
      const n = dirAt(cl.az, cl.el);
      const ctr = C0.clone().addScaledVector(n, Rs);
      if (ctr.y < s * 0.3) continue;
      const tt = Math.min(1, Math.max(0, (cl.e - 0.55) / 0.45));
      let fI = 0.01 + 0.99 * tt * tt * tt, rI = 0.28 + 0.6 * tt * tt, off = 0, spin = 0, sc = s * 0.93;
      if (cl.loose) { off = (0.02 + cl.r[0] * 0.09) * H; spin = (cl.r[1] - 0.5) * 0.8; sc *= 0.5 + cl.r[2] * 0.4; fI = 0.25 + cl.r[3] * 0.45; rI = 0.5; }
      else if (cl.edge && cl.r[0] < 0.35) { off = cl.r[1] * 0.03 * H; fI = 0.85; }
      else if (cl.r[2] < 0.05) fI += 0.18;
      ctr.addScaledVector(n, off);
      put(hex, 0, ctr, n, sc, spin, fI, cl);
      put(ring, 1, ctr.clone().addScaledVector(n, 0.001 * H), n, sc, spin, rI, cl);
      if (!cl.loose && cl.r[3] < 0.55) {
        const n2 = dirAt(cl.az + 0.012, cl.el + 0.018), c2 = C0.clone().addScaledVector(n2, Rs * 0.93);
        if (c2.y > s * 0.3) put(hex, 2, c2, n2, s * (0.45 + cl.r[0] * 0.35), cl.r[1] * 0.3, 0.015 + 0.2 * Math.pow(cl.e, 3) * cl.r[2], cl);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(A.pos, 3));
    g.setAttribute('aCtr', new THREE.Float32BufferAttribute(A.ctr, 3));
    g.setAttribute('aN', new THREE.Float32BufferAttribute(A.nrm, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(A.info, 4));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(A.kind, 1));
    g.computeBoundingSphere();
    const tiles = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: `
        attribute vec3 aCtr; attribute vec3 aN; attribute vec4 aInfo; attribute float aKind;
        uniform float uTime, uScan, uH, uHitT, uSw, uSwT, uBreakT, uWeak, uFlick, uShockT; uniform vec3 uHitDir, uFill, uHot, uRim, uDeep, uEm, uShockDir;
        varying vec3 vCol;
        void main() {
          float I = aInfo.x, loose = aInfo.y, r0 = aInfo.z, r1 = aInfo.w;
          float sc = 1.0, off = 0.0;
          // loose tiles drift; idle: the band climbing, a few flickering
          off += loose * sin(uTime * 1.3 + r0 * 6.28) * 0.012 * uH;
          if (uScan >= 0.0) { float d = aCtr.y / (1.15 * uH) - uScan; float band = exp(-d * d / 0.0025); I += (aKind == 1.0 ? 0.9 : 0.55) * band; if (r1 > 0.93) I += 0.25 * abs(sin(uTime * 9.0 + r0 * 6.0)); }
          // a hit: a hole (filling back in), shards flying off, a ripple running out
          if (uHitT < 1.0 && aKind < 2.0) {
            float a = acos(clamp(dot(aN, uHitDir), -1.0, 1.0)), ht = uHitT;
            if (a < 0.06) { float refill = clamp((ht - 0.25) / 0.3, 0.0, 1.0); sc *= refill; I = 1.4 * refill; }
            else if (a < 0.11) { float fly = 1.0 + ht * 10.0; off += (0.03 + r0 * 0.1) * uH * fly; sc *= (0.35 + r1 * 0.45) * max(0.0, 1.0 - ht * 1.8); I = 1.6 * max(0.3, 1.0 - ht * 2.0); }
            else {
              float near = exp(-(a - 0.06) * 14.0) * max(0.0, 1.0 - ht * 2.5);
              float ringA = 0.05 + ht * 1.6, ring = exp(-pow((a - ringA) * 18.0, 2.0)) * max(0.0, 1.0 - ht / 0.55);
              I += (aKind == 1.0 ? 1.6 : 1.6) * near + (aKind == 1.0 ? 1.0 : 1.3) * ring; off += ring * 0.025 * uH;
            }
          }
          // a heavy hit (a grenade or rocket in front): a big ring of light runs right across it, pushing the tiles
          // out as it goes, from a bright core where it hit, and the whole wall shudders
          if (uShockT < 1.2) {
            float a = acos(clamp(dot(aN, uShockDir), -1.0, 1.0)), st = uShockT;
            float w = exp(-pow((a - st * 2.8) * 5.0, 2.0)) * max(0.0, 1.0 - st / 0.95);
            float core = exp(-a * 4.0) * max(0.0, 1.0 - st * 2.5);
            I += 2.4 * w + 2.6 * core; off += (0.08 * w - 0.04 * core) * uH;
            off += sin(uTime * 70.0 + r0 * 40.0) * 0.012 * uH * max(0.0, 1.0 - st * 1.6);
          }
          // weak: tiles going missing (more the weaker it is), others blinking in and out, the whole wall flickering
          if (uWeak > 0.0) {
            if (r1 < uWeak * 0.8) sc = 0.0;
            else if (r1 < uWeak * 1.1) sc *= step(0.45, fract(sin(floor(uTime * 15.0 + r0 * 7.0) * 12.9898 + r0 * 78.233) * 43758.5453));
            I *= uFlick;
          }
          // turning on: each tile flies out of the gauntlet (nearest first) and clicks into place with a flash;
          // turning off: they fold back in (the far ones first)
          float ord = clamp(length(aCtr - uEm) / (1.3 * uH), 0.0, 1.0) * 0.72 + r0 * 0.28, pr;
          if (uSw > 0.5) {
            float t0 = ord * ${(SW.on - 0.2).toFixed(2)}; pr = clamp((uSwT - t0) / 0.2, 0.0, 1.0);
            float since = uSwT - t0 - 0.2; if (since >= 0.0) I += 0.7 * exp(-since * 18.0);
          } else { float t0 = (1.0 - ord) * ${(SW.off - 0.28).toFixed(2)}; pr = 1.0 - clamp((uSwT - t0) / 0.2, 0.0, 1.0); }
          float pe = uSw > 0.5 ? 1.0 - pow(1.0 - pr, 3.0) : pr * pr; // (out: shooting into place; in: sucked back faster and faster)
          vec3 rel = (position - aCtr) * sc * (pe + 0.35 * sin(pr * 3.14159)); // (a little bigger as it lands)
          vec3 c = aCtr + aN * off;
          // broken: every tile flies off outward, spinning, falling and fading
          if (uBreakT >= 0.0) {
            float bt = uBreakT;
            vec3 dir = normalize(aN + vec3(r0 - 0.5, r1 - 0.35, fract(r0 * 7.3) - 0.5) * 1.1);
            c += dir * (0.9 + r0 * 2.2) * uH * bt * (1.0 - bt * 0.3); c.y -= 0.9 * uH * bt * bt;
            float ang = bt * (r1 - 0.5) * 16.0, ca = cos(ang), sa = sin(ang);
            rel = rel * ca + cross(aN, rel) * sa + aN * dot(aN, rel) * (1.0 - ca);
            rel *= max(0.0, 1.0 - bt * 0.6);
            I = (I * 0.8 + 1.3 * exp(-bt * 7.0)) * max(0.0, 1.0 - bt / ${BREAK.toFixed(2)});
          }
          vec3 p = mix(uEm, c, pe) + rel;
          if (aKind == 0.0) vCol = mix(uFill, uHot, min(1.0, I * 0.6)) * min(1.6, I) * 0.75;
          else if (aKind == 1.0) vCol = uRim * I;
          else vCol = uDeep * I;
          vCol *= min(1.0, pe * 1.5);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying vec3 vCol; void main() { gl_FragColor = vec4(vCol * (gl_FrontFacing ? 1.0 : 0.42), 1.0); }', // (seen from behind, as the player does: fainter, to see through)
    }));
    tiles.renderOrder = 3; tiles.frustumCulled = false;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(Rs * 0.985, 72, 48), new THREE.ShaderMaterial({
      uniforms: { ...U, uC0: { value: C0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: 'varying vec3 vL; void main(){ vL = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform vec3 uDark, uGlass, uC0; uniform float uScan, uCapA, uH; varying vec3 vL;
        void main(){ vec3 d = normalize(vL);
          float az = atan(d.x, d.z), el = asin(clamp(d.y, -1.0, 1.0));
          float e = length(vec2(az / ${GEO.az.toFixed(2)}, el / ${GEO.el.toFixed(2)})); float y = vL.y + uC0.y;
          if (e > 0.9 || d.z < 0.0 || y < 0.0) discard;
          float a = 0.16 + 0.3 * smoothstep(0.45, 0.9, e);
          vec3 c = mix(uDark, uGlass, smoothstep(0.5, 0.92, e));
          if (uScan >= 0.0) { float band = exp(-pow(y / (1.15 * uH) - uScan, 2.0) / 0.003); c += uGlass * band * 0.8; a += band * 0.2; }
          gl_FragColor = vec4(c, a * smoothstep(0.9, 0.82, e) * uCapA * (gl_FrontFacing ? 1.0 : 0.35)); }`,
    }));
    cap.position.copy(C0); cap.renderOrder = 1;
    root.add(cap, tiles);

    // the gauntlet on the left forearm, its lens and glow, the arcs out to the shield and a cone of soft light
    const gaunt = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * H, 0.034 * H, 0.1 * H, 10), new THREE.MeshStandardMaterial({ color: 0x15181e, metalness: 0.8, roughness: 0.35 }));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * H, 0.016 * H, 0.012 * H, 16), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, toneMapped: false }));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('80,170,255'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.setScalar(0.12 * H);
    const ARCS = 6, SEG = 12;
    const arcGeo = new THREE.BufferGeometry(); arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(ARCS * SEG * 6), 3));
    const arcs = new THREE.LineSegments(arcGeo, new THREE.LineBasicMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    arcs.frustumCulled = false;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.16 * H, 1, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0x1f73ff, transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    // a hit's flash and sparks
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex('140,200,255'), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, toneMapped: false, transparent: true }));
    const SPARKS = 30, sparkGeo = new THREE.BufferGeometry(); sparkGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(SPARKS * 6), 3));
    const sparks = new THREE.LineSegments(sparkGeo, new THREE.LineBasicMaterial({ color: 0xcfeaff, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, toneMapped: false }));
    sparks.frustumCulled = false;
    const sparkDirs = Array.from({ length: SPARKS }, () => [Math.random(), Math.random(), Math.random(), Math.random()]);
    fx.add(gaunt, lens, glow, arcs, cone, flash, sparks);
    built = { H, Rs, C0, gaunt, lens, glow, arcs, ARCS, SEG, cone, flash, sparks, sparkDirs, hitAt: new THREE.Vector3(), hitN: new THREE.Vector3() };
  }

  // The left forearm raised out in front of the chest (where the shield comes from), after the body's own pose.
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3(), _f = new THREE.Vector3(), _l = new THREE.Vector3();
  function armUp(hero, w) {
    const B = hero.bones;
    if (!B.LeftArm || !B.LeftForeArm || !B.LeftHand || !hero._armIK) return;
    const ry = hero.root.rotation.y, H = built.H;
    _f.set(Math.sin(ry), 0, Math.cos(ry));
    B.LeftArm.getWorldPosition(_a); B.RightArm?.getWorldPosition(_b);
    _l.subVectors(_a, _b).setY(0).normalize(); // the body's left
    const target = _c.copy(_a).addScaledVector(_f, 0.26 * H).addScaledVector(_l, -0.06 * H).addScaledVector(UP, -0.08 * H);
    const pole = _d.copy(UP).multiplyScalar(-1).addScaledVector(_l, 0.6).normalize();
    hero._armIK(B.LeftArm, B.LeftForeArm, B.LeftHand, target, pole, w);
    hero.model.updateMatrixWorld(true);
  }

  let arcT = 0;
  const _m = new THREE.Matrix4();
  return {
    get on() { return on; },
    get level() { return k; },
    get breaking() { return brkT >= 0; },
    set(v2) {
      v2 = !!v2;
      if (v2 === on) return;
      on = v2; swT = 0; U.uSw.value = on ? 1 : 0;
      if (on) brkT = -1;
    },
    weak(w) { weakW = THREE.MathUtils.clamp(w, 0, 1); },
    // Broken: down at once, every tile scattering outward (from where it stood).
    shatter() {
      if (!built || (!on && k <= 0)) { on = false; return; }
      on = false; brkT = 0; swT = 99; U.uSw.value = 1; // (the tiles stay "in place" while they fly off)
      bigFlash = 2.6; sparkT = 0; hitT = 99;
      built.hitAt.set(0, built.H * 0.6, built.Rs).add(built.C0).applyMatrix4(root.matrixWorld);
      built.hitN.set(0, 0, 1).transformDirection(root.matrixWorld);
      built.flash.position.copy(built.hitAt);
    },
    // Each frame, after the body has moved (hero.update): follows it, animates, and raises the left arm.
    update(dt, hero) {
      if (!built && on) {
        hero.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(hero.model);
        build(Math.max(0.5, box.max.y - box.min.y));
      }
      if (!built) return;
      k = THREE.MathUtils.clamp(k + (on ? dt : -dt) / ARC_SHIELD.rise, 0, 1);
      t += dt; hitT += dt; sparkT += dt; swT += dt; shockT += dt;
      if (brkT >= 0 && (brkT += dt) > BREAK) { brkT = -1; U.uSw.value = 0; }
      const ease = k * k * (3 - 2 * k);
      const tilesOn = on || brkT >= 0 || swT < SW.off; // (still up, breaking, or folding back in)
      root.visible = tilesOn;
      fx.visible = ease > 0.001 || sparkT < 0.45;
      if (!root.visible && !fx.visible) return;
      if (ease > 0.001) armUp(hero, ease);
      const H = built.H;
      // (broken: the pieces fly from where it stood, so it stays put)
      if (brkT < 0) {
        root.position.copy(hero.root.position); root.rotation.set(0, hero.root.rotation.y, 0);
        // a heavy hit knocks it back and tips it a little, and it springs back
        const kb = shockT < 0.06 ? shockT / 0.06 : Math.exp(-(shockT - 0.06) * 6) * Math.cos((shockT - 0.06) * 11);
        if (shockT < 1.2) { root.translateZ(-0.12 * H * kb); root.rotateX(-0.13 * kb); }
      }
      root.updateMatrixWorld(true);
      // weak: the whole wall flickers (a new level every few hundredths of a second)
      if ((flickT -= dt) <= 0) { flickT = 0.025 + Math.random() * 0.07; flickV = weakW > 0 && Math.random() < 0.2 + weakW * 0.45 ? 0.15 + Math.random() * 0.55 : 1; }
      U.uTime.value = t; U.uH.value = H; U.uHitT.value = hitT; U.uSwT.value = brkT >= 0 ? 99 : swT; U.uBreakT.value = brkT;
      U.uWeak.value = on ? weakW : 0; U.uFlick.value = weakW > 0 ? flickV : 1; U.uShockT.value = shockT;
      const capIn = on ? Math.min(1, swT / SW.on) : brkT >= 0 ? Math.max(0, 1 - brkT * 5) : Math.max(0, 1 - swT / (SW.off * 0.7));
      U.uCapA.value = capIn * (weakW > 0 ? flickV : 1);
      const ph = (t % SCAN) / SCAN; U.uScan.value = on && ph < 0.6 ? ph / 0.6 * 1.1 - 0.05 : -1; // (the band climbs, then a pause)
      // the gauntlet on the forearm, the lens at the wrist facing the shield
      const B = hero.bones;
      B.LeftForeArm.getWorldPosition(_a); B.LeftHand.getWorldPosition(_b);
      built.gaunt.position.lerpVectors(_a, _b, 0.5); built.gaunt.quaternion.setFromUnitVectors(UP, _c.subVectors(_b, _a).normalize());
      built.gaunt.visible = built.lens.visible = ease > 0.001;
      const front = _f.set(0, 0, built.Rs).add(built.C0).applyMatrix4(root.matrixWorld);
      const em = _l.lerpVectors(_a, _b, 0.6);
      if (brkT < 0) U.uEm.value.copy(em).applyMatrix4(_m.copy(root.matrixWorld).invert()); // (where the tiles fly out from / back into)
      const to = v.subVectors(front, em).normalize();
      built.lens.position.copy(em).addScaledVector(to, 0.03 * H); built.lens.quaternion.setFromUnitVectors(UP, to);
      const live = on ? ease * (weakW > 0 ? flickV : 1) : 0; // (the arcs and the light: only while it's up)
      built.glow.position.copy(built.lens.position); built.glow.material.opacity = ease;
      const len = em.distanceTo(front);
      built.cone.visible = built.arcs.visible = live > 0.01;
      built.cone.scale.set(live, len, live); built.cone.position.copy(em).addScaledVector(to, len / 2); built.cone.quaternion.setFromUnitVectors(DOWN, to); // (its tip at the wrist)
      // the arcs: a new crackle every few frames
      if ((arcT -= dt) <= 0) {
        arcT = 0.05;
        const P = built.arcs.geometry.attributes.position, { ARCS, SEG, Rs, C0 } = built;
        let i = 0;
        for (let a = 0; a < ARCS; a++) {
          const tgt = _c.set((Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.6, 0);
          const dir = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(1, 0, 0), -tgt.y).applyAxisAngle(UP, tgt.x);
          const end = dir.multiplyScalar(Rs * 0.97).add(C0).applyMatrix4(root.matrixWorld);
          let px = em.x, py = em.y, pz = em.z;
          for (let sgm = 1; sgm <= SEG; sgm++) {
            const tt = sgm / SEG, j = Math.sin(tt * Math.PI) * 0.025 * H;
            const nx = em.x + (end.x - em.x) * tt + (sgm < SEG ? (Math.random() - 0.5) * j : 0);
            const ny = em.y + (end.y - em.y) * tt + Math.sin(tt * Math.PI) * 0.04 * H * (a % 2 ? 1 : -1) + (sgm < SEG ? (Math.random() - 0.5) * j : 0);
            const nz = em.z + (end.z - em.z) * tt + (sgm < SEG ? (Math.random() - 0.5) * j : 0);
            P.setXYZ(i++, px, py, pz); P.setXYZ(i++, nx, ny, nz);
            px = nx; py = ny; pz = nz;
          }
        }
        P.needsUpdate = true;
      }
      built.arcs.material.opacity = 0.9 * live;
      // a hit's flash and sparks (fading)
      const f = Math.max(0, 1 - sparkT * 3);
      built.flash.visible = f > 0; built.flash.material.opacity = f; built.flash.scale.setScalar((0.24 + sparkT * 0.3) * H * bigFlash);
      built.sparks.visible = sparkT < 0.45;
      if (built.sparks.visible) {
        const P = built.sparks.geometry.attributes.position, N = built.hitN, side = _a.crossVectors(N, UP).normalize(), up2 = _b.crossVectors(side, N).normalize();
        built.sparkDirs.forEach(([r0, r1, r2, r3], i) => {
          const d = _c.copy(N).multiplyScalar(0.5 + r0).addScaledVector(side, (r1 - 0.5) * 2.6).addScaledVector(up2, (r2 - 0.35) * 2.0).normalize();
          const tr = 1 + sparkT * 8, drop = sparkT * sparkT * 0.8 * H;
          const s0 = v.copy(built.hitAt).addScaledVector(d, (0.015 + r3 * 0.05) * H * tr); s0.y -= drop;
          P.setXYZ(i * 2, s0.x, s0.y, s0.z);
          s0.addScaledVector(d, (0.02 + r0 * 0.06) * H * Math.max(0.3, 1 - sparkT * 2));
          P.setXYZ(i * 2 + 1, s0.x, s0.y, s0.z);
        });
        P.needsUpdate = true;
        built.sparks.material.opacity = Math.max(0.2, 1 - sparkT * 2);
      }
    },
    // Would a shot from `from` stop on the shield (it's up, and the shot comes from in front, within its curve)?
    blocks(from) {
      if (!built || !on || k < 0.6) return false;
      v.copy(from); root.worldToLocal(v); v.sub(built.C0);
      if (v.lengthSq() < built.Rs * built.Rs) return false; // (inside it)
      v.normalize();
      const az = Math.atan2(v.x, v.z), el = Math.asin(THREE.MathUtils.clamp(v.y, -1, 1));
      return v.z > 0 && Math.hypot(az / GEO.az, el / GEO.el) < 0.86;
    },
    // A shot from `from` stopped on it: the effect; returns where (world).
    hit(from) {
      if (!built) return null;
      v.copy(from); root.worldToLocal(v); v.sub(built.C0).normalize();
      U.uHitDir.value.copy(v); hitT = 0; sparkT = 0; bigFlash = 1;
      built.hitAt.copy(v).multiplyScalar(built.Rs).add(built.C0).applyMatrix4(root.matrixWorld);
      built.hitN.copy(v).transformDirection(root.matrixWorld);
      built.flash.position.copy(built.hitAt).addScaledVector(built.hitN, 0.01 * built.H);
      return built.hitAt;
    },
    // A blast at `at` (world) in front of it, near or far (it takes the blast for the body behind it)?
    covers(at) {
      if (!built || !on || k < 0.6) return false;
      v.copy(at); root.worldToLocal(v); v.sub(built.C0);
      if (v.z < 0.25 * built.Rs) return false;
      v.normalize();
      return Math.abs(Math.atan2(v.x, v.z)) < GEO.az * 0.95;
    },
    // A grenade or rocket went off at `at` in front: a shockwave over the whole wall, knocked back; returns where it took it.
    heavy(at) {
      const p = this.hit(at);
      if (!p) return null;
      U.uShockDir.value.copy(U.uHitDir.value); shockT = 0; bigFlash = 2.2; hitT = 99;
      return p;
    },
    dispose() { scene.remove(root, fx); root.traverse((o) => o.geometry?.dispose?.()); fx.traverse((o) => o.geometry?.dispose?.()); },
    reset() { on = false; k = 0; hitT = sparkT = shockT = swT = 99; brkT = -1; weakW = 0; U.uSw.value = 0; root.visible = fx.visible = false; },
  };
}

// The pick-up lying in a loot box: the gauntlet with its glowing hex lens and a little hex badge.
export function makeArcShieldItem(THREE) {
  const g = new THREE.Group(); g.name = 'arcshield';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.056, 0.17, 12), new THREE.MeshStandardMaterial({ color: 0x15181e, metalness: 0.8, roughness: 0.35 }));
  body.rotation.z = Math.PI / 2;
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 6, 16), new THREE.MeshBasicMaterial({ color: 0x4fb4ff, toneMapped: false }));
  band.rotation.y = Math.PI / 2; band.position.x = 0.05;
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 6), new THREE.MeshBasicMaterial({ color: 0x9fe0ff, toneMapped: false }));
  lens.rotation.z = Math.PI / 2; lens.position.x = 0.09;
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.028, 6), new THREE.MeshBasicMaterial({ color: 0x2f8cff, toneMapped: false, side: THREE.DoubleSide }));
  badge.rotation.x = -Math.PI / 2; badge.position.set(-0.02, 0.057, 0);
  g.add(body, band, lens, badge);
  return g;
}
