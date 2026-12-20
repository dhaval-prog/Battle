# The fall from the plane and the landing (as the web game's player/controller.js `sky`): face down and spread
# out, or pushed forward head first (a faster dive); left / right bank and turn that way; near the ground a flare
# (out of the dive, slowing hard), then a dive roll on touching down, carried on forward. The player's and the
# CPU soldiers' alike: they steer it (move: x right, y forward, -1..1).
class_name SkyDrop
extends RefCounted

# The web game's SKY (m/s, rad/s, m), times the room's fall (ROOM_SKY) and glide across (ROOM_GLIDE).
const FALL := 20.0
const GLIDE := 13.0
const DIVE := 46.0
const DIVE_GLIDE := 22.0
const YAW := 1.1
const DIVE_YAW := 1.6
const BANK_IN := 2.4
const FLARE := 9.0
const TOUCH := 7.0
const ROLL_SPEED := 3.4
const SKY_K := 0.617
const GLIDE_K := 1.08
const BOUNDS := 58.57 # m from the middle (ROOM_BOUNDS)
# The head-first clip held to part of itself (s), played back and forth.
const DIVE_WIN := Vector2(0.8, 4.0)
# The landing: the dive roll from the hands touching down (LAND_ROLL: clip times, its speed, free to go after).
const ROLL_FROM := 0.72
const ROLL_TO := 1.75
const ROLL_RATE := 1.25
const ROLL_FREE := 1.45

var phase := "plane" # "plane", "fall", "roll"; "" once on your feet
var vel := Vector3.ZERO
var bank := 0.0
var dive := 0.0
var t := 0.0
var want_jump := false

func jump_out(body: Body, v: Vector3) -> void:
	phase = "fall"
	vel = v
	body.visible = true
	for g in body.guns: body.guns[g].visible = false # (the gun away in the air; back in hand on your feet)
	body.play("skydive", 0.3)

static func _k(r: float, dt: float) -> float: return 1.0 - exp(-r * dt)

# One step for `cb` (its body `body`, facing `yaw`); returns its new yaw.
func update(dt: float, cb: CharacterBody3D, body: Body, move: Vector2, yaw: float, jump := false) -> float:
	if phase == "roll": return _roll(dt, cb, body, move, yaw, jump)
	# Left / right: bank and turn that way, harder diving. Forward: head first, faster down and forward; back:
	# spread out flat, slowing a little.
	dive += (maxf(0.0, move.y) - dive) * _k(2.0, dt)
	bank += (clampf(move.x, -1, 1) - bank) * _k(BANK_IN, dt)
	yaw -= bank * (YAW + (DIVE_YAW - YAW) * dive) * dt
	var b := Basis(Vector3.UP, yaw)
	var f := b * Vector3(0, 0, -1)
	var r := b * Vector3(1, 0, 0)
	var fwd := GLIDE_K * (GLIDE * minf(1.0, move.y * 3) * (1 - dive) + DIVE_GLIDE * dive if move.y >= 0 else GLIDE * 0.35 * move.y)
	var tgt := f * fwd + r * bank * 3.0 # (turning, it carves sideways into the turn a little)
	var ty := -SKY_K * (FALL + (DIVE - FALL) * dive) * (1 - 0.12 * minf(0.0, move.y))
	vel.x += (tgt.x - vel.x) * _k(1.2, dt)
	vel.z += (tgt.z - vel.z) * _k(1.2, dt)
	vel.y += (ty - vel.y) * _k(1.1, dt)
	# Flat and spread out (skydive); pushed forward, head first (skydive_2), back and forth in part of it.
	var clip := "skydive_2" if dive > 0.45 else "skydive"
	if body.current != clip: body.play(clip, 0.5)
	if body.current == "skydive_2":
		var p := body.anim.current_animation_position
		if p > DIVE_WIN.y and body.anim.speed_scale > 0: body.anim.speed_scale = -1.0
		elif p < DIVE_WIN.x and body.anim.speed_scale < 0: body.anim.speed_scale = 1.0
	# Rolled into the turn; diving, tipped head down (about the hips, 1 m up).
	body.rotation.z = lerpf(body.rotation.z, -bank * 0.6, _k(6.0, dt))
	var tip := dive * 0.95
	body.rotation.x = -tip
	body.position = Vector3(0, 1 - cos(tip), sin(tip))
	# Close to the ground: flare and start the roll as the feet come down.
	var h := _height(cb)
	if h < FLARE * SKY_K - vel.y * 0.55:
		vel.y += (-(TOUCH * SKY_K + h * 1.1 * SKY_K) - vel.y) * _k(5.0, dt)
		dive += (0 - dive) * _k(4.0, dt)
	cb.velocity = vel
	cb.move_and_slide()
	var p := cb.global_position
	cb.global_position = Vector3(clampf(p.x, -BOUNDS, BOUNDS), p.y, clampf(p.z, -BOUNDS, BOUNDS))
	if h < maxf(0.5, -vel.y * 0.14) or cb.is_on_floor(): _land(body)
	return yaw

func _height(cb: CharacterBody3D) -> float:
	var from := cb.global_position + Vector3.UP * 0.5
	var q := PhysicsRayQueryParameters3D.create(from, from + Vector3.DOWN * 200.0, 1)
	var r := cb.get_world_3d().direct_space_state.intersect_ray(q)
	return cb.global_position.y - (r.position.y if r else -1.0)

func _land(body: Body) -> void:
	phase = "roll"
	t = 0.0
	bank = 0.0
	dive = 0.0
	body.rotation = Vector3.ZERO
	body.position = Vector3.ZERO
	body.anim.speed_scale = 1.0
	body.play("dive_roll", 0.1, ROLL_RATE)
	body.anim.seek(ROLL_FROM, true)

# Down onto the ground, rolling along it, slowing at the end of the flip; on your feet early with the stick
# pushed (into a run) or Jump pressed (a jump as you come up).
func _roll(dt: float, cb: CharacterBody3D, body: Body, move: Vector2, yaw: float, jump: bool) -> float:
	t += dt
	if jump: want_jump = true
	var length := (ROLL_TO - ROLL_FROM) / ROLL_RATE
	var free := (ROLL_FREE - ROLL_FROM) / ROLL_RATE
	var go := want_jump or move.length() > 0.3
	var sp := ROLL_SPEED * (1.0 if go else clampf((length + 0.2 - t) / 0.5, 0.3, 1.0))
	var f := Basis(Vector3.UP, yaw) * Vector3(0, 0, -1) * sp
	cb.velocity = Vector3(f.x, 0.0 if cb.is_on_floor() else minf(0.0, cb.velocity.y - 30 * dt), f.z)
	cb.move_and_slide()
	if t >= length or (t >= free and go):
		phase = ""
		body.play("idle_aiming", 0.3 if not go else 0.15)
	return yaw
