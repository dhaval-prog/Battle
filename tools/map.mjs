// Builds the ruins for the map from the Sketchfab model in raw/map/destroyed_buildings.glb
// ("destroyed buildings" by gelmi, CC BY 4.0): 22 ruined houses, each a separate node.
// Usage: node tools/map.mjs
// Writes, into public/models/:
//   ruins.glb     phones / low graphics: about 12% of the triangles, 2048 texture
//   ruins-hd.glb  high graphics on desktops: about 25% of the triangles, 4096 texture
//   ruins-col.glb what walls and floors the game collides with: about 4%, positions only
// The model has 11 house shapes, each twice with different damage. Each house is one node
// (ruin_01 ... ruin_22), moved so its origin is the middle of its base at
// ground level, so the game can place and turn them one by one.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { metalRough, transformPrimitive, joinPrimitives, weld, simplify, prune, dedup, textureCompress, meshopt } from '@gltf-transform/functions';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = 'raw/map/destroyed_buildings.glb';
const OUT = 'public/models/';
const VARIANTS = [
  { file: 'ruins.glb', ratio: 0.12, error: 0.004, tex: 2048 },
  { file: 'ruins-hd.glb', ratio: 0.25, error: 0.002, tex: 4096 },
  { file: 'ruins-col.glb', ratio: 0.04, error: 0.01, collision: true },
];

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

for (const v of VARIANTS) {
  const doc = await io.read(SRC);
  const root = doc.getRoot();
  await doc.transform(metalRough());
  const rootNode = root.listNodes().find((n) => n.getName() === 'RootNode');
  const houses = rootNode.listChildren().filter((n) => /^\d\d$/.test(n.getName()));
  const scene = doc.createScene('ruins');
  const info = [];
  for (const house of houses) {
    // Every primitive of the house, baked into world space (metres, Y up).
    const prims = [];
    house.traverse((n) => {
      const mesh = n.getMesh();
      if (!mesh) return;
      const m = n.getWorldMatrix();
      for (const p of mesh.listPrimitives()) {
        for (const s of p.listSemantics()) if (s !== 'POSITION' && !(s === 'TEXCOORD_0' && !v.collision)) p.setAttribute(s, null);
        if (v.collision) p.setMaterial(null);
        transformPrimitive(p, m);
        prims.push(p);
      }
    });
    // Origin: the middle of the base, at the bottom of the house.
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], e = [];
    for (const p of prims) {
      const a = p.getAttribute('POSITION');
      for (let i = 0; i < a.getCount(); i++) {
        a.getElement(i, e);
        for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], e[k]); max[k] = Math.max(max[k], e[k]); }
      }
    }
    const cx = (min[0] + max[0]) / 2, cz = (min[2] + max[2]) / 2;
    for (const p of prims) transformPrimitive(p, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cx, -min[1], -cz, 1]);
    const joined = joinPrimitives(prims);
    const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]].map((x) => +x.toFixed(2));
    const mesh = doc.createMesh(`ruin_${house.getName()}`).addPrimitive(joined);
    scene.addChild(doc.createNode(`ruin_${house.getName()}`).setMesh(mesh).setExtras({ size }));
    info.push(`${house.getName()}: ${size.join(' x ')} m`);
  }
  root.setDefaultScene(scene);
  for (const s of root.listScenes()) if (s !== scene) s.dispose();
  const steps = [prune(), dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: v.ratio, error: v.error, lockBorder: false })];
  // No normals in the file: the game works them out when it loads (smaller, and stays indexed).
  if (!v.collision) steps.push(textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [v.tex, v.tex], quality: 82 }));
  steps.push(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await doc.transform(...steps);
  await io.write(OUT + v.file, doc);
  let tris = 0;
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) tris += p.getIndices().getCount() / 3;
  console.log(`${v.file}: ${houses.length} houses, ${tris} triangles`);
  if (v === VARIANTS[0]) console.log(info.join('\n'));
}
