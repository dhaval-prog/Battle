# Fits clothes, hair and shoes to a character, in Blender (run with Blender's Python: pip install bpy):
#   python tools/pack-wear.py raw/bald/bald-rigged.glb raw/bald raw/bald/wear [item ...] [--reskin]
# (--reskin: the items already fitted, in the out folder, skinned again: after the body's rig has changed)
# body: the character as tools/pack-character.mjs wrote it (before its textures go KTX2: Blender can't read those);
# src: the folder with the wearables (ITEMS below); out: where each <item>.glb and <item>.json go. Then
# node tools/pack-wear.mjs makes the game's files from them (public/models/wear/).
#
# Each wearable comes as a high-detail model of its own, made at another size and place (and some lying on their
# side), with no bones. For each:
#  1. thinned to the game's budget (ITEMS tris), and its pictures to 1024 px;
#  2. turned and placed on the body as the body stands in its bind pose (the soldier's T-pose), sized from the body's
#     own measurements: a top from the chest and the base of the neck, track pants from the hips and the ankles (each
#     leg moved over the body's leg), shoes from each foot (its length and the way it points), hair from the head;
#  3. pushed out of the body wherever it goes in (a little clear of the skin), so the skin doesn't show through;
#  4. skinned: each point takes the bones' weights of the nearest bit of body (hair: the head alone), at most 4;
#  5. the body's points it covers listed (<item>.json: the game hides the body's triangles under it, so a bent knee
#     doesn't poke out through the trousers). Hair hides nothing (you'd see into the head through a gap in it).
# With the Rookie's deeper rig (tools/rig-rookie.py, then apply-rig.mjs: raw/bald/bald-rigged.glb), the twist bones
# come with the body's weights; the hair is shared out over the head's four tuft bones, a top's hem over the hem
# bones and each trouser cuff over its cuff bone (spring bones the game swings), and the body's corrective and muscle
# shapes are copied onto each wearable over them (<item>.json shapes: pack-wear.mjs makes them morph targets).
# The weights travel as attributes _J0.._J3 / _W0.._W3 (the bone's place in the list in the object's `bones`
# property, and its weight): the game binds the wearable to the character's own skeleton (player/wear.js).
import bpy, bmesh, sys, json, math, os, re
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ITEMS = {
  # kind, source, triangles, push-out (m), what's hidden under it (m: how far out from the skin it may be)
  'hair_silver': dict(kind='hair', src='SilverHair.glb', tris=8000, clear=0.004, remesh=0.0025, solid=0.002, cap=True, cover=0.05, dummy=True),
  'hair_brown': dict(kind='hair', src='BrownHair.glb', tris=8000, clear=0.004, remesh=0.0025, solid=0.002, cap=True, cover=0.05),
  'top_white': dict(kind='top', src='White_Tank_Top.glb', tris=3000, clear=0.01, cover=0.07),
  'top_green': dict(kind='top', src='Green_NLC_Tank_Top.glb', tris=3000, clear=0.01, cover=0.07),
  'bottom_black': dict(kind='bottom', src='Black_Track.glb', tris=5000, clear=0.012, smooth=4, cover=0.09, remesh=0.006, solid=0.004),
  'bottom_white': dict(kind='bottom', src='White_Track.glb', tris=6000, clear=0.012, smooth=4, cover=0.09, remesh=0.004, solid=0.008),
  'shoes_1': dict(kind='shoes', src='Shoes1.glb', tris=3000, clear=0.003, cover=0.05, pair=True, remesh=0.003),
  'shoes_2': dict(kind='shoes', src='Shoes2.glb', tris=3000, clear=0.003, cover=0.05, pair=False, toe=(-1, 0), remesh=0.003),
}
FIT = {
  'top': dict(ease_w=1.10, ease_d=1.12, neck=0.012, hem=-0.07, chest=0.08),  # chest width and depth with room, top over the neck's base, hem from the hips joint
  'bottom': dict(ease_w=1.18, ease_d=1.24, waist=0.06, cuff=-0.005),  # waist over the hips joint, cuff under the ankle joint
  'shoes': dict(len=1.10, sole=0.004, heel=0.012),  # length over the foot's, sole under it, heel behind it
  'hair': dict(dummy=0.93, width=1.16, top=0.03, back=0.012),  # width over the head's, top over it, nudged back
}

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
RESKIN = '--reskin' in argv
argv = [a for a in argv if a != '--reskin']
body_path, src_dir, out_dir = argv[:3]
only = argv[3:] or list(ITEMS)
os.makedirs(out_dir, exist_ok=True)

def objs_of(fn):
  before = set(bpy.data.objects)
  fn()
  return [o for o in bpy.data.objects if o not in before]

