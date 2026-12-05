#!/bin/sh
# The far versions of the forest's heaviest trees, for the trees' distance detail (src/world/instlod.js):
#   sh tools/simplify/pack-far.sh
# reads public/models/tall-pine-lite.glb (12k triangles) and maple-lite.glb (20k) and writes tall-pine-far.glb
# (3k) and maple-far.glb (5k), each with a 512 colour map. Seen beyond about 30 m, through the haze.
# Needs g++, node and Python 3 with Pillow. It reads the lite models' JPEG maps: run it on them before
# they're converted to KTX2, then `node tools/ktx2.mjs` on all of them (tree models are KTX2 since phase 2).
set -e
T="$(mktemp -d)"; D="$(dirname "$0")"; M=public/models
g++ -O2 -std=c++17 -o "$T/simplify" "$D/simplify.cpp"
for pair in tall-pine:3000 maple:5000; do
  name=${pair%%:*}; tris=${pair##*:}
  node "$D/glb2bin.cjs" "$M/$name-lite.glb" "$T/$name.bin"
  python3 - "$M/$name-lite.glb" "$T/$name.jpg" <<'PY'
import sys, io, json, struct
from PIL import Image
b = open(sys.argv[1], 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin = b[20 + n + 8:]
v = j['bufferViews'][j['images'][0]['bufferView']]
Image.open(io.BytesIO(bin[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB').resize((512, 512), Image.LANCZOS).save(sys.argv[2], quality=85)
PY
  "$T/simplify" "$T/$name.bin" "$T/$name-far.bin" "$tris" 1 1
  node "$D/bin2glb.cjs" "$T/$name-far.bin" "$M/$name-far.glb" "$T/$name.jpg"
done
rm -rf "$T"
