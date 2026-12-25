# Deepens the Rookie's rig (the bald body) in Blender (run with Blender's Python, e.g. the bpy module: pip install bpy):
#   python tools/rig-rookie.py raw/bald/bald-packed.glb raw/bald/bald-rig.json [raw/bald/bald-rig.blend]
# then node tools/apply-rig.mjs (writes it into the game model, keeping its textures and bones as they are).
# The Cyborg's is tools/rig-character.py; this one is made for a bare, muscular body with a painted face, and its
# clothes and hair come apart (tools/pack-wear.py skins them to the new bones). It adds, all named mixamorig1<Name>
# so every Mixamo clip still plays:
#  1. twist bones: two along each upper arm, forearm and thigh, the segment's skin weights shared out along it;
#  2. corrective shapes: elbows, knees, raised arms and bent hips (posed, then Blender's Corrective Smooth takes the
#     collapse out; turned back to rest space);
#  3. muscle shapes: the biceps (with the elbow), the forearms (with the grip), the chest (an arm across it, as when
#     aiming) and the calves (the toes pointed);
#  4. face: a jaw (the chin and lower lip), eyelids (new: a lid over each painted eye, folded away at rest, closed by
#     a shape: blink_L / blink_R) and the brows (brow_down: a frown, brow_up: raised). The eyes are painted on, so
#     there are no eye bones: nothing could turn them;
#  5. spring bones for what he wears: four tufts of hair, the front and back of a top's hem, each trouser cuff
#     (no skin of the body's: the wearables are weighted to them by tools/pack-wear.py);
#  6. end bones Mixamo's export left out (the top of the head, each fingertip, each toe's tip), and sockets (no
#     skin): a grip in each hand, the back, a holster on the right hip, the top of the head, a heel and a ball point
#     under each foot.
import bpy, sys, json, math
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform

args = [a for a in sys.argv[1:] if not a.startswith('-')]
SRC, OUT = args[0], args[1]
BLEND = args[2] if len(args) > 2 else None
P = 'mixamorig1'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.vertex_groups: bpy.data.objects.remove(o)
arm = bpy.data.objects['Armature']
body, face = bpy.data.objects['Body'], bpy.data.objects['Face']
bones = arm.data.bones
def head(n): return np.array(bones[P + n].head_local)  # armature space (cm, Z up, the character facing -Y)
def smooth(e0, e1, x): t = min(1, max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)

def weights(o):
    names = {g.index: g.name for g in o.vertex_groups}
    co = np.array([v.co for v in o.data.vertices])
    w = [{names[g.group]: g.weight for g in v.groups if g.weight > 1e-4} for v in o.data.vertices]
    return co, w
bco, bw = weights(body); fco, fw = weights(face)
allco = np.vstack([bco, fco]); allw = bw + fw
def strongest(ws): return max(ws.items(), key=lambda q: q[1])[0] if ws else ''

# ---- the painted face, read off its texture (sampled straight on from the front) ---------------------------------
me = face.data; me.calc_loop_triangles()
img = [n for n in face.active_material.node_tree.nodes if n.type == 'TEX_IMAGE'][0].image
IW, IH = img.size; px = np.empty(IW * IH * 4, np.float32); img.pixels.foreach_get(px); px = px.reshape(IH, IW, 4)
fverts = [v.co.copy() for v in me.vertices]; ftris = [tuple(t.vertices) for t in me.loop_triangles]
uvl = me.uv_layers.active.data
ftuv = [[Vector((*uvl[l].uv, 0)) for l in t.loops] for t in me.loop_triangles]
fbvh = BVHTree.FromPolygons(fverts, ftris)
def surf(x, z):  # the face's surface straight in front at (x, z): (point, normal, uv) or None
    hit = fbvh.ray_cast(Vector((x, -40, z)), Vector((0, 1, 0)))
    if hit[0] is None: return None
    loc, nrm, i, _ = hit; t = ftris[i]
    uv = barycentric_transform(loc, fverts[t[0]], fverts[t[1]], fverts[t[2]], *ftuv[i])
    return np.array(loc), np.array(nrm), (uv.x, uv.y)