bpy.ops.wm.read_factory_settings(use_empty=True)
new = objs_of(lambda: bpy.ops.import_scene.gltf(filepath=body_path))
arm = next(o for o in new if o.type == 'ARMATURE')
bodies = [o for o in new if o.type == 'MESH' and o.vertex_groups and not o.name.startswith('FaceLids')]
body = next(o for o in bodies if o.name.startswith('Body'))
for o in bodies: o.hide_render = False
dg = bpy.context.evaluated_depsgraph_get()

# The body as it stands (world, m): every point, its normal, its strongest bone; and a tree to find the nearest skin.
def world_mesh(o):
  e = o.evaluated_get(dg); m = e.to_mesh()
  M = o.matrix_world; N = M.to_3x3().inverted().transposed()
  vs = [M @ v.co for v in m.vertices]; ns = [(N @ v.normal).normalized() for v in m.vertices]
  tris = []
  m.calc_loop_triangles()
  for t in m.loop_triangles: tris.append(tuple(t.vertices))
  groups = [max(v.groups, key=lambda g: g.weight).group if v.groups else -1 for v in m.vertices]
  e.to_mesh_clear()
  return vs, ns, tris, groups
B = {}
allv, allt = [], []
for o in bodies:
  vs, ns, tris, groups = world_mesh(o)
  B[o.name] = (vs, ns, tris, groups)
  k = len(allv); allv += vs; allt += [(a + k, b + k, c + k) for a, b, c in tris]
body_tree = BVHTree.FromPolygons(allv, allt)
bvs, bns, btris, bgroups = B[body.name]
gname = [g.name for g in body.vertex_groups]
def bone_of(i): return gname[bgroups[i]].replace('mixamorig1', '') if bgroups[i] >= 0 else ''
bone_head = {b.name.replace('mixamorig1', ''): arm.matrix_world @ b.head_local for b in arm.data.bones}
# the body's shapes (the deeper rig's corrective and muscle shapes), as world offsets at each of its points
from mathutils.kdtree import KDTree
SHAPES = {}
shape_pts = []
for o in bodies:
  ks = o.data.shape_keys
  if not ks: continue
  M = o.matrix_world; R = M.to_3x3()
  basis = ks.reference_key
  for kb in ks.key_blocks:
    if kb == basis or not re.match(r'^(elbow|knee|armUp|hip|bicep|forearm|pec|calf)_[LR]$', kb.name): continue
    d = SHAPES.setdefault(kb.name, {})
    for i, (a, b) in enumerate(zip(basis.data, kb.data)):
      v = R @ (b.co - a.co)
      if v.length > 1e-6: d[(o.name, i)] = v
  shape_pts += [(M @ v.co, (o.name, i)) for i, v in enumerate(o.data.vertices)]
shape_kd = KDTree(len(shape_pts))
for j, (p, _) in enumerate(shape_pts): shape_kd.insert(p, j)
shape_kd.balance()
print('body shapes', {k: len(v) for k, v in SHAPES.items()})
print('body', len(bvs), 'points; neck', [round(x, 3) for x in bone_head['Neck']])

def box(pts):
  mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
  mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
  return mn, mx
def slice_body(z, half=0.02, xmax=0.3):
  pts = [p for p in allv if abs(p.z - z) < half and abs(p.x) < xmax]
  return box(pts)

# ---- the wearable: imported, joined, thinned ---------------------------------------------------------------------
def load(item):
  it = ITEMS[item]
  new = objs_of(lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(src_dir, it['src'])))
  meshes = [o for o in new if o.type == 'MESH']
  bpy.ops.object.select_all(action='DESELECT')
  for o in meshes: o.select_set(True)
  bpy.context.view_layer.objects.active = meshes[0]
  if len(meshes) > 1: bpy.ops.object.join()
  g = bpy.context.view_layer.objects.active
  bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
  bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
  for o in new:
    if o != g and o.name in bpy.data.objects: bpy.data.objects.remove(o)
  g.name = item
  return g

