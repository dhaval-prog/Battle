# The drop at the start of a match (as the web game's src/world/skydrop.js): a plane flies across the room high
# up with everyone on board. Jump out where you like (or you are pushed out at the end of its run) and skydive
# down (player.gd's sky). This is the plane and where its run goes.
class_name Drop
extends Node3D

const LENGTH := 4.5 # m (DROP.plane)
const SIDE := 6.0 # m: how far to the side of the middle it may pass
# The web game's PLANE_RUN in the room: height (m), from the middle to the back wall (m), speed (m/s); and the
# walls' distance from the middle (ROOM_BOUNDS + 0.3).
const ALT := 60.9
const BACK := 47.47
const SPEED := 12.35
const HALF := 58.87

var dir := Vector3(0, 0, 1)
var from := Vector3.ZERO
var run := 20.0
var t := 0.0
var flying := false
var flame: MeshInstance3D

func _ready() -> void:
	var m: Node3D = load("res://assets/models/drop-plane.glb").instantiate()
	add_child(m)
	# (The model is about 1.8 long, its nose along -x: turned so the nose is along -z, this node's front.)
	var box := AABB()
	var first := true
	for mi in m.find_children("*", "MeshInstance3D", true, false):
		var t3 := m.global_transform.affine_inverse() * (mi as MeshInstance3D).global_transform
		var b: AABB = t3 * (mi as MeshInstance3D).get_aabb()
		box = b if first else box.merge(b)
		first = false
		(mi as MeshInstance3D).cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	var k := LENGTH / maxf(box.size.x, 0.01)
	m.scale = Vector3.ONE * k
	m.rotation.y = -PI / 2
	m.position = -(Basis(Vector3.UP, -PI / 2) * box.get_center()) * k
	# The fire out of the back: an orange cone, glowing (unshaded), flickering.
	var cone := CylinderMesh.new()
	cone.top_radius = 0.0
	cone.bottom_radius = 0.28
	cone.height = 1.8
	var mat := StandardMaterial3D.new()
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1.0, 0.62, 0.22, 0.8)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	cone.material = mat
	flame = MeshInstance3D.new()
	flame.mesh = cone
	flame.rotation.x = PI / 2 # (its point backwards, +z)
	flame.position = Vector3(0, 0.05, LENGTH * 0.5 + 0.85)
	flame.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(flame)
	visible = false

# A new run: straight across near the middle, from a random side; from its tail at one wall to its nose at the other.
func start() -> void:
	var a := randf() * TAU
	dir = Vector3(sin(a), 0, cos(a))
	var off := randf_range(-1, 1) * SIDE
	var px := cos(a) * off
	var pz := -sin(a) * off
	var wall := func(sx: float, sz: float) -> float:
		var wx := (HALF - px * sx) / absf(dir.x) if absf(dir.x) > 1e-3 else INF
		var wz := ((BACK if sz < 0 else HALF) - pz * sz) / absf(dir.z) if absf(dir.z) > 1e-3 else INF
		return minf(wx, wz)
	var ahead: float = wall.call(signf(dir.x), signf(dir.z))
	var behind: float = wall.call(-signf(dir.x), -signf(dir.z))
	run = maxf(2.0, ahead + behind - LENGTH)
	from = Vector3(px, ALT, pz) + dir * (LENGTH / 2 - behind)
	t = 0.0
	flying = true
	visible = true
	_place()

var duration: float:
	get: return run / SPEED
var done: bool:
	get: return t >= duration

func velocity() -> Vector3: return dir * SPEED

# Where everyone sits (and drops from): under the middle of the plane.
func seat() -> Vector3: return global_position - Vector3(0, LENGTH * 0.08, 0)

func _place() -> void:
	global_position = from + dir * (SPEED * t)
	look_at(global_position + dir, Vector3.UP) # (-z, its nose, along the run)

func _process(dt: float) -> void:
	if not flying: return
	t += dt
	if t > duration + 4.0: # (on past the wall a little, then gone)
		flying = false
		visible = false
		return
	_place()
	var n := sin(Time.get_ticks_msec() * 0.031) * 0.5 + randf_range(-0.2, 0.2)
	flame.scale = Vector3(1 + n * 0.1, 1 + n * 0.18, 1 + n * 0.1)
