# Packs the two Sketchfab pines from the Anime_Assets release for the forest (src/world/tallpines.js):
#   python3 tools/pack-pines.py <folder with pine_tree1.glb and pine_trees_low_highpoly.glb>
# writes public/models/pine-a.glb / pine-a-lite.glb ("Pine tree 01") and pine-b.glb / pine-b-lite.glb
# ("Pine Trees: Lowpoly & Highpoly Versions": its high-poly tree, and its low-poly one for -lite).
#  - Each is one node per material (needles, bark), its transforms baked in, scaled to 1 m tall with its
#    foot (the middle of the trunk's base) at the origin; the sample's text labels are left out.
#  - Materials: colour map only (resized; PNG where it has alpha), alpha-tested (MASK) needles, double-sided,
#    fully rough and non-metal. The spec/gloss material is written as metal/rough (three.js reads only that).
# Needs Python 3 with numpy and Pillow.
import io, json, struct, sys, os
import numpy as np
from PIL import Image


def load(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + n])
    return j, b[28 + n:]


def accessor(j, bin, i):
    a = j['accessors'][i]
    v = j['bufferViews'][a['bufferView']]
    k = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a['componentType']]
    size = np.dtype(dt).itemsize
    stride = v.get('byteStride') or k * size
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    raw = np.frombuffer(bin, np.uint8, count=stride * (a['count'] - 1) + k * size, offset=off)
    out = np.lib.stride_tricks.as_strided(raw, (a['count'], k * size), (stride, 1)).copy()
    return out.view(dt).reshape(a['count'], k) if k > 1 else out.view(dt).reshape(-1)


def image(j, bin, tex):
    v = j['bufferViews'][j['images'][j['textures'][tex]['source']]['bufferView']]
    o = v.get('byteOffset', 0)
    return Image.open(io.BytesIO(bin[o:o + v['byteLength']]))