def thin(g, tris):
  n = sum(len(p.vertices) - 2 for p in g.data.polygons)
  if n > tris:
    m = g.modifiers.new('thin', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = g; bpy.ops.object.modifier_apply(modifier='thin')
  print(' ', g.name, n, '->', sum(len(p.vertices) - 2 for p in g.data.polygons), 'triangles')

def pts_of(g): return [g.matrix_world @ v.co for v in g.data.vertices]
def move(g, fn):
  for v in g.data.vertices: v.co = fn(v.co)
  g.data.update()

def head_measure(pts, top):
  # width and depth across the skull, from the band 10-45% of the way down a head's height from its top
  hh = 0.23  # (a head's height, about; only the band's place hangs on it)
  band = [p for p in pts if top - 0.45 * hh < p.z < top - 0.1 * hh]
  mn, mx = box(band)
  return mn, mx

# ---- fitting, per kind ---------------------------------------------------------------------------------------
def fit_top(g):
  # Its length from the base of the neck to the hem (over the trousers' waistband); its width and depth at the
  # chest just under the arms, with room (a tank top hangs straight down from there).
  F = FIT['top']
  zn, zhem = bone_head['Neck'].z + F['neck'], bone_head['Hips'].z + F['hem']
  zc = bone_head['Spine1'].z + F['chest']  # (the chest, under the arms)
  bmn, bmx = slice_body(zc, xmax=0.24)
  W, D, cx, cy = bmx.x - bmn.x, bmx.y - bmn.y, (bmn.x + bmx.x) / 2, (bmn.y + bmx.y) / 2
  P = pts_of(g); mn, mx = box(P)
  sz = (zn - zhem) / (mx.z - mn.z)
  move(g, lambda c: Vector((c.x, c.y, zhem + (c.z - mn.z) * sz)))
  P = pts_of(g); band = [p for p in P if abs(p.z - zc) < 0.03]
  gmn, gmx = box(band)
  sx, sy = W * F['ease_w'] / (gmx.x - gmn.x), D * F['ease_d'] / (gmx.y - gmn.y)
  gcx, gcy = (gmn.x + gmx.x) / 2, (gmn.y + gmx.y) / 2
  move(g, lambda c: Vector((cx + (c.x - gcx) * sx, cy + (c.y - gcy) * sy, c.z)))
  print('   chest', round(W, 3), round(D, 3), 'garment', round(gmx.x - gmn.x, 3), round(gmx.y - gmn.y, 3), 'scale', round(sx, 2), round(sy, 2), round(sz, 2))

def fit_bottom(g):
  F = FIT['bottom']
  zh = bone_head['Hips'].z; zt = zh + F['waist']
  zb = min(bone_head['LeftFoot'].z, bone_head['RightFoot'].z) + F['cuff']
  bmn, bmx = slice_body(zh, xmax=0.35)
  W, D, cx, cy = bmx.x - bmn.x, bmx.y - bmn.y, (bmn.x + bmx.x) / 2, (bmn.y + bmx.y) / 2
  P = pts_of(g); mn, mx = box(P)
  sz = (zt - zb) / (mx.z - mn.z)
  move(g, lambda c: Vector((c.x, c.y, zb + (c.z - mn.z) * sz)))
  P = pts_of(g); band = [p for p in P if abs(p.z - zh) < 0.03]
  gmn, gmx = box(band)
  sx, sy = W * F['ease_w'] / (gmx.x - gmn.x), D * F['ease_d'] / (gmx.y - gmn.y)
  gcx, gcy = (gmn.x + gmx.x) / 2, (gmn.y + gmx.y) / 2
  move(g, lambda c: Vector((cx + (c.x - gcx) * sx, cy + (c.y - gcy) * sy, c.z)))
  # Each leg over the body's leg, height by height (below the crotch, blended in over 8 cm).
  crotch = bone_head['LeftUpLeg'].z - 0.07
  def centres(pts, side):
    bins = {}
    for p in pts:
      if (p.x > cx) != side or p.z > crotch: continue
      bins.setdefault(int(p.z / 0.03), []).append(p)
    return {k: (sum(p.x for p in v) / len(v), sum(p.y for p in v) / len(v)) for k, v in bins.items() if len(v) > 3}
  legs = [p for i, p in enumerate(bvs) if any(k in bone_of(i) for k in ('UpLeg', 'Leg', 'Foot'))]
  P = pts_of(g)
  for side in (True, False):
    bc, gc = centres(legs, side), centres(P, side)
    for v in g.data.vertices:
      c = v.co
      if (c.x > cx) != side or c.z > crotch + 0.08: continue
      k = int(c.z / 0.03)
      kb = min(bc, key=lambda q: abs(q - k)) if bc else None; kg = min(gc, key=lambda q: abs(q - k)) if gc else None
      if kb is None or kg is None: continue
      w = min(1, max(0, (crotch + 0.08 - c.z) / 0.08))
      c.x += (bc[kb][0] - gc[kg][0]) * w; c.y += (bc[kb][1] - gc[kg][1]) * w
  g.data.update()

def foot_frame(side):
  S = 'Left' if side else 'Right'
  f, t = bone_head[S + 'Foot'], bone_head[S + 'ToeBase']
  pts = [p for i, p in enumerate(bvs) if bone_of(i).startswith(S) and any(k in bone_of(i) for k in ('Foot', 'Toe'))]
  d = Vector((t.x - f.x, t.y - f.y, 0)).normalized()
  r = Vector((-d.y, d.x, 0))
  along = [(p - f).dot(d) for p in pts]; across = [(p - f).dot(r) for p in pts]
  return dict(o=f, d=d, r=r, back=min(along), front=max(along), mid=(min(across) + max(across)) / 2, w=max(across) - min(across), sole=min(p.z for p in pts))

def place_shoe(pts_idx, g, side, mirror=False):
  # pts_idx: the shoe's points (indices), its toe already along -Y, sole at its lowest
  F, ff = FIT['shoes'], foot_frame(side)
  V = g.data.vertices
  P = [V[i].co.copy() for i in pts_idx]
  if mirror: P = [Vector((-p.x, p.y, p.z)) for p in P]
  mn, mx = box(P)
  s = (ff['front'] - ff['back']) * F['len'] / (mx.y - mn.y)
  cxs = (mn.x + mx.x) / 2
  for i, p in zip(pts_idx, P):
    a = (mx.y - p.y) * s  # from the heel forward
    b = (p.x - cxs) * s
    q = ff['o'] + ff['d'] * (ff['back'] - F['heel'] + a) + ff['r'] * (ff['mid'] + b)
    q.z = ff['sole'] - F['sole'] + (p.z - mn.z) * s
    V[i].co = q

def fit_shoes(g, it):
  V = g.data.vertices
  if it.get('pair'):
    xs = sorted(v.co.x for v in V); mid = (xs[0] + xs[-1]) / 2
    a = [v.index for v in V if v.co.x > mid]; b = [v.index for v in V if v.co.x <= mid]
    # (the character's left foot is on +X here)
    place_shoe(a, g, True); place_shoe(b, g, False)
  else:
    tx, ty = it['toe']  # where its toe points: turned to -Y
    ang = math.atan2(-1, 0) - math.atan2(ty, tx)
    R = Matrix.Rotation(ang, 3, 'Z')
    for v in V: v.co = R @ v.co
    g.data.update()
    # a mirrored copy for the other foot
    bm = bmesh.new(); bm.from_mesh(g.data)
    n0 = len(bm.verts)
    res = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])
    newf = [e for e in res['geom'] if isinstance(e, bmesh.types.BMFace)]
    bmesh.ops.reverse_faces(bm, faces=newf)
    bm.to_mesh(g.data); bm.free(); g.data.update()
    V = g.data.vertices
    a = list(range(n0)); b = list(range(n0, len(V)))
    place_shoe(b, g, True, mirror=True); place_shoe(a, g, False)
    # (the copy's normals flip with the mirror)
  g.data.update()

