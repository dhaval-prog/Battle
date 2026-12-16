# Packs the beech fern (Sketchfab "Realistic Beech Fern Plant", 3D Environment Artist Shop, CC-BY-4.0) for the
# forest floor (src/world/roomForest.js):
#   python3 tools/pack-fern.py <realistic_beech_fern_plant__games__film.glb>
# writes public/models/fern.glb: one node, material "fern", its transforms baked in, 1 m tall with the middle
# of its foot at the origin, alpha-tested, double-sided, rough. Simplified from 4,013 to about 1,200 triangles
# (hundreds are drawn) with tools/simplify/simplify.cpp, and the source's 4096 px colour, gloss, normal and
# occlusion maps (38 MB) are dropped for one 512 px colour map.
# Needs g++, Python 3 with numpy and Pillow (and tools/pack-pines.py beside it).
import importlib.util, os, struct, subprocess, sys, tempfile
import numpy as np

D = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('pines', os.path.join(D, 'pack-pines.py'))
pines = importlib.util.module_from_spec(spec); spec.loader.exec_module(pines)
pines.GENERATOR = 'tools/pack-fern.py'
TARGET, OUT = 1200, 'public/models/fern.glb'

# 1. bake and scale (pack-pines' packer), keeping the geometry
got = {}
pines.write = lambda out, geo, name=None: got.update(geo=geo)
pines.pack(sys.argv[1], [('_bkm8_Var2_LOD0_lambert1_0', 512, True)], OUT, 'fern')
P, N, U, I, im, size, alpha = got['geo'][0]

# 2. simplify
T = tempfile.mkdtemp()
subprocess.run(['g++', '-O2', '-std=c++17', '-o', f'{T}/simplify', f'{D}/simplify/simplify.cpp'], check=True)
with open(f'{T}/in.bin', 'wb') as f:
    f.write(struct.pack('<II', len(P), len(I)))
    for a in (P, U, N, I): f.write(np.ascontiguousarray(a).tobytes())
subprocess.run([f'{T}/simplify', f'{T}/in.bin', f'{T}/out.bin', str(TARGET), '1', '1'], check=True, stdout=subprocess.DEVNULL)
b = open(f'{T}/out.bin', 'rb').read(); nv, ni = struct.unpack('<II', b[:8]); o = 8
P = np.frombuffer(b, np.float32, nv * 3, o).reshape(-1, 3); o += nv * 12
U = np.frombuffer(b, np.float32, nv * 2, o).reshape(-1, 2); o += nv * 8
N = np.frombuffer(b, np.float32, nv * 3, o).reshape(-1, 3); o += nv * 12
I = np.frombuffer(b, np.uint32, ni, o)

# 3. write
spec.loader.exec_module(pines); pines.GENERATOR = 'tools/pack-fern.py'
pines.write(OUT, [[P, N, U, I, im, size, alpha]], 'fern')
