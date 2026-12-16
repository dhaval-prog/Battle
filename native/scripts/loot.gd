# Loot (as the web game's world/lootbox.js and world/gearDrops.js): supply crates at the spots marked on the map,
# each with two guns at random, grenades, Red Smoke, two lots of med injects and most often a scope. Anyone
# walking up to a crate opens it (the lid swings back on its hinge); what's inside is picked up one thing at a
# time (Pick up: F, or the PICK button), as anything lying on the ground is: a gun put down to make room, or
# dropped by someone killed.
class_name Loot
extends Node3D

const K := 24.55 # (the room's scale: the spots are in room units, as in the web game)
# The crate model (public/models/supply-crate.glb: its base and its lid), scaled to the game's size; the lid turns
# about the back edge of its seam.
const CRATE_SCALE := 0.72
const HINGE := Vector3(0, 0.589, -0.652)
const SWING := 1.78 # rad
const LID_TIME := 0.45 # s
const OPEN := 2.2 # m: anyone this near (and level with it) opens it
const SIZE := Vector3(1.903, 0.777, 1.312) * CRATE_SCALE
const REACH := 1.7 # m: how close to something the Pick up shows
const SCOPE_CHANCE := 0.6
# The spots (x, z in room units; y if it isn't the floor under them; the crate's turn), as main.js BOX_SPOTS.
const SPOTS := [
	[-0.192, -2.232, null, 0.0], [0.309, -1.305, null, null], [2.07, -1.42, null, 0.0],
	[-2.232, 2.217, null, null], [2.232, 2.217, null, null],
	[-1.09, -1.6, 0.6, 0.0], [-1.893, 0.784, 0.6, PI / 2],
	[2.149, -0.611, 0.75, PI / 2], [2.308, 0.46, 0.75, PI / 2],
	[2.03, -0.72, 0.2, 0.0], [2.33, -0.42, 0.45, PI / 2],
	[-2.2, -0.62, 0.1, 0.0], [-2.2, 0.62, 0.1, 0.0],
]
# Where each thing lies inside, in the crate's frame (x along its length, z across: metres).
const SLOTS := [Vector2(-0.17, -0.13), Vector2(-0.17, 0.13), Vector2(0.36, -0.14), Vector2(0.36, 0.14), Vector2(0.53, -0.14), Vector2(0.53, 0.14), Vector2(0.15, 0)]
# What isn't a gun: its name, the model, its largest side (m); supplies give `n` of `give`.
const THINGS := {
	"grenades": {"name": "Grenades", "model": "res://assets/models/grenade.glb", "size": 0.2, "give": "grenades", "n": 2},
	"smokes": {"name": "Red Smoke", "model": "res://assets/items/smokes.glb", "size": 0.16, "give": "smokes", "n": 2},
	"bandages": {"name": "Med injects", "model": "res://assets/items/bandages.glb", "size": 0.2, "give": "bandages", "n": 2},
	"scope4": {"name": "4× Scope", "model": "res://assets/items/scope4.glb", "size": 0.16, "mag": 4},
	"scope8": {"name": "8× Scope", "model": "res://assets/items/scope8.glb", "size": 0.21, "mag": 8},
	"jetpack": {"name": "Jetpack", "model": "res://assets/items/jetpack.glb", "size": 0.56, "wear": true},
}
const GUN_SIZE := {"tommy": 0.8, "pistol": 0.36, "laser": 1.05, "shotgun": 1.0, "sniper": 1.2, "rocket": 1.1}

var crates := [] # { node, lid, open_t (-1 shut), pos }
var items: Array[Node3D] = [] # (each has meta "id")
var crate_scene: PackedScene
var _models := {} # id -> PackedScene

func _ready() -> void:
	crate_scene = load("res://assets/models/supply-crate.glb")

static func item_name(id: String) -> String:
	return Guns.LIST[id].name if id in Guns.LIST else THINGS[id].name

static func contents() -> Array:
	var gun := func(): return Guns.ORDER[randi() % Guns.ORDER.size()]
	var out := [gun.call(), gun.call(), "grenades", "smokes", "bandages", "bandages"]
	if randf() < SCOPE_CHANCE: out.append("scope4" if randf() < 0.6 else "scope8")
	return out

# A new match: the crates at their spots, shut, full.
func place() -> void:
	clear()
	# (where the web game itself puts them, read from it: tools/export-rides.cjs; else the marked spots here)
	var rides = World.rides()
	# The jetpack, lying just ahead of the start.
	if rides and rides.get("jetpack"):
		var j: Array = rides.jetpack
		var r0 := get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(Vector3(j[0], j[1] + 1.0, j[2]), Vector3(j[0], j[1] - 3.0, j[2]), 1))
		drop("jetpack", r0.position if r0 else Vector3(j[0], j[1], j[2]))
	if rides and rides.has("crates"):
		for c in rides.crates: _crate(Vector3(c[0], c[1], c[2]), c[3])
		return
	var space := get_world_3d().direct_space_state
	for s in SPOTS:
		var x: float = s[0] * K
		var z: float = s[1] * K
		var from_y: float = (s[2] * K + 0.5) if s[2] != null else 90.0
		var r := space.intersect_ray(PhysicsRayQueryParameters3D.create(Vector3(x, from_y, z), Vector3(x, -5, z), 1))
		var y: float = r.position.y if r else 0.0
		var yaw: float = s[3] if s[3] != null else randf() * TAU
		_crate(Vector3(x, y, z), yaw)