def fit_hair(g, it, dummy=None):
  F = FIT['hair']
  head = [p for i, p in enumerate(bvs) if bone_of(i) in ('Head', 'HeadTop_End')]
  for o in bodies:
    if not o.name.startswith('Body'): head += B[o.name][0]
  top = max(p.z for p in head)
  hmn, hmx = head_measure(head, top)
  hcx, hcy = (hmn.x + hmx.x) / 2, (hmn.y + hmx.y) / 2
  P = pts_of(g); mn, mx = box(P)
  if dummy:  # (it came on a dummy head: that head's widest place, across its ears, onto the body's)
    bz, bw, bx, by = widest(head, 0.01)
    dz, dw, dx, dy = widest(dummy, 0.03)
    s = bw / dw * F['dummy']
    move(g, lambda c: Vector((bx + (c.x - dx) * s, by + (c.y - dy) * s, bz + (c.z - dz) * s)))
    print('   dummy head', round(dw, 3), 'body head', round(bw, 3), 'scale', round(s, 3))
    return
  s = (hmx.x - hmn.x) * F['width'] / (mx.x - mn.x)
  gcx, gcy = (mn.x + mx.x) / 2, (mn.y + mx.y) / 2
  move(g, lambda c: Vector((hcx + (c.x - gcx) * s, hcy + F['back'] + (c.y - gcy) * s, top + F['top'] + (c.z - mx.z) * s)))

