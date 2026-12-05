#!/bin/sh
# Packs the Meshy AI pine (a 1.58M-triangle image-to-3D GLB) for the forest's tall pines (src/world/tallpines.js):
#   sh tools/simplify/pack-tallpine.sh <Meshy_AI_pine_tree...glb>
# writes public/models/tall-pine.glb (40k triangles, 2048 colour map; High and Medium graphics) and
# tall-pine-lite.glb (12k, 1024; Low graphics and phones). Needs g++, node and Python 3 with Pillow.
#  - glb2bin.cjs: the mesh, scaled to 1 m tall with its foot (the middle of the trunk's base) at the origin.
#  - simplify.cpp: quadric edge collapse that keeps the branches' volume and texture seams (see its header).
#  - bin2glb.cjs: a plain GLB, colour map only (the normal map adds little once simplified; the metal/rough
#    and emissive maps are dropped: a fully rough, non-metal tree).
set -e
SRC="$1"; T="$(mktemp -d)"; D="$(dirname "$0")"
g++ -O2 -std=c++17 -o "$T/simplify" "$D/simplify.cpp"
node "$D/glb2bin.cjs" "$SRC" "$T/full.bin"
python3 - "$SRC" "$T" <<'PY'
import sys, io, json, struct
from PIL import Image
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin = b[20 + n + 8:]
tex = j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']
v = j['bufferViews'][j['images'][j['textures'][tex]['source']]['bufferView']]
im = Image.open(io.BytesIO(bin[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')
for s in (2048, 1024): im.resize((s, s), Image.LANCZOS).save(f'{sys.argv[2]}/c{s}.jpg', quality=88)
PY
"$T/simplify" "$T/full.bin" "$T/hi.bin" 40000 1 1
"$T/simplify" "$T/full.bin" "$T/lo.bin" 12000 1 1
node "$D/bin2glb.cjs" "$T/hi.bin" public/models/tall-pine.glb "$T/c2048.jpg"
node "$D/bin2glb.cjs" "$T/lo.bin" public/models/tall-pine-lite.glb "$T/c1024.jpg"
rm -rf "$T"
