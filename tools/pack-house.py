# Packs a Sketchfab glTF house (scene.gltf + scene.bin + textures/) into one web-sized GLB:
# textures down to 1024 JPEG (normal maps too, occlusion 512, see-through ones 512 PNG), specular-gloss
# materials turned into metal-rough. Usage: python3 tools/pack-house.py <unzipped folder> public/models/<name>.glb
import json, struct, io, sys, os
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
g = json.load(open(os.path.join(src, 'scene.gltf')))
bin0 = open(os.path.join(src, 'scene.bin'), 'rb').read()
assert len(g['buffers']) == 1
blob = bytearray(bin0)
def pad(): 
    while len(blob) % 4: blob.append(0)
pad()
# texture role -> size
role = {}
for m in g['materials']:
    sg = m['extensions']['KHR_materials_pbrSpecularGlossiness']
    role[g['textures'][sg['diffuseTexture']['index']]['source']] = 'diffuse'
    if 'normalTexture' in m: role[g['textures'][m['normalTexture']['index']]['source']] = 'normal'
    if 'occlusionTexture' in m: role[g['textures'][m['occlusionTexture']['index']]['source']] = 'ao'
    if 'specularGlossinessTexture' in sg: role[g['textures'][sg['specularGlossinessTexture']['index']]['source']] = 'drop'
SIZE = {'diffuse': 1024, 'normal': 1024, 'ao': 512}
newimg = {}
for i, im in enumerate(g['images']):
    r = role.get(i, 'drop')
    if r == 'drop': continue
    img = Image.open(os.path.join(src, im['uri']))
    has_alpha = img.mode in ('RGBA', 'LA') and r == 'diffuse'
    img = img.convert('RGBA' if has_alpha else ('L' if r == 'ao' else 'RGB')).resize(((512 if has_alpha else SIZE[r]),) * 2, Image.LANCZOS)
    b = io.BytesIO()
    if has_alpha: img.save(b, 'PNG', optimize=True); mime = 'image/png'
    else: img.save(b, 'JPEG', quality=88 if r == 'normal' else 82); mime = 'image/jpeg'
    off = len(blob); blob.extend(b.getvalue()); n = len(blob) - off; pad()
    g['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': n})
    newimg[i] = {'bufferView': len(g['bufferViews']) - 1, 'mimeType': mime, 'name': os.path.basename(im['uri'])}
    print(im['uri'], r, mime, n // 1024, 'KB')
# remap images/textures
order = sorted(newimg); imap = {o: k for k, o in enumerate(order)}
g['images'] = [newimg[o] for o in order]
texs = []; tmap = {}
for ti, t in enumerate(g['textures']):
    if t['source'] in imap: tmap[ti] = len(texs); texs.append({'sampler': 0, 'source': imap[t['source']]})
g['textures'] = texs
for m in g['materials']:
    sg = m.pop('extensions')['KHR_materials_pbrSpecularGlossiness']
    metal = 0.6 if m['name'] in ('iron', 'zinc') else 0.0
    rough = 0.25 if m['name'] == 'tilesglass' else min(1, 1 - sg['glossinessFactor'] * 0.5)
    m['pbrMetallicRoughness'] = {'baseColorTexture': {'index': tmap[sg['diffuseTexture']['index']]}, 'metallicFactor': metal, 'roughnessFactor': rough}
    if m['name'] == 'tilesglass': m['pbrMetallicRoughness']['baseColorFactor'] = [1, 1, 1, 1]
    for k in ('normalTexture', 'occlusionTexture'):
        if k in m: m[k]['index'] = tmap[m[k]['index']]
g.pop('extensionsUsed', None); g.pop('extensionsRequired', None)
g['buffers'] = [{'byteLength': len(blob)}]
js = json.dumps(g, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
with open(out, 'wb') as f:
    f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
    f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
    f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
print('out', os.path.getsize(out) // 1024, 'KB')