def colour(uv): return px[int((uv[1] % 1) * IH) % IH, int((uv[0] % 1) * IW) % IW, :3]
STEP = 0.1
xs = np.arange(-8, 8, STEP); zs = np.arange(158, 178, STEP)
white = np.zeros((len(zs), len(xs)), bool); dark = np.zeros_like(white)
for j, z in enumerate(zs):
    for i, x in enumerate(xs):
        s = surf(x, z)
        if not s: continue
        c = colour(s[2])
        white[j, i] = c.min() > 0.6 and c.max() - c.min() < 0.2
        dark[j, i] = c.max() < 0.22
EYES = {}
for side, sx in (('L', 1), ('R', -1)):
    cols = [i for i in range(len(xs)) if xs[i] * sx > 0.5 and white[:, i].any()]
    top, bot = {}, {}
    for i in cols:
        r = np.nonzero(white[:, i])[0]
        top[i], bot[i] = zs[r.max()], zs[r.min()]
    i0, i1 = min(cols), max(cols)
    EYES[side] = dict(x0=xs[i0], x1=xs[i1], top=top, bot=bot, xs=xs, zt=max(top.values()), zb=min(bot.values()))
    print('eye', side, 'x', round(xs[i0], 2), round(xs[i1], 2), 'z', round(EYES[side]['zb'], 2), round(EYES[side]['zt'], 2))
def eye_edge(e, x, which):  # the eye's top or bottom edge at x (the corners: closed to the middle)
    i = int(round((x - xs[0]) / STEP)); d = e[which]
    if i in d: return d[i]
    near = min(d, key=lambda k: abs(k - i)); mid = (e['top'][near] + e['bot'][near]) / 2
    return mid
BROWS = {}
for side, sx in (('L', 1), ('R', -1)):
    e = EYES[side]
    m = [(xs[i], zs[j]) for j in range(len(zs)) for i in range(len(xs)) if dark[j, i] and xs[i] * sx > 0.3 and e['zt'] < zs[j] < e['zt'] + 4.0]
    m = np.array(m)
    BROWS[side] = dict(x0=m[:, 0].min(), x1=m[:, 0].max(), z0=m[:, 1].min(), z1=m[:, 1].max())
    print('brow', side, {k: round(float(v), 2) for k, v in BROWS[side].items()})
# the mouth: the darkest row of the lips under the nose
mouth_rows = [(np.mean([colour(s[2]).sum() for x in np.arange(-1.5, 1.6, 0.25) if (s := surf(x, z))]), z) for z in np.arange(158.5, 163.5, 0.1)]
ZM = min(mouth_rows)[1]
print('mouth line', round(ZM, 2))

# ---- the new bones: (name, parent, position) ------------------------------------------------------------
TWIST = {  # segment: (child joint, [(bone, t along the segment)], where the segment bone itself sits)
    'LeftArm': ('LeftForeArm', [('LeftArmTwist1', 0.2), ('LeftArmTwist2', 0.55)], 0.9),
    'RightArm': ('RightForeArm', [('RightArmTwist1', 0.2), ('RightArmTwist2', 0.55)], 0.9),
    'LeftForeArm': ('LeftHand', [('LeftForeArmTwist1', 0.5), ('LeftForeArmTwist2', 0.85)], 0.12),
    'RightForeArm': ('RightHand', [('RightForeArmTwist1', 0.5), ('RightForeArmTwist2', 0.85)], 0.12),
    'LeftUpLeg': ('LeftLeg', [('LeftUpLegTwist1', 0.2), ('LeftUpLegTwist2', 0.55)], 0.9),
    'RightUpLeg': ('RightLeg', [('RightUpLegTwist1', 0.2), ('RightUpLegTwist2', 0.55)], 0.9),
}
new = []  # (name, parent, pos)
for seg, (child, tw, _) in TWIST.items():
    a, b = head(seg), head(child)
    for n, t in tw: new.append((n, seg, a + (b - a) * t))