# ---- a clean shell: the thick cloth and the shoes are layers within layers (lining, stitching, laces), which
# thinning alone cuts through each other; made again as one closed surface (voxels), thinned, and its colours
# baked from the original onto a new unwrap.
def remesh(g, voxel, tris, solid=0):
  src = g.copy(); src.data = g.data.copy(); bpy.context.scene.collection.objects.link(src)
  if solid:  # (hair: cards thinner than a voxel, given some thickness first or they'd fall apart into holes)
    m = g.modifiers.new('sol', 'SOLIDIFY'); m.thickness = solid; m.offset = 0
    bpy.context.view_layer.objects.active = g; bpy.ops.object.modifier_apply(modifier='sol')
  m = g.modifiers.new('vox', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = voxel; m.adaptivity = 0
  bpy.context.view_layer.objects.active = g; bpy.ops.object.modifier_apply(modifier='vox')
  thin(g, tris)
  # smooth shading, the unwrap and the bake
  for p in g.data.polygons: p.use_smooth = True
  tex = None
  for mat in src.data.materials:
    if mat and mat.use_nodes:
      for nd in mat.node_tree.nodes:
        if nd.type == 'TEX_IMAGE' and nd.image: tex = tex or nd.image
  bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
  while g.data.uv_layers: g.data.uv_layers.remove(g.data.uv_layers[0])
  g.data.uv_layers.new(name='UVMap')
  bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
  bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
  bpy.ops.object.mode_set(mode='OBJECT')
  size = 1024
  img = bpy.data.images.new(g.name + '_col', size, size)
  mat = bpy.data.materials.new(g.name); mat.use_nodes = True
  nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
  tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img
  nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
  bsdf.inputs['Roughness'].default_value = 0.8
  g.data.materials.clear(); g.data.materials.append(mat)
  nt.nodes.active = tn
  sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1; sc.cycles.device = 'CPU'
  sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = voxel * 2; sc.render.bake.max_ray_distance = voxel * 6
  sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.margin = 6
  bpy.ops.object.select_all(action='DESELECT'); src.select_set(True); g.select_set(True); bpy.context.view_layer.objects.active = g
  bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
  img.pack()
  bpy.data.objects.remove(src)

# The silver hair comes on a dummy face, neck and collar, one smooth piece with the hair (one material, no seam).
# In its own frame, looking out from the middle of the head (from a point on its upright axis, no higher than
# ear level): the first surface met that faces outwards is skin, everything past it is hair. Only where the
# dummy is: below ear level (the face's lower half, the neck: not the hair over the back of the head) and the
# face in front up to the brow; the collar goes whole. (The hair's cap over the crown is also a single
# outward surface, so it is left alone above the ears.)
def drop_dummy(g, ear=0.25, brow=0.22, collar=-0.5):
  from mathutils.bvhtree import BVHTree
  tree = BVHTree.FromObject(g, bpy.context.evaluated_depsgraph_get())
  vs = g.data.vertices
  band = [v.co for v in vs if 0.0 < v.co.z < 0.4]
  yc = (min(p.y for p in band) + max(p.y for p in band)) / 2
  kill = set()
  for v in vs:
    p = v.co
    if p.z < collar: kill.add(v.index); continue
    org = Vector((0, yc, min(p.z, ear))); d = p - org; L = d.length
    if L < 1e-4: kill.add(v.index); continue
    d /= L
    front = (p.y - yc) < -0.55 * L
    r = math.hypot(p.x, p.y - yc)  # (from the upright axis: the dummy's face and neck are close in, loose hair further out)
    if r > 0.48 or not (p.z < ear and (p.y < yc + 0.05 or r < 0.25) or p.z < ear + brow and front): continue
    if v.normal.dot(d) < 0.2: continue
    hit = tree.ray_cast(org, d, L + 0.05)
    if hit[0] is None or hit[3] > L - 0.002: kill.add(v.index)
  bm = bmesh.new(); bm.from_mesh(g.data); bm.verts.ensure_lookup_table()
  bmesh.ops.delete(bm, geom=[bm.verts[i] for i in kill], context='VERTS')
  dummy = [vs[i].co.copy() for i in kill if vs[i].co.z > ear - 0.3]  # (its head, above the chin: not the neck or collar)
  # (scraps of the dummy left over: small loose pieces)
  bm.faces.ensure_lookup_table(); seen, scraps = set(), []
  for f in bm.faces:
    if f.index in seen: continue
    st, part = [f], []; seen.add(f.index)
    while st:
      h = st.pop(); part.append(h)
      for e in h.edges:
        for j in e.link_faces:
          if j.index not in seen: seen.add(j.index); st.append(j)
    if len(part) < len(bm.faces) * 0.004: scraps += part
  bmesh.ops.delete(bm, geom=scraps, context='FACES')
  print('  scraps', len(scraps), 'faces')
  bm.to_mesh(g.data); bm.free(); g.data.update()
  print('  dummy dropped', len(kill), 'points')
  return dummy

# Where a head is widest (across the ears: its upright slices, 1 cm apart in its own units) and how wide.
def widest(pts, step):
  lo, hi = min(p.z for p in pts), max(p.z for p in pts)
  best = None
  z = lo
  while z < hi:
    sl = [p for p in pts if z <= p.z < z + step]
    if len(sl) > 40:  # (2% trimmed at each side: a stray point doesn't count)
      xs, ys = sorted(p.x for p in sl), sorted(p.y for p in sl); k = len(sl) // 50
      w = xs[-1 - k] - xs[k]
      if best is None or w > best[1]: best = (z + step / 2, w, (xs[k] + xs[-1 - k]) / 2, (ys[k] + ys[-1 - k]) / 2)
    z += step
  return best

# Hair: a thin cap of its own colour over the scalp it covers (the body's own head, lifted a little off it), so
# what shows between its locks is hair, not bare skin. Each point takes the colour (texture place) of the nearest
# hair; it all joins the hair's one mesh and material.
def add_cap(g, reach=0.06, lift=0.003):
  m = g.data; m.calc_loop_triangles()
  M = g.matrix_world
  tree = BVHTree.FromPolygons([M @ v.co for v in m.vertices], [p.vertices for p in m.polygons])
  uv = m.uv_layers.active.data if m.uv_layers.active else None
  zmin = bone_head['Neck'].z + 0.04
  verts, faces, uvs = [], [], []
  for o in bodies:
    vs, ns, tris, _ = B[o.name]
    on, idx = {}, {}
    for i, (p, n) in enumerate(zip(vs, ns)):
      on[i] = p.z > zmin and tree.ray_cast(p - n * 0.01, n, reach + 0.01)[0] is not None
    for t in tris:
      if not all(on[i] for i in t): continue
      f = []
      for i in t:
        if i not in idx:
          idx[i] = len(verts); q = vs[i] + ns[i] * lift; verts.append(q)
          fi = tree.find_nearest(q)[2]
          if uv is not None and fi is not None:
            pl = m.polygons[fi]; uvs.append(uv[pl.loop_start].uv.copy())
          else: uvs.append(None)
        f.append(idx[i])
      faces.append(f)
  if not faces: return
  cm = bpy.data.meshes.new('cap'); cm.from_pydata([M.inverted() @ v for v in verts], [], faces)
  if uv is not None:
    lay = cm.uv_layers.new(name=m.uv_layers.active.name)
    for poly in cm.polygons:
      for li in poly.loop_indices:
        u = uvs[cm.loops[li].vertex_index]
        if u is not None: lay.data[li].uv = u
  for mat in m.materials: cm.materials.append(mat)
  for poly in cm.polygons: poly.use_smooth = True
  cap = bpy.data.objects.new('cap', cm); bpy.context.scene.collection.objects.link(cap); cap.matrix_world = M
  bpy.ops.object.select_all(action='DESELECT'); cap.select_set(True); g.select_set(True); bpy.context.view_layer.objects.active = g
  bpy.ops.object.join()
  print('  cap', len(faces), 'triangles')

# A few rounds of smoothing (the shape kept: each point moves only part of the way to its neighbours' middle),
# so a lumpy rebuilt surface lies smooth before it's pushed out of the skin.
def smooth(g, n):
  m = g.modifiers.new('sm', 'SMOOTH'); m.factor = 0.5; m.iterations = n
  bpy.context.view_layer.objects.active = g; bpy.ops.object.modifier_apply(modifier='sm')

# ---- out of the skin, skinned, what it hides ------------------------------------------------------------------
def push_out(g, clear):
  moved = 0
  for v in g.data.vertices:
    p = g.matrix_world @ v.co
    loc, nor, idx, dist = body_tree.find_nearest(p)
    if loc is None: continue
    d = (p - loc)
    inside = d.dot(nor) < 0
    if inside or d.length < clear:
      v.co = loc + nor * clear; moved += 1
  g.data.update()
  print('  pushed out', moved, 'points')

# Trousers rebuilt as one surface can be joined between the thighs: a sheet that stretches from one leg to the
# other, or from the hips straight to a knee, when a leg comes up. Faces whose corners follow both legs, or the
# hips and a shin, are cut.
def cut_webs(g):
  names = [vg.name.replace('mixamorig1', '') for vg in g.vertex_groups]
  bm = bmesh.new(); bm.from_mesh(g.data)
  dl = bm.verts.layers.deform.active
  def part(v):
    d = v[dl]
    if not d: return 'C'
    n = names[max(d.items(), key=lambda kv: kv[1])[0]]
    side = 'L' if n.startswith('Left') else 'R' if n.startswith('Right') else 'C'
    return side + ('s' if n.endswith(('Leg', 'Foot')) and 'UpLeg' not in n else '')
  cut = []
  for f in bm.faces:
    ps = {part(v) for v in f.verts}
    sides = {p[0] for p in ps}
    if {'L', 'R'} <= sides or ('C' in ps and any(p.endswith('s') for p in ps)): cut.append(f)
  bmesh.ops.delete(bm, geom=cut, context='FACES')
  bm.to_mesh(g.data); bm.free(); g.data.update()
  print('  webs cut', len(cut), 'faces')

OK_BONES = {
  'top': r'^(Hips|Spine\d?|Neck|Left|Right)(Shoulder|Arm)?$|^(Left|Right)(Shoulder|Arm(Twist\d)?)$',
  'bottom': r'^(Hips|Spine|(Left|Right)(UpLeg(Twist\d)?|Leg|Foot))$',
  'shoes': r'^(Left|Right)(Foot|ToeBase|Leg)$',
}
def sm(e0, e1, x): t = min(1, max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)
# Spring bones' shares of a point (world m): what they take of its weight, by name.
def spring_share(kind, p):
  bh = bone_head
  if kind == 'hair' and 'HairFront' in bh:
    head, crown = bh['Head'], (bh['HairFront'] + bh['HairBack']) / 2
    r = p - crown; r.z *= 0.6; d = r.length
    k = sm(0.05, 0.12, d) * sm(-0.02, 0.03, p.z - head.z - 0.06)
    if k <= 0: return {}
    dirs = {}
    for n in ('HairFront', 'HairBack', 'HairLeft', 'HairRight'):
      o = bh[n] - crown; o.z = 0; o.normalize(); rr = Vector((r.x, r.y, 0)); rr.normalize()
      dirs[n] = max(0.0, rr.dot(o)) ** 2 + (0.25 if p.z > crown.z + 0.02 else 0)
    t = sum(dirs.values()) or 1
    return {n: 0.85 * k * v / t for n, v in dirs.items() if v > 0}
  if kind == 'top' and 'HemFront' in bh:
    hz = bh['HemFront'].z; mid = (bh['HemFront'].y + bh['HemBack'].y) / 2
    k = sm(hz + 0.1, hz - 0.03, p.z)
    if k <= 0: return {}
    f = sm(mid + 0.04, mid - 0.04, p.y)  # (front: -y)
    return {'HemFront': 0.6 * k * f, 'HemBack': 0.6 * k * (1 - f)}
  if kind == 'bottom' and 'LeftCuff' in bh:
    n = 'LeftCuff' if p.x > 0 else 'RightCuff'
    k = sm(bh[n].z + 0.1, bh[n].z - 0.03, p.z)
    return {n: 0.6 * k} if k > 0 else {}
  return {}

def skin(g, kind):
  bpy.context.view_layer.objects.active = g
  bpy.ops.object.select_all(action='DESELECT'); g.select_set(True)
  g.vertex_groups.clear()
  for a in [a.name for a in g.data.attributes if re.match(r'^_[JW]\d$', a.name)]: g.data.attributes.remove(g.data.attributes[a])
  if kind == 'hair':
    vg = g.vertex_groups.new(name='mixamorig1Head'); vg.add(range(len(g.data.vertices)), 1.0, 'REPLACE')
  else:
    m = g.modifiers.new('w', 'DATA_TRANSFER'); m.object = body
    m.use_vert_data = True; m.data_types_verts = {'VGROUP_WEIGHTS'}; m.vert_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.datalayout_transfer(modifier='w')
    bpy.ops.object.modifier_apply(modifier='w')
    bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    if kind == 'bottom': cut_webs(g)
  names = [vg.name for vg in g.vertex_groups]
  if kind == 'hair': names = ['mixamorig1Head']
  # Only the bones the kind of thing moves with: a top's hem near the crotch mustn't follow the thighs (it would
  # stretch between the legs in a crouch), trousers mustn't follow the arms. What's left, renormalized; a point
  # left with none goes on the hips (or its foot).
  ok = re.compile(OK_BONES[kind]) if kind in OK_BONES else None
  def fallback(v):
    if kind != 'shoes': return names.index('mixamorig1Hips') if 'mixamorig1Hips' in names else 0
    n = 'mixamorig1LeftFoot' if (g.matrix_world @ v.co).x > 0 else 'mixamorig1RightFoot'
    return names.index(n) if n in names else 0
  J = [[0.0] * len(g.data.vertices) for _ in range(4)]; W = [[0.0] * len(g.data.vertices) for _ in range(4)]
  springs = 0
  for v in g.data.vertices:
    gs = [x for x in v.groups if x.weight > 1e-4 and (ok is None or ok.search(names[x.group].replace('mixamorig1', '')))]
    ws = {x.group: x.weight for x in gs} or {fallback(v): 1.0}
    t = sum(ws.values()) or 1
    ws = {k: x / t for k, x in ws.items()}
    share = spring_share(kind, g.matrix_world @ v.co)
    if share:  # (the spring bones take their part of what the point follows)
      springs += 1
      tot = min(0.95, sum(share.values()))
      ws = {k: x * (1 - tot) for k, x in ws.items()}
      for n, x in share.items():
        n = 'mixamorig1' + n
        if n not in names: names.append(n)
        ws[names.index(n)] = ws.get(names.index(n), 0) + x * (tot / (sum(share.values()) or 1))
    top = sorted(ws.items(), key=lambda q: -q[1])[:4]; t = sum(x for _, x in top) or 1
    for k, (gi, x) in enumerate(top): J[k][v.index] = float(gi); W[k][v.index] = x / t
  if springs: print('  spring bones on', springs, 'points')
  for k in range(4):
    for nm, arr in ((f'_J{k}', J[k]), (f'_W{k}', W[k])):
      a = g.data.attributes.new(nm, 'FLOAT', 'POINT'); a.data.foreach_set('value', arr)
  g['bones'] = json.dumps(names)

def covered(g, reach):
  # the body's points with the wearable over them (along the skin's normal, within reach), less a ring at the edges
  m = g.data; m.calc_loop_triangles()
  tree = BVHTree.FromPolygons([g.matrix_world @ v.co for v in m.vertices], [t.vertices for t in m.loop_triangles])
  inv = body.matrix_world.inverted()
  bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
  # (the body's points apart per triangle: neighbours by place)
  key = lambda p: (round(p.x, 4), round(p.y, 4), round(p.z, 4))
  hit = {}
  for i, (p, n) in enumerate(zip(bvs, bns)):
    k = key(p)
    if k in hit: continue
    loc = tree.ray_cast(p - n * 0.03, n, reach + 0.03)[0]  # (from a little inside: a wearable dipping into the skin covers it too)
    hit[k] = loc is not None
  nb = {}
  for a, b, c in btris:
    for x, y in ((a, b), (b, c), (c, a)):
      kx, ky = key(bvs[x]), key(bvs[y]); nb.setdefault(kx, set()).add(ky); nb.setdefault(ky, set()).add(kx)
  keep = {k for k, h in hit.items() if h and all(hit.get(j, False) for j in nb.get(k, ()))}
  bm.free()
  # in the body mesh's own space (as the game's model has it: cm, Y up)
  out = []
  for k in keep:
    p = inv @ Vector(k)  # Blender's own local (Z up)
    out.append([round(p.x, 2), round(p.z, 2), round(-p.y, 2)])
  return out

# The body's shapes on the wearable: each point takes the offsets of the nearest bit of skin, less the further out it is.
def copy_shapes(g):
  out = {}
  for v in g.data.vertices:
    p = g.matrix_world @ v.co
    q, j, dist = shape_kd.find(p)
    f = sm(0.05, 0.01, dist)
    if f <= 0: continue
    src = shape_pts[j][1]
    for name, d in SHAPES.items():
      if src in d:
        dv = d[src] * f
        if dv.length > 2e-5: out.setdefault(name, []).append([[round(p.x, 5), round(p.z, 5), round(-p.y, 5)], [round(dv.x, 5), round(dv.z, 5), round(-dv.y, 5)]])
  print('  shapes', {k: len(v) for k, v in out.items()})
  return out

def export(g, item, extra):
  bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
  for mat in g.data.materials:
    if not mat or not mat.use_nodes: continue
    for nd in mat.node_tree.nodes:
      if nd.type == 'TEX_IMAGE' and nd.image and max(nd.image.size) > 1024:
        nd.image.scale(1024, 1024)
  bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, item + '.glb'), use_selection=True, export_attributes=True,
                            export_extras=True, export_skins=False, export_animations=False, export_image_format='JPEG',
                            export_apply=True, export_yup=True)
  with open(os.path.join(out_dir, item + '.json'), 'w') as f: json.dump(extra, f)

