# Deepens the Cyborg's rig in Blender (run with Blender's Python, e.g. the bpy module: pip install bpy):
#   python tools/rig-character.py raw/char/cyborg-base.glb raw/char/cyborg-rig.json [raw/char/cyborg-rig.blend]
# then node tools/apply-rig.mjs (writes the rig into the game model, keeping its textures and bones as they are).
# What it adds (RIG below; all new bones are named mixamorig1<Name>, so every Mixamo clip still plays):
#  1. twist bones: two along each upper arm, forearm and thigh, the segment's skin weights shared out along it
#     (the game turns them by part of the wrist's / shoulder's / hip's twist: no more pinched wrists);
#  2. corrective shapes: elbows, knees, raised arms and bent hips, each made by posing the joint and letting
#     Blender's Corrective Smooth (delta mush) take out the collapse, turned back into rest space (the game blends
#     them in by the joint's angle);
#  3. spring bones: four tufts of the hair (the game swings them);
#  4. face: a jaw (the chin and mouth area) and two eye bones (this model has painted-on features: no eye shapes);
#  5. sockets (no skin): a grip in each hand, the back, a holster on the right hip, the top of the helmet;
#  6. feet: a heel and a ball point under each foot (for planting the feet).
import bpy, sys, json, math
import numpy as np
from mathutils import Matrix, Vector

args = [a for a in sys.argv[1:] if not a.startswith('-')]
SRC, OUT = args[0], args[1]
BLEND = args[2] if len(args) > 2 else None
P = 'mixamorig1'

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and not o.vertex_groups: bpy.data.objects.remove(o)
arm = bpy.data.objects['Armature']
body, hair = bpy.data.objects['Body'], bpy.data.objects['Face']
bones = arm.data.bones
def head(n): return np.array(bones[P + n].head_local)  # armature space (cm, Z up, the character facing -Y)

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
hd, top = head('Head'), head('HeadTop_End')
HAIR = {'HairFront': (0, -1), 'HairBack': (0, 1), 'HairLeft': (1, 0), 'HairRight': (-1, 0)}  # (x, y) out from the crown
CROWN = hd + (top - hd) * 0.72
for n, (x, y) in HAIR.items(): new.append((n, 'Head', CROWN + np.array([x, y, 0]) * 6.5))
new += [('Jaw', 'Head', hd + np.array([0, -1.0, 5.2])), ('JawEnd', 'Jaw', hd + np.array([0, -9.5, 1.0])),
        ('LeftEye', 'Head', hd + np.array([3.2, -9.0, 9.0])), ('RightEye', 'Head', hd + np.array([-3.2, -9.0, 9.0]))]
for s, sx in (('Left', 1), ('Right', -1)):
    h, m = head(s + 'Hand'), head(s + 'HandMiddle1')
    new.append((s + 'HandGrip', s + 'Hand', h + (m - h) * 0.55 + np.array([0, 0, -2.5])))
    f, toe = head(s + 'Foot'), head(s + 'ToeBase')
    new += [(s + 'Heel', s + 'Foot', np.array([f[0], f[1] + 4.0, 0.0])), (s + 'Ball', s + 'Foot', np.array([toe[0], toe[1], 0.0]))]
new += [('BackSocket', 'Spine2', head('Spine2') + np.array([0, 16.0, 2.0])), ('HipHolster', 'Hips', head('Hips') + np.array([-17.0, 2.0, -6.0])),
        ('HelmetSocket', 'Head', top + np.array([0, -1.0, 0]))]

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='EDIT')
eb = arm.data.edit_bones
for n, par, pos in new:
    pb = eb[P + par]
    b = eb.new(P + n)
    b.head = Vector(pos); b.tail = Vector(pos) + (pb.tail - pb.head).normalized() * 3.0; b.roll = pb.roll  # (turned as its parent: its twist axis is the segment's)
    b.parent = pb; b.use_deform = True
bpy.ops.object.mode_set(mode='OBJECT')

# ---- skin weights, per point (a flat-shaded mesh: each corner is its own vertex; same place, same weights) -------
def weights(o):
    names = {g.index: g.name for g in o.vertex_groups}
    co = np.array([v.co for v in o.data.vertices])
    w = [{names[g.group]: g.weight for g in v.groups if g.weight > 1e-4} for v in o.data.vertices]
    return co, w
bco, bw = weights(body); hco, hw = weights(hair)

def hat(t, nodes):  # nodes: [(bone, t0)] sorted: piecewise-linear shares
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
twist(bco, bw); twist(hco, hw)

def smooth(e0, e1, x): t = min(1, max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t)
# the hair's tufts: past the scalp, more so the further out, shared by direction between the four
for i, ws in enumerate(hw):
    r = hco[i] - CROWN; r[2] *= 0.6; d = np.linalg.norm(r)
    k = smooth(6.0, 13.0, d) * smooth(-3.0, 3.0, hco[i][2] - hd[2] - 6.0)
    if k <= 0: continue
    dirs = {n: max(0.0, (r[0] * x + r[1] * y) / (np.hypot(r[0], r[1]) + 1e-6)) ** 2 for n, (x, y) in HAIR.items()}
    if hco[i][2] > CROWN[2] + 2: dirs = {n: v + 0.25 for n, v in dirs.items()}  # (the top: all four a little)
    tot = sum(dirs.values()) or 1
    head_w = ws.get(P + 'Head', 0); take = head_w * k * 0.85
    if take <= 0: continue
    ws[P + 'Head'] = head_w - take
    for n, v in dirs.items(): ws[P + n] = ws.get(P + n, 0) + take * v / tot