hd = head('Head')
top = np.array([0, hd[1], fco[:, 2].max()])
new.append(('HeadTop_End', 'Head', top))
# fingertips and toe tips: the farthest point along the last joint that follows it
def tip(bone, along):
    pts = np.array([allco[i] for i, ws in enumerate(allw) if strongest(ws) == P + bone])
    d = along / np.linalg.norm(along)
    return pts[np.argmax(pts @ d)] if len(pts) else None
for s in ('Left', 'Right'):
    for f in ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky'):
        h2, h3 = head(f'{s}Hand{f}2'), head(f'{s}Hand{f}3')
        p = tip(f'{s}Hand{f}3', h3 - h2)
        if p is not None:  # (on the finger's line, as far out as its tip)
            d = (h3 - h2) / np.linalg.norm(h3 - h2)
            new.append((f'{s}Hand{f}4', f'{s}Hand{f}3', h3 + d * max(0.5, float((p - h3) @ d))))
    t = tip(s + 'ToeBase', np.array([0, -1.0, 0]))
    new.append((s + 'Toe_End', s + 'ToeBase', np.array([head(s + 'ToeBase')[0], t[1], head(s + 'ToeBase')[2]])))
HAIR = {'HairFront': (0, -1), 'HairBack': (0, 1), 'HairLeft': (1, 0), 'HairRight': (-1, 0)}  # (x, y) out from the crown
CROWN = hd + (top - hd) * 0.72
for n, (x, y) in HAIR.items(): new.append((n, 'Head', CROWN + np.array([x, y, 0]) * 6.5))
JAW_AT = np.array([0, 1.0, ZM + 2.5])
new += [('Jaw', 'Head', JAW_AT), ('JawEnd', 'Jaw', np.array([0, fco[:, 1].min() + 1.5, fco[:, 2].min() + 1.0]))]
# cloth springs: the hem's front and back (on the lower spine), each trouser cuff (on the shin)
sp = head('Spine')
front_y = min(p[1] for p in bco if abs(p[0]) < 3 and abs(p[2] - (sp[2] - 6)) < 2)
back_y = max(p[1] for p in bco if abs(p[0]) < 3 and abs(p[2] - (sp[2] - 6)) < 2)
CLOTH = {'HemFront': ('Spine', np.array([0, front_y - 1.5, sp[2] - 6])), 'HemBack': ('Spine', np.array([0, back_y + 1.5, sp[2] - 6]))}
for s in ('Left', 'Right'):
    f = head(s + 'Foot'); CLOTH[s + 'Cuff'] = (s + 'Leg', f + np.array([0, 0, 7.0]))
for n, (par, pos) in CLOTH.items(): new.append((n, par, pos))
for s, sx in (('Left', 1), ('Right', -1)):
    h, m = head(s + 'Hand'), head(s + 'HandMiddle1')
    new.append((s + 'HandGrip', s + 'Hand', h + (m - h) * 0.55 + np.array([0, 0, -2.5])))
    f, toe = head(s + 'Foot'), head(s + 'ToeBase')
    new += [(s + 'Heel', s + 'Foot', np.array([f[0], f[1] + 4.0, 0.0])), (s + 'Ball', s + 'Foot', np.array([toe[0], toe[1], 0.0]))]
back = max(p[1] for p in bco if abs(p[0]) < 4 and abs(p[2] - head('Spine2')[2]) < 3)
hipx = min(p[0] for p in bco if abs(p[2] - (head('Hips')[2] - 6)) < 2 and abs(p[1]) < 4)
new += [('BackSocket', 'Spine2', np.array([0, back + 4.0, head('Spine2')[2] + 2.0])),
        ('HipHolster', 'Hips', np.array([hipx - 2.0, head('Hips')[1] + 2.0, head('Hips')[2] - 6.0])),
        ('HelmetSocket', 'Head', top + np.array([0, -1.0, 0]))]

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for n, par, pos in new:
    pb = eb[P + par]
    b = eb.new(P + n)
    b.head = Vector(pos); b.tail = Vector(pos) + (pb.tail - pb.head).normalized() * 3.0; b.roll = pb.roll
    b.parent = pb; b.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')

