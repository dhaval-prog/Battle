// Packs the road-side props from the Map-Oldhouse1 release into the game.
// Usage: node tools/pack-props.mjs <folder with electric_pole.glb, guardrail_road.glb, puddled_ground.glb>
//  - electric-pole.glb: one of the two poles (wood pole, crossarm, insulators), in metres with its foot at
//    0; the wires are left out (the game hangs its own between the poles), the insulators simplified.
//  - guardrail.glb: one 10 m rail, textures at 1024.
//  - puddled ground: only its textures (colour, normal, roughness), 1024, tiled in the game.
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, quantize, simplifyPrimitive, weldPrimitive, transformPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const src = process.argv[2];
if (!src) throw new Error('usage: node tools/pack-props.mjs <folder>');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
await MeshoptSimplifier.ready;

async function shrink(root, size) {
  for (const tex of root.listTextures()) {
    const img = sharp(Buffer.from(tex.getImage()));
    const { width, height } = await img.metadata();
    const k = Math.min(1, size / Math.max(width, height));
    const out = img.resize(Math.round(width * k), Math.round(height * k));
    const png = tex.getMimeType() === 'image/png' && (await img.stats()).channels.length === 4 && !(await img.stats()).isOpaque;
    tex.setImage(new Uint8Array(await (png ? out.png() : out.jpeg({ quality: 85 })).toBuffer())).setMimeType(png ? 'image/png' : 'image/jpeg');
  }
}

// --- Electric pole ---------------------------------------------------------------------------------------
{
  const doc = await io.read(join(src, 'electric_pole.glb'));
  const root = doc.getRoot(), scene = root.listScenes()[0];
  const meshNodes = root.listNodes().filter((n) => n.getMesh());
  const P = [], t = [];
  // Keep the near pole (its own z < 0), drop the wires (Material.005).
  let cx = 0, cz = 0, n = 0, y0 = Infinity;
  for (const node of meshNodes) for (const prim of node.getMesh().listPrimitives()) {
    const mat = prim.getMaterial()?.getName();
    if (mat === 'Material.005') { prim.dispose(); continue; }
    const pos = prim.getAttribute('POSITION'), I = prim.getIndices(), keep = [];
    for (let i = 0; i < I.getCount(); i += 3) {
      let z = 0;
      for (let k = 0; k < 3; k++) z += pos.getElement(I.getScalar(i + k), t)[2] / 3;
      if (z < 0) keep.push(I.getScalar(i), I.getScalar(i + 1), I.getScalar(i + 2));
    }
    prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(keep)).setBuffer(I.getBuffer()));
    if (mat === 'Material.002') for (const vi of keep) { pos.getElement(vi, t); if (t[1] < -300) { cx += t[0]; cz += t[2]; n++; } y0 = Math.min(y0, t[1]); }
    P.push(prim);
  }
  cx /= n; cz /= n;
  const M = [0.01, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 0.01, 0, -cx * 0.01, -y0 * 0.01, -cz * 0.01, 1];
  for (const prim of P) {
    weldPrimitive(prim, {});
    if (prim.getMaterial()?.getName() === 'Material.003') simplifyPrimitive(prim, { simplifier: MeshoptSimplifier, ratio: 0.02, error: 0.02 });
    transformPrimitive(prim, M);
  }
  const mesh = doc.createMesh('electric-pole');
  for (const prim of P) mesh.addPrimitive(prim);
  for (const c of scene.listChildren()) c.dispose();
  for (const nd of root.listNodes()) nd.dispose();
  scene.addChild(doc.createNode('electric-pole').setMesh(mesh));
  await shrink(root, 1024);
  await doc.transform(prune(), dedup(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
  let tris = 0; for (const p of mesh.listPrimitives()) tris += p.getIndices().getCount() / 3;
  await io.write('public/models/electric-pole.glb', doc);
  console.log('electric-pole.glb tris', tris);
}

// --- Guard rail --------------------------------------------------------------------------------------------
{
  const doc = await io.read(join(src, 'guardrail_road.glb'));
  await shrink(doc.getRoot(), 1024);
  await doc.transform(prune(), dedup());
  await io.write('public/models/guardrail.glb', doc);
  console.log('guardrail.glb');
}

// --- Puddled ground: its textures --------------------------------------------------------------------------
{
  const doc = await io.read(join(src, 'puddled_ground.glb'));
  const m = doc.getRoot().listMaterials()[0];
  const out = 'public/textures/ground/puddle';
  const save = async (tex, name, fn = (x) => x) => {
    if (!tex) return;
    await fn(sharp(Buffer.from(tex.getImage())).resize(1024, 1024)).jpeg({ quality: 86 }).toFile(`${out}_${name}.jpg`);
  };
  await save(m.getBaseColorTexture(), 'color');
  await save(m.getNormalTexture(), 'normal');
  // metal-rough: roughness in green.
  await save(m.getMetallicRoughnessTexture(), 'rough', (s) => s.extractChannel('green'));
  await save(m.getOcclusionTexture(), 'ao', (s) => s.extractChannel('red'));
  console.log('puddle textures', m.getName());
}