def world_matrices(j):
    mats = {}
    def walk(i, parent):
        n = j['nodes'][i]
        if 'matrix' in n:
            m = np.array(n['matrix'], np.float64).reshape(4, 4).T
        else:
            t = np.eye(4); t[:3, 3] = n.get('translation', [0, 0, 0])
            x, y, z, w = n.get('rotation', [0, 0, 0, 1])
            r = np.eye(4); r[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                                         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                                         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
            s = np.diag(n.get('scale', [1, 1, 1]) + [1])
            m = t @ r @ s
        m = parent @ m
        mats[i] = m
        for c in n.get('children', []): walk(c, m)
    for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return mats


# parts: [(node name, texture size, which texture: 'base' or 'diffuse', alpha)]
def pack(src, parts, out, name=None):
    j, bin = load(src)
    W = world_matrices(j)
    names = {n.get('name'): i for i, n in enumerate(j['nodes'])}
    geo = []
    for name, size, alpha in parts:
        ni = names[name]
        m = W[ni]
        p = j['meshes'][j['nodes'][ni]['mesh']]['primitives'][0]
        P = accessor(j, bin, p['attributes']['POSITION']).astype(np.float64)
        N = accessor(j, bin, p['attributes']['NORMAL']).astype(np.float64)
        U = accessor(j, bin, p['attributes']['TEXCOORD_0']).astype(np.float32)
        I = accessor(j, bin, p['indices']).astype(np.uint32)
        P = P @ m[:3, :3].T + m[:3, 3]
        N = N @ np.linalg.inv(m[:3, :3])
        N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
        if np.linalg.det(m[:3, :3]) < 0: I = I.reshape(-1, 3)[:, ::-1].reshape(-1)
        mat = j['materials'][p['material']]
        sg = mat.get('extensions', {}).get('KHR_materials_pbrSpecularGlossiness')
        tex = sg['diffuseTexture']['index'] if sg else mat['pbrMetallicRoughness']['baseColorTexture']['index']
        geo.append([P, N, U, I, image(j, bin, tex), size, alpha])
    # 1 m tall, the foot of the trunk (the last part's lowest vertices) at the origin
    allP = np.concatenate([g[0] for g in geo])
    lo, hi = allP[:, 1].min(), allP[:, 1].max()
    h = hi - lo
    T = geo[-1][0]; low = T[T[:, 1] < lo + h * 0.03]
    cx, cz = low[:, 0].mean(), low[:, 2].mean()
    for g in geo:
        g[0] = ((g[0] - [cx, lo, cz]) / h).astype(np.float32)
        g[1] = g[1].astype(np.float32)
    write(out, geo, name)


GENERATOR = 'tools/pack-pines.py'


def write(out, geo, name=None):
    chunks, views, accs, meshes, mats, texs, imgs, nodes = [], [], [], [], [], [], [], []
    off = 0
    def add(buf, target=None):
        nonlocal off
        buf = bytes(buf); pad = (-len(buf)) % 4
        views.append({'buffer': 0, 'byteOffset': off, 'byteLength': len(buf), **({'target': target} if target else {})})
        chunks.append(buf + b'\0' * pad); off += len(buf) + pad
        return len(views) - 1
    def acc(arr, typ, ct, target, mm=False):
        a = {'bufferView': add(arr.tobytes(), target), 'componentType': ct, 'count': len(arr), 'type': typ}
        if mm: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    tris = 0
    for k, (P, N, U, I, im, size, alpha) in enumerate(geo):
        im = im.convert('RGBA' if alpha else 'RGB').resize((size, size), Image.LANCZOS)
        b = io.BytesIO()
        if alpha: im.save(b, 'PNG', optimize=True); mime = 'image/png'
        else: im.save(b, 'JPEG', quality=88); mime = 'image/jpeg'
        imgs.append({'bufferView': add(b.getvalue()), 'mimeType': mime})
        texs.append({'source': len(imgs) - 1, 'sampler': 0})
        mats.append({'name': name or ('needles' if alpha else 'bark'), 'doubleSided': True,
                     **({'alphaMode': 'MASK', 'alphaCutoff': 0.4} if alpha else {}),
                     'pbrMetallicRoughness': {'baseColorTexture': {'index': len(texs) - 1}, 'metallicFactor': 0, 'roughnessFactor': 0.95}})
        idx = I.astype(np.uint16) if len(P) < 65536 else I
        prim = {'attributes': {'POSITION': acc(P, 'VEC3', 5126, 34962, True), 'NORMAL': acc(N, 'VEC3', 5126, 34962),
                               'TEXCOORD_0': acc(U, 'VEC2', 5126, 34962)},
                'indices': acc(idx, 'SCALAR', 5123 if idx.dtype == np.uint16 else 5125, 34963), 'material': len(mats) - 1}
        meshes.append({'name': mats[-1]['name'], 'primitives': [prim]})
        nodes.append({'name': mats[-1]['name'], 'mesh': len(meshes) - 1})
        tris += len(I) // 3
    nodes.append({'name': os.path.basename(out)[:-4], 'children': list(range(len(nodes)))})
    j = {'asset': {'version': '2.0', 'generator': GENERATOR}, 'scene': 0, 'scenes': [{'nodes': [len(nodes) - 1]}],
         'nodes': nodes, 'meshes': meshes, 'materials': mats, 'textures': texs, 'images': imgs,
         'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
         'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': off}]}
    js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
    body = b''.join(chunks)
    glb = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(body)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(body), 0x004E4942) + body
    open(out, 'wb').write(glb)
    print(out, tris, 'triangles', round(len(glb) / 1e6, 2), 'MB')


if __name__ == '__main__':
  d = sys.argv[1]
  M = 'public/models/'
  pack(f'{d}/pine_tree1.glb', [('Object_2', 1024, True)], M + 'pine-a.glb')
  pack(f'{d}/pine_tree1.glb', [('Object_2', 512, True)], M + 'pine-a-lite.glb')
  pack(f'{d}/pine_trees_low_highpoly.glb', [('Tree_Highpoly_needles_Diffuse.001_0', 1024, True), ('Tree_Highpoly_Material.007_0', 512, False)], M + 'pine-b.glb')
  pack(f'{d}/pine_trees_low_highpoly.glb', [('Tree_Lowpoly_needles_Diffuse.001_0', 512, True), ('Tree_Lowpoly_Material.007_0', 256, False)], M + 'pine-b-lite.glb')
