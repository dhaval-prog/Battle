#!/bin/sh
# Packs the maple (MAPLE_TREE.glb in the Anime_Assets release: one 10.5M-triangle mesh, 470 MB) for the
# forest's broadleaf trees (MAPLE in src/world/tallpines.js):
#   sh tools/simplify/pack-maple.sh <MAPLE_TREE.glb>
# writes public/models/maple.glb (60k triangles, 2048 colour map; High graphics) and maple-lite.glb (20k,
# 1024; Medium, Low and phones). Simplified in two steps (to 300k, then down), which is much quicker than
# going straight down. Colour map only (normal and metal/rough maps dropped: a rough, non-metal tree).
# Needs g++, node (8 GB for the source) and Python 3 with Pillow.
set -e
SRC="$1"; T="$(mktemp -d)"; D="$(dirname "$0")"
g++ -O2 -std=c++17 -o "$T/simplify" "$D/simplify.cpp"
node --max-old-space-size=8000 "$D/glb2bin.cjs" "$SRC" "$T/full.bin"
python3 - "$SRC" "$T" <<'PY'
import sys, io, json, struct
from PIL import Image
f = open(sys.argv[1], 'rb'); h = f.read(20); n = struct.unpack('<I', h[12:16])[0]; j = json.loads(f.read(n)); base = 20 + n + 8
tex = j['materials'][0]['pbrMetallicRoughness']['baseColorTexture']['index']
v = j['bufferViews'][j['images'][j['textures'][tex]['source']]['bufferView']]
f.seek(base + v.get('byteOffset', 0)); im = Image.open(io.BytesIO(f.read(v['byteLength']))).convert('RGB')
for s in (2048, 1024): im.resize((s, s), Image.LANCZOS).save(f'{sys.argv[2]}/c{s}.jpg', quality=88)
PY
"$T/simplify" "$T/full.bin" "$T/s300.bin" 300000 1 1
"$T/simplify" "$T/s300.bin" "$T/hi.bin" 60000 1 1
"$T/simplify" "$T/s300.bin" "$T/lo.bin" 20000 1 1
node "$D/bin2glb.cjs" "$T/hi.bin" public/models/maple.glb "$T/c2048.jpg"
node "$D/bin2glb.cjs" "$T/lo.bin" public/models/maple-lite.glb "$T/c1024.jpg"
rm -rf "$T"