def reload(item):  # (fitted before: its out folder's glb)
  new = objs_of(lambda: bpy.ops.import_scene.gltf(filepath=os.path.join(out_dir, item + '.glb')))
  g = next(o for o in new if o.type == 'MESH')
  bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
  bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
  bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
  for o in new:
    if o != g and o.name in bpy.data.objects: bpy.data.objects.remove(o)
  g.name = item
  return g

for item in only:
  it = ITEMS[item]
  print(item)
  if RESKIN:
    g = reload(item)
    skin(g, it['kind'])
    old = json.load(open(os.path.join(out_dir, item + '.json')))
    export(g, item, dict(kind=it['kind'], hide=old.get('hide', []), bones=json.loads(g['bones']), shapes=copy_shapes(g)))
    bpy.data.objects.remove(g)
    continue
  g = load(item)
  dummy = drop_dummy(g) if it.get('dummy') else None
  if not it.get('remesh'): thin(g, it['tris'])
  if it['kind'] == 'top': fit_top(g)
  elif it['kind'] == 'bottom': fit_bottom(g)
  elif it['kind'] == 'shoes': fit_shoes(g, it)
  else: fit_hair(g, it, dummy)
  if it.get('remesh'): remesh(g, it['remesh'], it['tris'], it.get('solid', 0))
  if it.get('smooth'): smooth(g, it['smooth'])
  push_out(g, it['clear'])
  if it.get('cap'): add_cap(g)
  skin(g, it['kind'])
  hide = covered(g, it['cover']) if it.get('cover') else []
  print('  hides', len(hide), 'body points')
  export(g, item, dict(kind=it['kind'], hide=hide, bones=json.loads(g['bones']), shapes=copy_shapes(g)))
  bpy.data.objects.remove(g)
print('done')