# ---- skin weights -----------------------------------------------------------------------------------------------
def hat(t, nodes):
    nodes = sorted(nodes, key=lambda q: q[1])
    if t <= nodes[0][1]: return {nodes[0][0]: 1.0}
    if t >= nodes[-1][1]: return {nodes[-1][0]: 1.0}
    for (n0, t0), (n1, t1) in zip(nodes, nodes[1:]):
        if t0 <= t <= t1: k = (t - t0) / (t1 - t0); return {n0: 1 - k, n1: k}
def twist(co, w):
    for seg, (child, tw, own) in TWIST.items():
        a, b = head(seg), head(child); d = b - a; L2 = d @ d
        nodes = [(P + seg, own)] + [(P + n, t) for n, t in tw]
        for i, ws in enumerate(w):
            x = ws.pop(P + seg, 0)
            if not x: continue
            t = float((co[i] - a) @ d / L2)
            for n, s in hat(t, nodes).items(): ws[n] = ws.get(n, 0) + x * s
twist(bco, bw)
# the jaw: the chin and the lower lip, in front of and below the mouth's line, fading towards the ears
def jaw(co, w):
    for i, ws in enumerate(w):
        c = co[i]
        k = smooth(hd[1] - 2.5, hd[1] - 6.0, c[1]) * smooth(ZM + 0.5, ZM - 0.5, c[2]) * smooth(hd[2] - 6.0, hd[2] - 2.5, c[2]) * smooth(7.0, 4.5, abs(c[0]))
        h0 = ws.get(P + 'Head', 0)
        if k > 0 and h0 > 0: ws[P + 'Head'] = h0 * (1 - k); ws[P + 'Jaw'] = ws.get(P + 'Jaw', 0) + h0 * k
jaw(bco, bw); jaw(fco, fw)

def top4(ws):
    it = sorted(ws.items(), key=lambda q: -q[1])[:4]; s = sum(v for _, v in it) or 1
    return [(n, v / s) for n, v in it if v / s > 1e-3]

# ---- a welded copy of the body (the shapes need its faces joined, and its normals) ---------------------------------
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.duplicate()
weld = bpy.context.active_object; weld.name = 'weld'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.01); bpy.ops.object.mode_set(mode='OBJECT')
wco = np.array([v.co for v in weld.data.vertices]); wno = np.array([v.normal for v in weld.data.vertices])
key = lambda c: tuple(np.round(c, 2))
from mathutils.kdtree import KDTree
kd = KDTree(len(wco))
for i, c in enumerate(wco): kd.insert(Vector(c), i)
kd.balance()
def weld_of(c): return kd.find(Vector(c))[1]
wnames = {g.index: g.name for g in weld.vertex_groups}
wws = [{wnames[g.group]: g.weight for g in v.groups} for v in weld.data.vertices]
for i, ws in enumerate(wws):  # (the welded copy weighted as the body now is: the twist shares)
    j = int(np.argmin(np.abs(bco - wco[i]).sum(1)))
    wws[i] = dict(bw[j])

# ---- corrective shapes -------------------------------------------------------------------------------------------
CORR = [  # name, bone, axis (armature space), degrees, region bone, radius (cm)
    ('elbow_L', 'LeftForeArm', (0, 0, -1), 125, 'LeftForeArm', 9), ('elbow_R', 'RightForeArm', (0, 0, 1), 125, 'RightForeArm', 9),
    ('knee_L', 'LeftLeg', (1, 0, 0), 125, 'LeftLeg', 11), ('knee_R', 'RightLeg', (1, 0, 0), 125, 'RightLeg', 11),
    ('armUp_L', 'LeftArm', (0, -1, 0), 85, 'LeftArm', 13), ('armUp_R', 'RightArm', (0, 1, 0), 85, 'RightArm', 13),
    ('hip_L', 'LeftUpLeg', (-1, 0, 0), 95, 'LeftUpLeg', 14), ('hip_R', 'RightUpLeg', (-1, 0, 0), 95, 'RightUpLeg', 14),
]
amod = [m for m in weld.modifiers if m.type == 'ARMATURE'][0]
for g0 in list(weld.vertex_groups): weld.vertex_groups.remove(g0)
groups = {}
for i, ws in enumerate(wws):
    for n, v in top4(ws):
        if n not in groups: groups[n] = weld.vertex_groups.new(name=n)
        groups[n].add([i], v, 'REPLACE')
