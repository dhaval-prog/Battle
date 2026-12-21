# The map, as the web game builds it (exported by tools/export-world.cjs into assets/world/):
#  - world.glb: every static mesh drawn once (the room, the furniture, the snow peaks, the bridges, props);
#  - templates.glb + instances.json: each mesh drawn many times (trees, ferns, rocks, pines) and where each copy
#    stands, drawn as MultiMeshes cut into squares of CHUNK metres, so the camera skips the squares out of view and
#    each square stops being drawn past its kind's distance;
#  - collision.bin: the solid triangles, for walking (layer "body") and for shots (layer "shots": not the
#    see-through grilles);
#  - meta.json: where people start, the sun, the sky's colour.
class_name World
extends Node3D

const DIR := "res://assets/world/"
const CHUNK := 24.0 # m: the squares the many-times meshes are cut into
const FAR_PAD := 1.6 # a kind's own hand-over distance (the web game's impostors start there) times this: drawn up to here

var meta: Dictionary = {}
var spawns: Array[Vector3] = []
var sun: DirectionalLight3D

# The rides and the crate spots read from the web game (tools/export-rides.cjs): null if not exported.
static var _rides = null
static func rides():
	if _rides == null and FileAccess.file_exists("res://assets/world/rides.json"):
		_rides = JSON.parse_string(FileAccess.get_file_as_string("res://assets/world/rides.json"))
	return _rides

func build(mobile: bool) -> void:
	meta = JSON.parse_string(FileAccess.get_file_as_string(DIR + "meta.json"))
	_light(mobile)
	_floor()
	var w: Node3D = load(DIR + "world.glb").instantiate()
	add_child(w)
	_shadows(w, mobile)
	_toon(w)
	_instances(mobile)
	_collision()
	spawns.append(_v(meta.player))
	for b in meta.bots: spawns.append(_v(b))

func _v(a) -> Vector3: return Vector3(a[0], a[1], a[2])

func _col(hex) -> Color: return Color.hex((int(hex) << 8) | 0xff)

func _light(mobile: bool) -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = _col(meta.background)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	var h = meta.get("hemi")
	# (three.js light intensities are pi times Godot's energies: its diffuse divides by pi, Godot's lights don't;
	# the web game's soft studio reflections, scene.environment, come in as more of the ambient light)
	# (its studio reflections light everything from all round, about as much as a white sky would: most of the
	# shadowed sides' light)
	var hemi_c := _col(h.sky).lerp(_col(h.ground), 0.4) if h else Color(0.8, 0.8, 0.85)
	env.ambient_light_color = Color(0.9, 0.92, 0.95).lerp(hemi_c, 0.35)
	env.adjustment_enabled = true # (a little less saturation: leaves and ferns came out neon)
	env.adjustment_saturation = 0.92
	env.ambient_light_energy = (h.intensity if h else 1.0) / PI + float(meta.get("environment", 0.7)) * 0.8
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = float(meta.get("exposure", 0.95)) * 0.85
	env.tonemap_white = 6.0
	var we := WorldEnvironment.new()
	we.environment = env
	add_child(we)
	sun = DirectionalLight3D.new()
	# The web game's sun is a warm orange that its toon shading and colour grade tone down; drawn plainly here it
	# turned everything yellow, so it is mostly white with a touch of warmth.
	sun.light_color = _col(meta.sun.color).lerp(Color(1, 0.98, 0.95), 0.65)
	sun.light_energy = float(meta.sun.intensity) / PI
	var d := _v(meta.sun.dir).normalized()
	sun.look_at_from_position(d * 10.0, Vector3.ZERO, Vector3.UP if absf(d.y) < 0.99 else Vector3.FORWARD)
	sun.shadow_enabled = true
	sun.shadow_bias = 0.04
	sun.shadow_normal_bias = 1.0
	# A phone: one shadow split over 40 m round the camera; a computer: two over 90 m.
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL if mobile else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = 40.0 if mobile else 90.0
	add_child(sun)

# The endless grey floor round the room.
func _floor() -> void:
	var m := MeshInstance3D.new()
	var p := PlaneMesh.new()
	p.size = Vector2(3000, 3000)
	m.mesh = p
	var mat := StandardMaterial3D.new()
	mat.albedo_color = _col(meta.floor)
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.material_override = mat
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	m.position.y = -0.01
	add_child(m)

# Small things don't cast shadows on a phone (the shadow pass is a second drawing of everything that does).
func _shadows(root: Node, mobile: bool) -> void:
	for m in root.find_children("*", "MeshInstance3D", true, false):
		var mi := m as MeshInstance3D
		if mi.mesh == null: continue
		var s := mi.get_aabb().size * mi.global_transform.basis.get_scale()
		if mobile and maxf(s.x, maxf(s.y, s.z)) < 1.2:
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF

# The web game's toon materials (named 'toon:...' by the exporter): its steps are soft, the dark side still well
# lit; a wrapped light (no hard edge) and no shine is closer to it than Godot's two-tone toon.
func _toon(root: Node) -> void:
	for m in root.find_children("*", "MeshInstance3D", true, false):
		var mesh: Mesh = (m as MeshInstance3D).mesh
		if mesh == null: continue
		for i in mesh.get_surface_count():
			var mat := mesh.surface_get_material(i) as BaseMaterial3D
			if mat and mat.resource_name.begins_with("toon:"):
				mat.diffuse_mode = BaseMaterial3D.DIFFUSE_LAMBERT_WRAP
				mat.specular_mode = BaseMaterial3D.SPECULAR_DISABLED
			# (see-through with fading edges: blended, no depth pre-pass, which draws the faded parts dark)
			if mat and mat.transparency == BaseMaterial3D.TRANSPARENCY_ALPHA_DEPTH_PRE_PASS:
				mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA

func _instances(mobile: bool) -> void:
	var tpl: Node = load(DIR + "templates.glb").instantiate()
	_toon(tpl)
	var meshes := {}
	for m in tpl.find_children("*", "MeshInstance3D", true, false):
		meshes[m.name] = m
	var data = JSON.parse_string(FileAccess.get_file_as_string(DIR + "instances.json"))
	var made := 0
	for s in data.sets:
		var n: int = s.count
		var mats: Array = s.matrices
		var cols = s.get("colors")
		# The copies, by square.
		var cells := {}
		for i in n:
			var o := i * 16
			var t := Transform3D(Basis(Vector3(mats[o], mats[o + 1], mats[o + 2]), Vector3(mats[o + 4], mats[o + 5], mats[o + 6]), Vector3(mats[o + 8], mats[o + 9], mats[o + 10])), Vector3(mats[o + 12], mats[o + 13], mats[o + 14]))
			var key := Vector2i(floori(t.origin.x / CHUNK), floori(t.origin.z / CHUNK))
			if not cells.has(key): cells[key] = []
			cells[key].append(i)
		var far = s.get("far")
		for tn in s.templates:
			var src: MeshInstance3D = meshes.get(tn)
			if src == null:
				push_warning("world: no template " + tn)
				continue
			for key in cells:
				var idx: Array = cells[key]
				var mm := MultiMesh.new()
				mm.transform_format = MultiMesh.TRANSFORM_3D
				mm.use_colors = cols != null
				mm.mesh = src.mesh
				mm.instance_count = idx.size()
				for k in idx.size():
					var i: int = idx[k]
					var o := i * 16
					mm.set_instance_transform(k, Transform3D(Basis(Vector3(mats[o], mats[o + 1], mats[o + 2]), Vector3(mats[o + 4], mats[o + 5], mats[o + 6]), Vector3(mats[o + 8], mats[o + 9], mats[o + 10])), Vector3(mats[o + 12], mats[o + 13], mats[o + 14])))
					if cols != null: mm.set_instance_color(k, Color(cols[i * 3], cols[i * 3 + 1], cols[i * 3 + 2]))
				var mmi := MultiMeshInstance3D.new()
				mmi.multimesh = mm
				mmi.name = "%s_%d_%d" % [s.name, key.x, key.y]
				var small := String(s.name).begins_with("ferns") or String(s.name).begins_with("leaves")
				if small:
					# (ferns and fallen leaves: only near, as in the web game, where they're cut at 24 m)
					mmi.visibility_range_end = 30.0 if mobile else 45.0
					mmi.visibility_range_end_margin = 4.0
					mmi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
				elif far != null:
					mmi.visibility_range_end = float(far) * FAR_PAD * (0.8 if mobile else 1.0)
					mmi.visibility_range_end_margin = 4.0
					mmi.visibility_range_fade_mode = GeometryInstance3D.VISIBILITY_RANGE_FADE_SELF
				if not s.castShadow or (mobile and String(s.name).begins_with("ferns")) or (mobile and String(s.name).begins_with("leaves")):
					mmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
				add_child(mmi)
				made += 1
	tpl.queue_free()
	print("world: %d instanced chunks" % made)

func _collision() -> void:
	var bytes := FileAccess.get_file_as_bytes(DIR + "collision.bin")
	var nt := bytes.size() / 37
	var f := bytes.slice(0, nt * 36).to_float32_array()
	var all := PackedVector3Array()
	var shots := PackedVector3Array()
	all.resize(nt * 3)
	for i in nt:
		var a := Vector3(f[i * 9], f[i * 9 + 1], f[i * 9 + 2])
		var b := Vector3(f[i * 9 + 3], f[i * 9 + 4], f[i * 9 + 5])
		var c := Vector3(f[i * 9 + 6], f[i * 9 + 7], f[i * 9 + 8])
		# (Godot's faces turn the other way round: c, b, a; both sides collide anyway)
		all[i * 3] = a; all[i * 3 + 1] = c; all[i * 3 + 2] = b
		if bytes[nt * 36 + i] != 1:
			shots.append(a); shots.append(c); shots.append(b)
	_body(all, 1)
	_body(shots, 2)
	print("world: %d collision triangles" % nt)

func _body(faces: PackedVector3Array, layer: int) -> void:
	var sb := StaticBody3D.new()
	sb.collision_layer = 1 << (layer - 1)
	sb.collision_mask = 0
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var cs := CollisionShape3D.new()
	cs.shape = shape
	sb.add_child(cs)
	add_child(sb)
