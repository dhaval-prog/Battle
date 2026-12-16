# A character's body: the Cyborg, Sayan or Nini model playing the soldier's animations (the same Mixamo skeleton, as in the web
# game), a gun in the right hand, and which clip plays for how it moves. Used by the player and the bots.
class_name Body
extends Node3D

const SOLDIER := "res://assets/models/soldier.glb"
# Where the gun sits in the right hand (the web game's hold while aiming, read from it: hand space, cm).
const GRIP_POS := Vector3(-2.413, 4.3225, -0.7268)
const GRIP_ROT := Quaternion(0.5402, 0.6041, 0.456, -0.3677)
const GRIP_SCALE := 100.0

static var _lib: AnimationLibrary = null

var model: Node3D
var anim: AnimationPlayer
var skel: Skeleton3D
var gun_slot: BoneAttachment3D
var guns := {}
var muzzle := Node3D.new()
var current := ""

# who: "cyborg", "sayan" or "nini" (the web game's BODIES; the same Mixamo skeleton, so the same clips and hold).
func setup(lite: bool, who := "cyborg") -> void:
	if not who in Settings.CHARACTERS: who = "cyborg"
	model = load("res://assets/models/%s%s.glb" % [who, "-lite" if lite else ""]).instantiate()
	model.rotation.y = PI # (the model faces +z; the body's front is -z)
	add_child(model)
	skel = model.find_children("*", "Skeleton3D", true, false)[0]
	anim = AnimationPlayer.new()
	model.add_child(anim)
	anim.root_node = anim.get_path_to(model)
	anim.add_animation_library("", _library(model.get_path_to(skel)))
	anim.playback_default_blend_time = 0.18
	gun_slot = BoneAttachment3D.new()
	gun_slot.bone_name = "mixamorig1RightHand"
	skel.add_child(gun_slot)
	for g in ["tommy", "pistol"]:
		var s: Node3D = load("res://assets/models/%s.glb" % g).instantiate()
		var named := s.find_child(g, true, false) as Node3D
		if named: named.transform = Transform3D.IDENTITY # (the web game holds this node itself, at scale 1)
		var holder := Node3D.new()
		holder.transform = Transform3D(Basis(GRIP_ROT).scaled(Vector3.ONE * GRIP_SCALE), GRIP_POS)
		holder.add_child(s)
		holder.visible = false
		gun_slot.add_child(holder)
		guns[g] = holder
	play("idle_aiming")

# The soldier's clips, their tracks pointed at this model's skeleton (made once, shared by every body).
func _library(skel_path: NodePath) -> AnimationLibrary:
	if _lib: return _lib
	var src: Node = load(SOLDIER).instantiate()
	var ap: AnimationPlayer = src.find_children("*", "AnimationPlayer", true, false)[0]
	var from := String(src.get_path_to(src.find_children("*", "Skeleton3D", true, false)[0]))
	_lib = AnimationLibrary.new()
	for n in ap.get_animation_list():
		var a: Animation = ap.get_animation(n).duplicate(true)
		for t in range(a.get_track_count() - 1, -1, -1):
			var p := String(a.track_get_path(t))
			var bone := p.get_slice(":", 1)
			# Only the hips move the body up and down; their sideways and forward drift is dropped (in place).
			a.track_set_path(t, NodePath(String(skel_path) + ":" + bone))
			if a.track_get_type(t) == Animation.TYPE_POSITION_3D and bone != "mixamorig1Hips":
				a.remove_track(t)
		a.loop_mode = Animation.LOOP_NONE if (n.begins_with("death") or n.begins_with("jump") or n == "reloading" or n == "hit_reaction" or n == "toss_grenade" or n == "crouch_reload") else Animation.LOOP_LINEAR
		_lib.add_animation(n, a)
	src.free()
	return _lib

func hold(gun: String) -> void:
	for g in guns: guns[g].visible = g == gun
	var m: Node3D = guns[gun]
	if muzzle.get_parent(): muzzle.get_parent().remove_child(muzzle)
	m.add_child(muzzle)
	# The barrel's end: the gun's front (+z) edge, a little above its middle.
	var mi := m.find_children("*", "MeshInstance3D", true, false)[0] as MeshInstance3D
	var bb := mi.get_aabb()
	var front := Vector3(bb.get_center().x, bb.position.y + bb.size.y * 0.72, bb.end.z)
	var t := Transform3D.IDENTITY
	var n: Node = mi
	while n != m:
		t = (n as Node3D).transform * t
		n = n.get_parent()
	muzzle.position = t * front

func play(n: String, blend := -1.0, speed := 1.0) -> void:
	if n == current and anim.is_playing(): 
		anim.speed_scale = speed
		return
	if not anim.has_animation(n): return
	current = n
	anim.play(n, blend)
	anim.speed_scale = speed

# Which clip for a way of moving: local (x right, y forward) at speed, crouched, in the air.
func move(local: Vector2, speed: float, crouch: bool, air: bool, vy: float) -> void:
	if air:
		play("jump_up" if vy > 0 else "jump_down", 0.15)
		return
	if speed < 0.4:
		play("idle_crouching_aiming" if crouch else "idle_aiming")
		return
	var a := atan2(local.x, local.y) # 0 forward, + right
	var dirs := ["forward", "forward_right", "right", "backward_right", "backward", "backward_left", "left", "forward_left"]
	var i := posmod(roundi(a / (PI / 4)), 8)
	var gait := "walk_crouching" if crouch else ("walk" if speed < 2.6 else ("run" if speed < 5.4 else "sprint"))
	var clip_speed := {"walk_crouching": 1.7, "walk": 1.9, "run": 4.6, "sprint": 6.6}
	play("%s_%s" % [gait, dirs[i]], -1.0, clampf(speed / clip_speed[gait], 0.6, 1.4))
