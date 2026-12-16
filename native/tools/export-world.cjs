// Exports the web game's finished world for the native (Godot) build, from the game itself: it opens the game in
// a headless browser, waits for the whole map to be built (the room model, the furniture, the forest, the snow
// peaks, the bridges, every prop placed in code) and writes, into native/assets/world/:
//   world.glb       every static mesh that's drawn once (textures at most 1024 pixels a side)
//   templates.glb   one copy of each mesh drawn many times (trees, ferns, rocks, pines...)
//   instances.json  where each of those copies stands: { sets: [{ name, templates, count, matrices, colors?, near, far }] }
//   collision.bin   the map's solid triangles (Float32 x 9 a triangle), then one byte a triangle: 0 solid, 1 a
//                   see-through grille (shots and the view pass), 2+ glass
//   meta.json       the spawn points, the sun, the sky colour, the map's bounds
// Run it after any change to the map, then open native/ in Godot (it imports the new files).
//
//   npm run dev                                (the game, on http://localhost:5173)
//   node native/tools/export-world.cjs [url]   (Playwright with Chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'assets', 'world');

(async () => {
  const url = process.argv[2] || 'http://localhost:5173/';
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext({ viewport: { width: 800, height: 450 } })).newPage();
  p.on('console', (m) => { if (/^EXPORT/.test(m.text()) || m.type() === 'error') console.log(m.text().slice(0, 400)); });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.exposeFunction('__save', (name, b64) => { fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64')); console.log('wrote', name, (Buffer.byteLength(b64, 'base64') / 1e6).toFixed(1), 'MB'); });
  // (Balanced: the full models and textures; every texture kept readable, memory.js)
  await p.addInitScript(() => { globalThis.__keepImages = true; localStorage.setItem('battle.settings', JSON.stringify({ graphics: 'medium', gfx3: true, ktx2: true, bots: 3, cardSeen: true })); });
  await p.goto(url);
  await p.waitForSelector('#loading.hidden', { state: 'attached', timeout: 600000 });
  await p.waitForFunction(() => __game.loadMarks.world && __game.scenery?.culler, null, { timeout: 600000, polling: 500 });
  await p.evaluate(async () => {
    const g = __game, THREE = g.THREE, scene = g.scene, log = (...a) => console.log('EXPORT ' + a.join(' '));
    const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
    const TU = await import('/node_modules/three/examples/jsm/utils/WebGLTextureUtils.js'), texUtils = { decompress: (t, max) => TU.decompress(t, max, g.renderer) };
    const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
    const glb = (objs) => new Promise((res, rej) => { const e = new GLTFExporter(); e.setTextureUtils(texUtils); e.parse(objs, res, rej, { binary: true, onlyVisible: true, maxTextureSize: 1024 }); });

    // What moves or isn't part of the map: characters, effects, lights, the endless floor, the impostors and the
    // culler's shadow stand-ins. Hidden while exporting (and given back after).
    const hidden = [], hide = (o) => { if (o.visible) { o.visible = false; hidden.push(o); } };
    const people = new Set([g.hero?.root, ...(g.enemies ?? []).map((e) => e.root), ...[...(g.remotes?.values?.() ?? [])].map((r) => r.root)].filter(Boolean));
    const culler = g.scenery.culler;
    culler.off = true; culler._apply(g.camera); // (every single prop shown)
    const setMeshes = new Set();
    for (const s of culler.sets) { for (const m of [...(s.meshes ?? []), ...(s.imps ?? [])]) setMeshes.add(m); if (s.shadow) setMeshes.add(s.shadow); }
    const heroAt = g.hero?.root ? g.hero.root.getWorldPosition(new THREE.Vector3()) : null;
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (people.has(o)) return hide(o);
      if (o.isLight || o.isCamera || o.isSprite || o.isPoints || o.isLine || o.isSkinnedMesh) return hide(o);
      if (o.isMesh && o.geometry?.parameters?.width >= 1000) return hide(o); // (the endless floor and its shadow layer)
      if (o.isMesh && (o.material?.colorWrite === false || o.material?.uniforms?.uImpTex || [].concat(o.material).some((m) => m?.transparent && m.opacity < 0.05))) return hide(o);
      if (o.isInstancedMesh || setMeshes.has(o)) return hide(o);
      // Soft-edged overlays (path dirt, rock smears, snow edges): their fade is an alpha map, which glTF
      // cannot carry, so they would land as solid dark patches.
      // Cartoon outlines: an inside-out shell drawn back faces only. glTF has no such side, so each would land
      // as a black hull over its object (the sofa's dark stripes).
      if (o.isMesh && [].concat(o.material).some((m) => m?.side === THREE.BackSide)) return hide(o);
      // Glows and light pools drawn by adding light (additive blending): glTF has no such blend, so each would land
      // as a solid coloured sheet (the yellow patch on the floor).
      // The web player's own gear left standing where it starts (its guns, sight, jetpack): the native game has its own.
      if (o.isMesh && heroAt) { o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld); if (o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 2.5 && c.distanceTo(heroAt) < 3) { log('gear left out', o.name || o.parent?.name || '-'); return hide(o); } }
      if (o.isMesh && [].concat(o.material).some((m) => m?.blending === THREE.AdditiveBlending)) { log('glow left out', o.name || o.parent?.name || '-'); return hide(o); }
    });

    // Every mesh drawn many times: one template each, and where each copy stands.
    // The colour channel only where the material reads it: Godot always multiplies it in, so a leftover one
    // (paths and slopes carry shading colours the web material ignores) comes out as dark smears.
    const keys = (mat) => ['position', 'normal', 'uv', ...([mat].flat().some((m) => m?.vertexColors) ? ['color'] : [])];
    const plainGeo = (geo, mat) => {
      const q = new THREE.BufferGeometry();
      for (const k of keys(mat)) { const a = geo.attributes[k]; if (a && !a.isInstancedBufferAttribute) q.setAttribute(k, a.isInterleavedBufferAttribute ? a.clone() : a); }
      if (geo.index) q.setIndex(geo.index);
      for (const gr of geo.groups) q.addGroup(gr.start, gr.count, gr.materialIndex);
      return q;
    };
    const templates = new THREE.Group(), sets = [];
    const addSet = (name, meshes, src, n, col, near, far) => {
      const names = meshes.map((m, k) => {
        const t = new THREE.Mesh(plainGeo(m.geometry, m.material), m.material);
        t.name = `tpl_${sets.length}_${k}`; templates.add(t); return t.name;
      });
      sets.push({ name, templates: names, count: n, matrices: Array.from(src.subarray(0, n * 16), (v) => +v.toFixed(5)), colors: col ? Array.from(col.subarray(0, n * 3), (v) => +v.toFixed(4)) : null, near: isFinite(near) ? near : null, far: isFinite(far) ? far : null, castShadow: meshes.some((m) => m.castShadow) });
    };
    for (const s of culler.sets) if (!s.obj && s.meshes?.length) addSet(s.name, s.meshes, s.src, s.n, s.col, s.near, s.far);
    scene.traverse((o) => { // (instanced meshes the culler doesn't hold)
      if (!o.isInstancedMesh || setMeshes.has(o) || o.count === 0) return;
      let vis = true; for (let p = o; p; p = p.parent) if (!p.visible && !hidden.includes(p)) vis = false;
      if (!vis || [o, ...hidden].some((h) => h !== o && h.isSkinnedMesh)) return;
      o.updateWorldMatrix(true, false);
      const n = o.count, src = new Float32Array(n * 16), m = new THREE.Matrix4();
      for (let i = 0; i < n; i++) { o.getMatrixAt(i, m); m.premultiply(o.matrixWorld); m.toArray(src, i * 16); }
      addSet(o.name || o.parent?.name || 'instanced', [o], src, n, o.instanceColor?.array ?? null, Infinity, Infinity);
    });
    log('sets', sets.length, sets.map((s) => `${s.name}:${s.count}`).join(' '));

    // Materials glTF has no word for (the toon, Lambert and Phong ones) go out as plain matte ones, named
    // 'toon:...' so the native build shades them in steps as the web game does (its exporter would make them
    // half metal). Given back after.
    const swapped = [], plainOf = new Map();
    const plainMat = (m) => {
      if (!m || m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isShaderMaterial) return m;
      if (plainOf.has(m)) return plainOf.get(m);
      const q = new THREE.MeshStandardMaterial({ color: m.color, map: m.map, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity ?? 1, normalMap: m.normalMap ?? null, alphaMap: m.alphaMap, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, metalness: 0, roughness: 0.9 });
      q.name = (m.isMeshToonMaterial ? 'toon:' : '') + (m.name || m.type);
      plainOf.set(m, q);
      return q;
    };
    const swapAll = (root) => root.traverse((o) => { if (!o.isMesh || !o.material) return; const was = o.material, now = Array.isArray(was) ? was.map(plainMat) : plainMat(was); if (now !== was) { swapped.push([o, was]); o.material = now; } });

    // The world: what's still shown, top-level objects as they stand.
    const tops = scene.children.filter((o) => o.visible);
    let tris = 0; for (const t of tops) t.traverse((o) => { if (o.isMesh && o.visible) tris += (o.geometry.index?.count ?? o.geometry.attributes.position?.count ?? 0) / 3; });
    log('world objects', tops.length, 'triangles', Math.round(tris));
    for (const t of tops) swapAll(t);
    swapAll(templates);
    // Joined: every static mesh with the same material in the same CELL m square, into one (a phone pays for
    // each mesh drawn, and the room alone is ~400 of them; a square off the screen is still skipped).
    const CELL = 24, groups = new Map(), { mergeGeometries } = await import('/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js');
    const sig = (geo, mat) => keys(mat).filter((k) => geo.attributes[k]).map((k) => k + geo.attributes[k].itemSize).join(',');
    for (const t of tops) t.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) return;
      for (let p = o; p; p = p.parent) if (!p.visible) return;
      o.updateWorldMatrix(true, false);
      const geo = o.geometry; if (!geo.attributes.position) return;
      geo.computeBoundingSphere();
      const c = geo.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
      const big = geo.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() > CELL;
      const key = `${o.material.uuid}|${sig(geo, o.material)}|${big ? 'big' + o.id : Math.floor(c.x / CELL) + ',' + Math.floor(c.z / CELL)}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`;
      if (!groups.has(key)) groups.set(key, { mat: o.material, cast: o.castShadow, receive: o.receiveShadow, list: [] });
      groups.get(key).list.push(o);
    });
    const joined = new THREE.Group();
    let before = 0;
    for (const { mat, cast, receive, list } of groups.values()) {
      before += list.length;
      const geos = list.map((o) => {
        const g2 = new THREE.BufferGeometry();
        for (const k of keys(mat)) { const a = o.geometry.attributes[k]; if (a) g2.setAttribute(k, a.isInterleavedBufferAttribute ? a.clone() : a.clone()); }
        if (o.geometry.index) g2.setIndex(o.geometry.index.clone());
        return (g2.index ? g2 : g2).applyMatrix4(o.matrixWorld);
      });
      const any = geos.some((x) => x.index), all = geos.every((x) => x.index);
      const ready = any && !all ? geos.map((x) => (x.index ? x.toNonIndexed() : x)) : geos;
      const merged = list.length === 1 ? ready[0] : mergeGeometries(ready, false);
      if (!merged) { log('could not join', list.length, mat.name); continue; }
      const m = new THREE.Mesh(merged, mat); m.castShadow = cast; m.receiveShadow = receive; m.name = list[0].name || mat.name;
      joined.add(m);
    }
    log('static meshes', before, '-> joined', joined.children.length);
    await __save('world.glb', b64(await glb([joined])));
    await __save('templates.glb', b64(await glb([templates])));
    for (const [o, m] of swapped) o.material = m;
    await __save('instances.json', btoa(unescape(encodeURIComponent(JSON.stringify({ sets })))));

    // Collision: the triangles, then a byte each.
    const s = g.solids, nt = s.pos.length / 9, buf = new ArrayBuffer(nt * 36 + nt);
    new Float32Array(buf, 0, nt * 9).set(s.pos);
    const see = new Uint8Array(buf, nt * 36, nt); for (let i = 0; i < nt; i++) see[i] = Math.min(255, s.see[i] ?? 0);
    await __save('collision.bin', b64(buf));
    log('collision triangles', nt);

    // Where things start and the light.
    const sun = []; scene.traverse((o) => { if (o.isDirectionalLight) sun.push(o); });
    const hemi = []; scene.traverse((o) => { if (o.isHemisphereLight) hemi.push(o); });
    const d = sun[0] ? sun[0].position.clone().sub(sun[0].target.position).normalize() : new THREE.Vector3(0.5, 1, 0.3);
    const meta = {
      player: g.hero.root.position.toArray(),
      bots: (g.enemies ?? []).map((e) => e.root.position.toArray()),
      sun: { dir: d.toArray(), color: sun[0]?.color.getHex() ?? 0xffffff, intensity: sun[0]?.intensity ?? 1 },
      hemi: hemi[0] ? { sky: hemi[0].color.getHex(), ground: hemi[0].groundColor.getHex(), intensity: hemi[0].intensity } : null,
      exposure: g.renderer.toneMappingExposure,
      environment: scene.environment ? scene.environmentIntensity ?? 1 : 0,
      background: scene.background?.isColor ? scene.background.getHex() : 0xc8c8c8,
      bounds: [s.box.min.toArray(), s.box.max.toArray()],
      floor: 0x9a9a9a,
    };
    await __save('meta.json', btoa(JSON.stringify(meta)));
    for (const h of hidden) h.visible = true;
    culler.off = false;
  });
  await b.close();
  // Each mesh's texture comes out once per material that uses it (three.js's exporter reads compressed textures
  // back into new pictures each time): keep one of each.
  const { NodeIO } = await import('@gltf-transform/core');
  const { ALL_EXTENSIONS } = await import('@gltf-transform/extensions');
  const { dedup, prune } = await import('@gltf-transform/functions');
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  for (const f of ['world.glb', 'templates.glb']) {
    const doc = await io.read(path.join(OUT, f));
    const n0 = doc.getRoot().listTextures().length;
    await doc.transform(dedup(), prune());
    await io.write(path.join(OUT, f), doc);
    console.log(f, 'textures', n0, '->', doc.getRoot().listTextures().length, (fs.statSync(path.join(OUT, f)).size / 1e6).toFixed(1), 'MB');
  }
})().catch((e) => { console.error(e); process.exit(1); });