# the jaw: the chin and the mouth, in front of and below the ears
for i, ws in enumerate(bw):
    c = bco[i] - hd
    k = smooth(-3.0, -7.5, c[1]) * smooth(9.0, 4.0, c[2]) * smooth(-2.0, 1.0, c[2]) * smooth(7.0, 4.5, abs(c[0]))
    hw0 = ws.get(P + 'Head', 0)
    if k > 0 and hw0 > 0: ws[P + 'Head'] = hw0 * (1 - k); ws[P + 'Jaw'] = ws.get(P + 'Jaw', 0) + hw0 * k

def top4(ws):
    it = sorted(ws.items(), key=lambda q: -q[1])[:4]; s = sum(v for _, v in it) or 1
    return [(n, v / s) for n, v in it if v / s > 1e-3]

# ---- corrective shapes ------------------------------------------------------------------------------------------
# Each: the joint posed (a turn about an axis of the armature, at the bone's head), Corrective Smooth over the
# region round the joint, the difference turned back to rest space through each point's own skinning.
CORR = [  # name, bone, axis (armature space), degrees, region bone, radius (cm)
    ('elbow_L', 'LeftForeArm', (0, 0, -1), 125, 'LeftForeArm', 9), ('elbow_R', 'RightForeArm', (0, 0, 1), 125, 'RightForeArm', 9),
    ('knee_L', 'LeftLeg', (1, 0, 0), 125, 'LeftLeg', 11), ('knee_R', 'RightLeg', (1, 0, 0), 125, 'RightLeg', 11),
    ('armUp_L', 'LeftArm', (0, -1, 0), 85, 'LeftArm', 13), ('armUp_R', 'RightArm', (0, 1, 0), 85, 'RightArm', 13),
    ('hip_L', 'LeftUpLeg', (-1, 0, 0), 95, 'LeftUpLeg', 14), ('hip_R', 'RightUpLeg', (-1, 0, 0), 95, 'RightUpLeg', 14),
]
# a welded copy of the body (Corrective Smooth needs the faces joined)
bpy.ops.object.select_all(action='DESELECT')
body.select_set(True); bpy.context.view_layer.objects.active = body
bpy.ops.object.duplicate()
weld = bpy.context.active_object; weld.name = 'weld'
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.01); bpy.ops.object.mode_set(mode='OBJECT')
amod = [m for m in weld.modifiers if m.type == 'ARMATURE'][0]
reg = weld.vertex_groups.new(name='cs_region')
cs = weld.modifiers.new('cs', 'CORRECTIVE_SMOOTH')
cs.rest_source = 'ORCO'; cs.smooth_type = 'LENGTH_WEIGHTED'; cs.iterations = 12; cs.factor = 0.5; cs.vertex_group = 'cs_region'; cs.use_pin_boundary = False
wco = np.array([v.co for v in weld.data.vertices])
wnames = {g.index: g.name for g in weld.vertex_groups}
wws = [{wnames[g.group]: g.weight for g in v.groups if wnames[g.group] != 'cs_region'} for v in weld.data.vertices]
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
        if n > rad * 0.3: v *= rad * 0.3 / n  # (a sparse part, the right arm: smoothing can overshoot; at most 0.3 of the radius)
        delta[tuple(np.round(wco[i], 2))] = v
    shapes[name] = delta
    print(name, len(delta), 'points moved, most', round(max((np.linalg.norm(v) for v in delta.values()), default=0), 2), 'cm')
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
cs.show_viewport = False

# ---- out: in the glTF model's own space (Y up, cm, as its mesh data) ---------------------------------------------
g = lambda v: [round(float(v[0]), 4), round(float(v[2]), 4), round(float(-v[1]), 4)]
key = lambda c: tuple(np.round(c, 2))
pts = {}
for co, w in ((bco, bw), (hco, hw)):
    for i in range(len(co)): pts[key(co[i])] = top4(w[i])
out = {
    'bones': [{'name': P + n, 'parent': P + par, 'pos': g(pos)} for n, par, pos in new],
    'twist': {P + seg: {'child': P + child, 'bones': [P + n for n, _ in tw]} for seg, (child, tw, _) in TWIST.items()},
    'hair': [P + n for n in HAIR],
    'weights': [[g(k), [[n, round(float(v), 4)] for n, v in w]] for k, w in pts.items()],
    'shapes': {n: [[g(k), g(v)] for k, v in d.items()] for n, d in shapes.items()},
    'corrective': [{'name': n, 'bone': P + b, 'axis': g(a), 'deg': d} for n, b, a, d, _, _ in CORR],
}
json.dump(out, open(OUT, 'w'))
print('wrote', OUT, len(out['bones']), 'bones', len(out['weights']), 'points', {n: len(v) for n, v in out['shapes'].items()})

if BLEND:  # (the rig to open in Blender: weights and shapes on the body and hair too)
    bpy.data.objects.remove(weld)
    for o, co, w in ((body, bco, bw), (hair, hco, hw)):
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
