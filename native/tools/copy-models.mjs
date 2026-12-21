// Copies the models the native (Godot) build uses from public/models into native/assets/models, with their
// meshes unpacked (EXT_meshopt_compression and KHR_mesh_quantization, which Godot doesn't read). Their KTX2 textures stay as they are:
// Godot reads them (KHR_texture_basisu) and packs them for the phone when it imports them.
//   node native/tools/copy-models.mjs
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { dequantize } from '@gltf-transform/functions';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', '..', 'public', 'models'), OUT = path.join(here, '..', 'assets', 'models');
const MODELS = ['cyborg', 'cyborg-lite', 'sayan', 'sayan-lite', 'nini', 'nini-lite', 'soldier', 'tommy', 'pistol', 'unarmed', 'rifle2', 'jump', 'skydive', 'roll', 'prone', 'climb', 'hang', 'drop-plane', 'grenade', 'supply-crate', 'zip'];

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const m of MODELS) {
  // (one the web game no longer has, such as Sayan and Nini: the native build keeps the copy it has)
  if (!(await import('fs')).existsSync(path.join(SRC, `${m}.glb`))) { console.log(m, 'kept (not in public/models)'); continue; }
  const doc = await io.read(path.join(SRC, `${m}.glb`));
  await doc.transform(dequantize());
  for (const e of doc.getRoot().listExtensionsUsed()) if (['EXT_meshopt_compression', 'KHR_mesh_quantization'].includes(e.extensionName)) e.dispose();
  await io.write(path.join(OUT, `${m}.glb`), doc);
  console.log(m);
}
// The items export-items.cjs wrote (native/assets/items): unpacked the same way, in place.
const ITEMS = path.join(here, '..', 'assets', 'items');
for (const f of (await import('fs')).readdirSync(ITEMS).filter((f) => f.endsWith('.glb'))) {
  const doc = await io.read(path.join(ITEMS, f));
  await doc.transform(dequantize());
  for (const e of doc.getRoot().listExtensionsUsed()) if (['EXT_meshopt_compression', 'KHR_mesh_quantization'].includes(e.extensionName)) e.dispose();
  await io.write(path.join(ITEMS, f), doc);
  console.log('items/' + f);
}