reg = weld.vertex_groups.new(name='cs_region')
cs = weld.modifiers.new('cs', 'CORRECTIVE_SMOOTH')
cs.rest_source = 'ORCO'; cs.smooth_type = 'LENGTH_WEIGHTED'; cs.iterations = 12; cs.factor = 0.5; cs.vertex_group = 'cs_region'; cs.use_pin_boundary = False
dg = bpy.context.evaluated_depsgraph_get()
def evaluated(use_cs):
    cs.show_viewport = use_cs; dg.update()
    e = weld.evaluated_get(dg); m = e.to_mesh(); out = np.array([v.co for v in m.vertices]); e.to_mesh_clear(); return out
shapes = {}
for name, bn, axis, deg, rb, rad in CORR:
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    pb = arm.pose.bones[P + bn]; h = Vector(pb.head)
    R = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, Vector(axis)) @ Matrix.Translation(-h)
    pb.matrix = R @ pb.matrix
    bpy.context.view_layer.update()
    j = head(rb)
    for i in range(len(wco)): reg.add([i], smooth(rad * 1.6, rad * 0.6, float(np.linalg.norm(wco[i] - j))), 'REPLACE')
    p0, p1 = evaluated(False), evaluated(True)
    S = {b.name: np.array(arm.pose.bones[b.name].matrix @ b.matrix_local.inverted()) for b in bones}
    delta = {}
    for i in range(len(wco)):
        d = p1[i] - p0[i]
        if np.linalg.norm(d) < 0.02: continue
        M = sum(S[n][:3, :3] * v for n, v in wws[i].items() if n in S)
        v = np.linalg.solve(M, d); n = np.linalg.norm(v)
        if n > rad * 0.3: v *= rad * 0.3 / n
        delta[key(wco[i])] = v
    shapes[name] = delta
    print(name, len(delta), 'points moved, most', round(max((np.linalg.norm(v) for v in delta.values()), default=0), 2), 'cm')
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
cs.show_viewport = False

# ---- muscle shapes (rest space: out along the skin's normal) -------------------------------------------------------
def seg_bulge(seg, child, t0, tpk, t1, direction, power, amp, bones_ok):
    a, b = head(seg), head(child); d = b - a; L2 = d @ d; ax = d / np.sqrt(L2)
    dirn = np.array(direction, float); dirn = dirn - ax * (dirn @ ax); dirn /= np.linalg.norm(dirn) or 1
    out = {}
    for i in range(len(wco)):
        if not any(n.replace(P, '').startswith(bones_ok) for n, v in wws[i].items() if v > 0.3): continue
        t = float((wco[i] - a) @ d / L2)
        if not (t0 < t < t1): continue
        along = smooth(t0, tpk, t) if t < tpk else smooth(t1, tpk, t)
        r = wco[i] - a - ax * (t * np.sqrt(L2)); r /= np.linalg.norm(r) or 1
        k = along * (max(0.0, float(r @ dirn)) ** power if power else 1.0)
        if k > 0.02: out[key(wco[i])] = wno[i] * amp * k
    return out
def blob_bulge(centre, radii, facing, amp, bones_ok):
    out = {}
    for i in range(len(wco)):
        if not any(n.replace(P, '').startswith(bones_ok) for n, v in wws[i].items() if v > 0.2): continue
        q = (wco[i] - centre) / radii; d2 = float(q @ q)
        if d2 >= 1: continue
        k = smooth(1.0, 0.15, d2) * smooth(0.2, 0.6, float(wno[i] @ facing))
        if k > 0.02: out[key(wco[i])] = wno[i] * amp * k
    return out
