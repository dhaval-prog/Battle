// Exports the web game's items that are built in code (no model file), for the native (Godot) build: the pump
// shotgun, the sniper rifle and the rocket launcher (src/world/newGuns.js), the energy cannon (world/laserGun.js),
// the 4x and 8x scopes, the Red Smoke grenade, the med inject and the jetpack, each as made by the game's own
// loadGear (world/gearDrops.js), with its marks (muzzle, gripL, eye, lens) as empty nodes.
// Writes native/assets/items/<id>.glb.
//
//   npm run dev                                (the game, on http://localhost:5173)
//   node native/tools/export-items.cjs [url]   (Playwright with Chromium)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const OUT = path.join(__dirname, '..', 'assets', 'items');
const IDS = ['shotgun', 'sniper', 'rocket', 'laser', 'scope4', 'scope8', 'smokes', 'bandages', 'jetpack'];

(async () => {
  const url = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '');
  fs.mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await b.newContext()).newPage();
  p.on('console', (m) => console.log(m.text().slice(0, 300)));
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.exposeFunction('__save', (name, b64) => { fs.writeFileSync(path.join(OUT, name), Buffer.from(b64, 'base64')); console.log('wrote', name, (Buffer.byteLength(b64, 'base64') / 1e3).toFixed(0), 'kB'); });
  // (any page the dev server serves, for its origin: the modules are imported from it)
  await p.goto(url + '/src/settings.js');
  await p.evaluate(async (ids) => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
    const { GLTFExporter } = await import('/node_modules/three/examples/jsm/exporters/GLTFExporter.js');
    const { loadGear } = await import('/src/world/gearDrops.js');
    const { MeshoptDecoder } = await import('/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder); // (the energy cannon's model is meshopt-compressed)
    const b64 = (buf) => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
    for (const id of ids) {
      const m = await loadGear(loader, id);
      const root = new THREE.Group();
      root.name = id;
      root.add(m.clone(true));
      // (canvas textures to plain images the exporter can write; additive glows dropped, glTF has no such blend)
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const mat of [].concat(o.material)) if (mat.blending === THREE.AdditiveBlending) o.visible = false;
      });
      root.updateMatrixWorld(true);
      const buf = await new Promise((res, rej) => new GLTFExporter().parse(root, res, rej, { binary: true, onlyVisible: true, maxTextureSize: 512 }));
      await window.__save(id + '.glb', b64(buf));
    }
  }, IDS);
  await b.close();
})();
