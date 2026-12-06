// Compresses the textures in the game's models to KTX2 (Basis Universal), so they stay compressed on the
// graphics card: 4-8 times less memory than plain pictures, the same size in pixels. The game reads them
// with three's KTX2Loader (public/basis/ holds its transcoder).
//   node tools/ktx2.mjs public/models/soldier.glb [more.glb ...]   (each file is rewritten in place)
//   node tools/ktx2.mjs public/textures/ground/grass.jpg [...]      (writes grass.ktx2 beside it; names ending
//                                                                   -n / _normal are normal maps, _rough / _ao data)
// Colour pictures: UASTC (near the original's quality); normal maps: UASTC in normal-map mode. Both are
// Zstandard-compressed in the file. Needs `npm i --no-save ktx2-encoder` and Python 3 with Pillow (it decodes
// the pictures). Already-converted textures are left as they are.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu } from '@gltf-transform/extensions';
import { encodeToKTX2 } from 'ktx2-encoder';
import { spawnSync } from 'node:child_process';
import { statSync, readFileSync, writeFileSync } from 'node:fs';

// PNG / JPEG -> raw RGBA, by Pillow.
const PY = `import sys, io
from PIL import Image
im = Image.open(io.BytesIO(sys.stdin.buffer.read())).convert('RGBA')
sys.stdout.buffer.write(im.width.to_bytes(4, 'little') + im.height.to_bytes(4, 'little') + im.tobytes())`;
function imageDecoder(buf) {
  const r = spawnSync('python3', ['-I', '-c', PY], { input: Buffer.from(buf), maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error('decode: ' + r.stderr.toString());
  const o = r.stdout, width = o.readUInt32LE(0), height = o.readUInt32LE(4);
  return { width, height, data: new Uint8Array(o.buffer, o.byteOffset + 8, width * height * 4) };
}

// Texture slots of a texture (normalTexture, baseColorTexture, ...).
function slotsOf(doc, tex) {
  const root = doc.getRoot();
  return tex.listParents().filter((p) => p !== root).flatMap((m) => {
    const out = [];
    for (const k of ['BaseColor', 'Normal', 'Emissive', 'Occlusion', 'MetallicRoughness']) if (m[`get${k}Texture`]?.() === tex) out.push(k);
    return out;
  });
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const MODE = process.env.KTX2_MODE ?? 'etc1s'; // etc1s | mixed (UASTC normal maps) | color (UASTC colour pictures) | uastc
const RDO = process.env.KTX2_RDO ? +process.env.KTX2_RDO : null; // UASTC size reduction (higher: smaller file, a little less detail)
const QUALITY = +(process.env.KTX2_QUALITY ?? 255); // ETC1S quality 1-255
const SKIP = process.env.KTX2_SKIP ? new RegExp(process.env.KTX2_SKIP, 'i') : null; // texture names to leave as they are
const opts = (normal, srgb) => (MODE === 'uastc' || (MODE === 'mixed' && normal) || (MODE === 'color' && srgb)
  ? { isUASTC: true, needSupercompression: true, generateMipmap: true, isNormalMap: normal, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, uastcLDRQualityLevel: 2, enableRDO: true, rdoQualityLevel: RDO ?? (normal ? 0.5 : 1), imageDecoder }
  : { isUASTC: false, qualityLevel: QUALITY, compressionLevel: 2, generateMipmap: true, isNormalMap: normal, isPerceptual: srgb, isSetKTX2SRGBTransferFunc: srgb, imageDecoder });
for (const file of process.argv.slice(2)) {
  const t0 = Date.now(), before = statSync(file).size;
  if (/\.(jpe?g|png)$/i.test(file)) { // a single picture
    const normal = /(-n|_normal)\.\w+$/i.test(file), data = !normal && /(_rough|_ao)\.\w+$/i.test(file);
    const out = file.replace(/\.\w+$/, '.ktx2');
    // Flipped here, as a picture loaded in code is (flipY), which a compressed texture can't do when it's sent.
    writeFileSync(out, await encodeToKTX2(new Uint8Array(readFileSync(file)), { ...opts(normal, !normal && !data), isYFlip: true }));
    console.log(`${out}: ${(before / 1e6).toFixed(2)} -> ${(statSync(out).size / 1e6).toFixed(2)} MB`);
    continue;
  }
  const doc = await io.read(file);
  let n = 0;
  for (const tex of doc.getRoot().listTextures()) {
    if (tex.getMimeType() === 'image/ktx2' || !/image\/(png|jpeg|webp)/.test(tex.getMimeType())) continue;
    if (SKIP && SKIP.test(tex.getName() + ' ' + tex.getURI())) continue;
    const slots = slotsOf(doc, tex), normal = slots.includes('Normal');
    const srgb = slots.some((s) => s === 'BaseColor' || s === 'Emissive');
    const data = await encodeToKTX2(tex.getImage(), opts(normal, srgb));
    tex.setImage(data).setMimeType('image/ktx2');
    if (tex.getURI()) tex.setURI(tex.getURI().replace(/\.(png|jpe?g|webp)$/i, '.ktx2'));
    n++;
  }
  if (n) doc.createExtension(KHRTextureBasisu).setRequired(true);
  await io.write(file, doc);
  console.log(`${file}: ${n} textures, ${(before / 1e6).toFixed(1)} -> ${(statSync(file).size / 1e6).toFixed(1)} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