for s, S_, sx in (('L', 'Left', 1), ('R', 'Right', -1)):
    # the biceps face forward in the T-pose (palms down); the forearm's flexors and extensors all round, near the
    # elbow; the calf behind the shin, high up
    shapes['bicep_' + s] = seg_bulge(S_ + 'Arm', S_ + 'ForeArm', 0.25, 0.58, 0.9, (0, -1, 0.35), 1.5, 1.0, (S_ + 'Arm',))
    shapes['forearm_' + s] = seg_bulge(S_ + 'ForeArm', S_ + 'Hand', 0.02, 0.25, 0.65, (0, 0, 1), 0, 0.45, (S_ + 'ForeArm',))
    shapes['calf_' + s] = seg_bulge(S_ + 'Leg', S_ + 'Foot', 0.08, 0.3, 0.6, (0, 1, 0), 1.2, 0.8, (S_ + 'Leg',))
    sp2 = head('Spine2')  # (the chest muscle: round its most forward point)
    m = [c for c in wco if 4 < c[0] * sx < 13 and sp2[2] - 16 < c[2] < sp2[2] + 4]
    pk = min(m, key=lambda c: c[1])
    shapes['pec_' + s] = blob_bulge(pk + np.array([0, 3.0, 0.5]), np.array([6.0, 5.0, 5.5]), np.array([0, -1.0, 0]), 0.7, ('Spine', S_ + 'Shoulder'))
    print('pec', s, pk.round(1))
for n in ('bicep_L', 'forearm_L', 'calf_L', 'pec_L'): print(n, len(shapes[n]), 'points')

# ---- the brows (the face mesh's own points) ------------------------------------------------------------------------
fno = np.array([v.normal for v in face.data.vertices])
def brow_shape(dz, inward):
    out = {}
    for side, sx in (('L', 1), ('R', -1)):
        br = BROWS[side]; cx, cz = (br['x0'] + br['x1']) / 2, (br['z0'] + br['z1']) / 2
        rx, rz = (br['x1'] - br['x0']) / 2 + 1.2, (br['z1'] - br['z0']) / 2 + 1.0
        for i, c in enumerate(fco):
            if c[1] > hd[1] - 4 or c[0] * sx < 0: continue
            q = ((c[0] - cx) / rx) ** 2 + ((c[2] - cz) / rz) ** 2
            if q >= 1: continue
            k = smooth(1.0, 0.25, q)
            inner = smooth(br['x1'] if sx < 0 else br['x0'], cx, c[0])  # (the inner end moves most in a frown)
            mv = np.array([-sx * inward * (1 - inner * 0.5), -0.15 * abs(dz), dz]) * k
            out[key(c)] = mv
    return out
shapes['brow_down'] = brow_shape(-0.5, 0.25)
shapes['brow_up'] = brow_shape(0.6, -0.05)
print('brows', len(shapes['brow_down']), 'points')

# ---- eyelids: a lid over each painted eye (closed shape), folded flat along the eye's top edge at rest --------------
COLS, ROWS = 11, 6
lids = {'pos': [], 'closed': [], 'nrm': [], 'uv': [], 'side': [], 'idx': []}
for side in ('L', 'R'):
    e = EYES[side]; base = len(lids['pos'])
    x0, x1 = e['x0'] - 0.25, e['x1'] + 0.25; xm = (e['x0'] + e['x1']) / 2
    # its picture: one patch of the shaded skin round the eye, and the dark rim over the eye for the lashes' line (the face's
    # texture is in pieces: points side by side can be far apart on it, so each lid takes just these two)
    skin_uv = surf(xm, e['zt'] + 0.45)[2]  # (the dark shading over the eye: as the painted sockets are)
    rim_uv = surf(xm, e['zt'] + 0.12)[2]
    grid = []
    for ci in range(COLS):
        x = x0 + (x1 - x0) * ci / (COLS - 1)
        zt, zb = eye_edge(e, x, 'top') + 0.18, eye_edge(e, x, 'bot') - 0.25
        s_top = surf(x, zt)
        col = []
        for rj in range(ROWS):
            z = zt - (zt - zb) * rj / (ROWS - 1)
            col.append(((surf(x, z) or s_top), s_top))
        grid.append(col)
    # the closed lid's depth smoothed (the face under it is coarse), never further in than the skin
    Y = np.array([[c[0][0][1] for c in col] for col in grid]); Y0 = Y.copy()
    for _ in range(4):
        Yp = np.pad(Y, 1, mode='edge'); Y = np.minimum(Y0, (Yp[:-2, 1:-1] + Yp[2:, 1:-1] + Yp[1:-1, :-2] + Yp[1:-1, 2:] + Y * 2) / 6)
    nav = np.mean([s_[1] for col in grid for s_, _ in col], 0); nav /= np.linalg.norm(nav)  # (one normal: evenly lit)
    for ci, col in enumerate(grid):
        for rj, (s_, s_top) in enumerate(col):
            p = s_[0].copy(); p[1] = Y[ci, rj] - 0.15
            q = s_top[0].copy(); q[1] = Y[ci, 0] - 0.15
            lids['pos'].append(q); lids['closed'].append(p); lids['nrm'].append(nav)
            lids['uv'].append(rim_uv if rj == ROWS - 1 else skin_uv); lids['side'].append(side)
    for ci in range(COLS - 1):
        for rj in range(ROWS - 1):
            a = base + ci * ROWS + rj; b = a + ROWS
            lids['idx'] += [a, a + 1, b, b, a + 1, b + 1]
