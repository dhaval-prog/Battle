# A CPU soldier: walks between points on the floor, turns on the player when it can see them (a ray from its eyes
# to the player's chest that no wall stops), strafes and shoots in bursts, less accurate the further off and the
# faster the player moves. Wears the light model (half the textures).
class_name Bot
extends CharacterBody3D

const GRAVITY := 18.0
const SEE := 55.0 # m
const SPEED := 3.6

var body := Body.new()
var hp := Guns.MAX_HP
var dead := false
var target: Player
var points: Array = []
var goal := Vector3.ZERO
var stuck_t := 0.0
var last_pos := Vector3.ZERO
var think := 0.0
var sees := false
var burst := 0
var fire_t := 0.0
var strafe := 1.0
var dead_t := 0.0
var name_tag := "Bot"
var fx: Fx
var sfx: Sfx
var world: World
var thr: Throwables
var sky: SkyDrop = null # (the drop, as the player's: sky.gd)
var jump_at := 0.0 # (when it jumps out, s into the plane's run)
var land_at := Vector3.ZERO # (where it steers to, falling)

func _ready() -> void:
	collision_layer = 1 << 2
	collision_mask = 1
	floor_snap_length = 0.45
	var cap := CapsuleShape3D.new()
	cap.radius = 0.3
	cap.height = 1.78
	var cs := CollisionShape3D.new()
	cs.shape = cap
	cs.position.y = 0.89
	add_child(cs)
	add_child(body)
	body.setup(true, Settings.CHARACTERS.keys()[randi() % Settings.CHARACTERS.size()]) # (as online: the CPU soldiers wear the three at random)
	body.hold("tommy")
	_new_goal()

func _new_goal() -> void:
	if points.is_empty(): return
	goal = points[randi() % points.size()]

func _physics_process(dt: float) -> void:
	if dead:
		dead_t += dt
		velocity = Vector3(0, velocity.y - GRAVITY * dt, 0)
		move_and_slide()
		return
	if sky:
		if sky.phase == "plane": return
		# Falling: turned toward where it means to land, gliding there (diving while far off).
		var to := land_at - global_position
		var want_yaw := atan2(-to.x, -to.z)
		var turn := wrapf(want_yaw - rotation.y, -PI, PI)
		var far := Vector2(to.x, to.z).length()
		rotation.y = sky.update(dt, self, body, Vector2(clampf(-turn * 2.0, -1, 1), clampf(far / 25.0, 0.0, 1.0) if absf(turn) < 0.8 else 0.0), rotation.y)
		if sky.phase == "":
			sky = null
			body.hold("tommy")
		return
	think -= dt
	if think <= 0:
		think = 0.2
		sees = _can_see()
	var to_goal := goal - global_position
	to_goal.y = 0
	var want := Vector3.ZERO
	if sees and target and not target.dead:
		var d := target.global_position - global_position
		d.y = 0
		rotation.y = lerp_angle(rotation.y, atan2(-d.x, -d.z), minf(1.0, 8 * dt))
		var side := Basis(Vector3.UP, rotation.y) * Vector3(strafe, 0, 0)
		want = side * 2.2
		if d.length() > 25: want += d.normalized() * 2.0
		if randf() < dt * 0.6: strafe = -strafe
		_fire(dt, d.length())
	else:
		burst = 0
		if to_goal.length() < 1.5: _new_goal()
		want = to_goal.normalized() * SPEED
		if want.length() > 0.1: rotation.y = lerp_angle(rotation.y, atan2(-want.x, -want.z), minf(1.0, 6 * dt))
	velocity.x = move_toward(velocity.x, want.x, 20 * dt)
	velocity.z = move_toward(velocity.z, want.z, 20 * dt)
	velocity.y = 0.0 if is_on_floor() else velocity.y - GRAVITY * dt
	move_and_slide()
	# Stuck on something: somewhere else.
	stuck_t += dt
	if stuck_t > 1.2:
		if global_position.distance_to(last_pos) < 0.5 and not sees: _new_goal()
		last_pos = global_position
		stuck_t = 0.0
	var local := Basis(Vector3.UP, -rotation.y) * Vector3(velocity.x, 0, velocity.z)
	body.move(Vector2(local.x, -local.z), Vector2(velocity.x, velocity.z).length(), false, not is_on_floor(), velocity.y)
	if global_position.y < -40: hurt(1000, null, false)

func _eyes() -> Vector3: return global_position + Vector3.UP * 1.6

func _can_see() -> bool:
	if not target or target.dead or (target.sky and target.sky.phase == "plane"): return false
	var to := target.global_position + Vector3.UP * 1.2
	if _eyes().distance_to(to) > SEE: return false
	if thr and thr.blocks(_eyes(), to): return false # (nobody sees through Red Smoke)
	var q := PhysicsRayQueryParameters3D.create(_eyes(), to, 1 << 1)
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()

func _fire(dt: float, dist: float) -> void:
	fire_t -= dt
	if fire_t > 0: return
	if burst <= 0:
		burst = randi_range(3, 6)
		fire_t = randf_range(0.5, 1.1) # (a pause between bursts)
		return
	burst -= 1
	fire_t = 0.14
	var tv := Vector2(target.velocity.x, target.velocity.z).length()
	var chance := clampf(0.55 - dist * 0.008 - tv * 0.04, 0.08, 0.55)
	var aim := target.global_position + Vector3.UP * randf_range(0.9, 1.6)
	var hit := randf() < chance
	if not hit: aim += Vector3(randf_range(-1.2, 1.2), randf_range(-0.4, 0.8), randf_range(-1.2, 1.2))
	var from := body.muzzle.global_position
	var q := PhysicsRayQueryParameters3D.create(from, from + (aim - from).normalized() * Guns.RANGE, (1 << 1) | (1 << 2), [get_rid()])
	var r := get_world_3d().direct_space_state.intersect_ray(q)
	var to: Vector3 = r.position if r else aim
	fx.shot(from, to, not r.is_empty())
	sfx.play("far" if dist > 20 else "rifle", from, -10.0, 0.95)
	if r and r.collider == target:
		target.hurt(Guns.LIST.tommy.damage * 0.6, self, false)

func hurt(amount: float, from, head: bool) -> bool:
	if dead: return false
	hp -= amount
	if from: sees = true
	if hp <= 0:
		dead = true
		body.play("death_from_the_front" if randf() < 0.5 else "death_from_back_headshot", 0.1)
		collision_layer = 0
		return true
	return false

# On board the plane, out of sight, to jump out at `at_t` s into the run and land near `land`.
func board(at_t: float, land: Vector3) -> void:
	sky = SkyDrop.new()
	jump_at = at_t
	land_at = land
	visible = false
	collision_layer = 0
	velocity = Vector3.ZERO

func jump_out(at: Vector3, v: Vector3) -> void:
	global_position = at
	visible = true
	collision_layer = 1 << 2
	sky.jump_out(body, v)

func respawn(at: Vector3) -> void:
	sky = null
	body.rotation = Vector3.ZERO
	body.position = Vector3.ZERO
	body.hold("tommy")
	visible = true
	global_position = at
	hp = Guns.MAX_HP
	dead = false
	dead_t = 0.0
	collision_layer = 1 << 2
	body.play("idle_aiming", 0.0)
	_new_goal()