func clear() -> void:
	for c in crates: c.node.queue_free()
	for it in items: it.queue_free()
	crates.clear()
	items.clear()

func _crate(at: Vector3, yaw: float) -> void:
	var node := Node3D.new()
	add_child(node)
	node.global_position = at
	node.rotation.y = yaw
	var body := Node3D.new()
	body.scale = Vector3.ONE * CRATE_SCALE
	node.add_child(body)
	var m: Node3D = crate_scene.instantiate()
	body.add_child(m)
	var lid := m.find_child("lid", true, false) as Node3D
	var pivot := Node3D.new()
	pivot.position = HINGE
	body.add_child(pivot)
	if lid:
		var lt := lid.global_transform if lid.is_inside_tree() else lid.transform
		lid.get_parent().remove_child(lid)
		pivot.add_child(lid)
		lid.global_transform = lt
	# (the dark inside, so the walls' thin shells aren't seen through)
	var lining := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(1.64, 0.5, 1.06)
	var lm := StandardMaterial3D.new()
	lm.albedo_color = Color("#252c1c")
	lm.cull_mode = BaseMaterial3D.CULL_FRONT
	bm.material = lm
	lining.mesh = bm
	lining.position.y = 0.335
	body.add_child(lining)
	# Solid: nobody walks through it (shots pass, as in the web game).
	var sb := StaticBody3D.new()
	sb.collision_layer = 1
	sb.collision_mask = 0
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = SIZE
	cs.shape = box
	cs.position.y = SIZE.y / 2
	sb.add_child(cs)
	node.add_child(sb)
	var c := {"node": node, "lid": pivot, "open_t": -1.0, "pos": at}
	crates.append(c)
	var what := contents()
	for i in what.size():
		var sl: Vector2 = SLOTS[i]
		var p := node.global_transform * Vector3(sl.x, 0.07, sl.y)
		var it := drop(what[i], p, yaw + (PI / 2 if what[i] in Guns.LIST else randf() * TAU))
		it.set_meta("crate", node)
		it.visible = false # (seen once the lid opens)

# Something lying at `at` (a gun on its side; the rest as they are), sized as in the web game.
func drop(id: String, at: Vector3, yaw := randf() * TAU) -> Node3D:
	var holder := Node3D.new()
	holder.set_meta("id", id)
	add_child(holder)
	var m: Node3D
	if id in Guns.LIST:
		m = Guns.make(id)
	else:
		if not id in _models: _models[id] = load(THINGS[id].model)
		m = _models[id].instantiate()
	holder.add_child(m)
	# Its size and where it sits: scaled to its largest side, its bottom on the ground, centred.
	var box := _bounds(m)
	var want: float = GUN_SIZE[id] if id in GUN_SIZE else THINGS[id].size
	var k := want / maxf(0.01, maxf(box.size.x, maxf(box.size.y, box.size.z)))
	m.scale = Vector3.ONE * k
	m.position = -Vector3(box.get_center().x, box.position.y, box.get_center().z) * k
	holder.global_position = at
	holder.rotation.y = yaw
	if id in Guns.LIST:
		# Lying on its side (turned about its barrel's line: its own x is now up).
		holder.rotation.z = PI / 2
		m.position = -Vector3(box.position.x, box.get_center().y, box.get_center().z) * k
	items.append(holder)
	return holder

static func _bounds(n: Node3D) -> AABB:
	var out := AABB()
	var first := true
	for mi in n.find_children("*", "MeshInstance3D", true, false):
		var t := Transform3D.IDENTITY
		var c: Node = mi
		while c != n:
			t = (c as Node3D).transform * t
			c = c.get_parent()
		var b: AABB = t * (mi as MeshInstance3D).get_aabb()
		out = b if first else out.merge(b)
		first = false
	return out

# The nearest thing within reach of `p` that can be seen (lying about, or in an open crate); null if none.
func nearest(p: Vector3) -> Node3D:
	var best: Node3D = null
	var bd := REACH
	for it in items:
		if not it.visible: continue
		var d := Vector2(it.global_position.x - p.x, it.global_position.z - p.z).length()
		if d < bd and absf(it.global_position.y - (p.y + 0.5)) < 1.6:
			bd = d
			best = it
	return best

func take(it: Node3D) -> String:
	var id: String = it.get_meta("id")
	items.erase(it)
	it.queue_free()
	return id

# The crates open for anyone near; the lids swing back.
func update(dt: float, people: Array) -> void:
	for c in crates:
		if c.open_t < 0:
			for p in people:
				if p.visible and Vector2(p.global_position.x - c.pos.x, p.global_position.z - c.pos.z).length() < OPEN and absf(p.global_position.y - c.pos.y) < 1.5:
					c.open_t = 0.0
					for it in items:
						if it.has_meta("crate") and it.get_meta("crate") == c.node: it.visible = true
					break
		if c.open_t >= 0 and c.open_t < LID_TIME:
			c.open_t = minf(LID_TIME, c.open_t + dt)
			var k: float = c.open_t / LID_TIME
			c.lid.rotation.x = -SWING * (1 - (1 - k) * (1 - k))