print('lids', len(lids['pos']), 'points')

# ---- out: in the glTF model's own space (Y up, cm, as its mesh data) ---------------------------------------------
g = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
pts = {}
for co, w in ((bco, bw), (fco, fw)):
    for i in range(len(co)): pts[key(co[i])] = top4(w[i])
out = {
    'bones': [{'name': P + n, 'parent': P + par, 'pos': g(pos)} for n, par, pos in new],
    'twist': {P + seg: {'child': P + child, 'bones': [P + n for n, _ in tw]} for seg, (child, tw, _) in TWIST.items()},
    'hair': [P + n for n in HAIR],
    'cloth': [P + n for n in CLOTH],
    'weights': [[g(k), [[n, round(float(v), 4)] for n, v in w]] for k, w in pts.items()],
    'shapes': {n: [[g(k), g(v)] for k, v in d.items()] for n, d in shapes.items()},
    'corrective': [{'name': n, 'bone': P + b, 'axis': g(a), 'deg': d} for n, b, a, d, _, _ in CORR],
    'muscle': ['bicep_L', 'bicep_R', 'forearm_L', 'forearm_R', 'pec_L', 'pec_R', 'calf_L', 'calf_R'],
    'face': ['brow_down', 'brow_up', 'blink_L', 'blink_R'],
    'lids': {'pos': [g(p) for p in lids['pos']], 'closed': [g(c - p) for c, p in zip(lids['closed'], lids['pos'])], 'nrm': [g(n) for n in lids['nrm']],
             'uv': [[round(u, 5), round(1 - v, 5)] for u, v in lids['uv']], 'side': lids['side'], 'idx': lids['idx'], 'bone': P + 'Head'},
}
json.dump(out, open(OUT, 'w'))
print('wrote', OUT, len(out['bones']), 'bones', len(out['weights']), 'points', {n: len(v) for n, v in out['shapes'].items()})

if BLEND:  # (the rig to open in Blender: weights and shapes on the body and face)
    bpy.data.objects.remove(weld)
    for o, co, w in ((body, bco, bw), (face, fco, fw)):
        for g0 in list(o.vertex_groups): o.vertex_groups.remove(g0)
        groups = {}
        for i in range(len(co)):
            for n, v in top4(w[i]):
                if n not in groups: groups[n] = o.vertex_groups.new(name=n)
                groups[n].add([i], v, 'REPLACE')
        o.shape_key_add(name='Basis')
        for n, d in shapes.items():
            sk = o.shape_key_add(name=n)
            for i in range(len(co)):
                v = d.get(key(co[i]))
                if v is not None: sk.data[i].co = Vector(co[i] + v)
    bpy.ops.wm.save_as_mainfile(filepath=BLEND)
    print('saved', BLEND)
