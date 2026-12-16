# The player: walks, runs, sprints, crouches and jumps on the map's collision (as the web game's controller:
# src/player/controller.js speeds, gravity and jump), a camera over the right shoulder that stops at walls, and
# the two guns (hitscan from the crosshair, as in the web game). Steered by the keyboard and mouse or by the
# touch controls (touch.gd), whichever is used.
class_name Player
extends CharacterBody3D

const SPEED := {"walk": 1.71, "run": 4.2, "sprint": 6.6, "crouch": 1.7}
const GRAVITY := 18.0
const JUMP := 7.6
const RADIUS := 0.3
const HEIGHT := 1.78
const CROUCH_HEIGHT := 1.25

signal died
signal shot_hit(head: bool, killed: bool)

var body := Body.new()
var cam_pivot := Node3D.new()
var arm := SpringArm3D.new()
var cam := Camera3D.new()
var shape := CollisionShape3D.new()
var yaw := 0.0
var pitch := 0.0
var hp := Guns.MAX_HP
var dead := false
var gun := "tommy"
var mag := {}
var reserve := {}
var next_shot := 0.0
var reloading := 0.0
var crouch := false
var aim := false
var kills := 0
var recoil := 0.0
var step_t := 0.0

# What's asked of it this frame (set by main.gd from the keyboard and mouse or the touch controls).
var in_move := Vector2.ZERO # x right, y forward, length up to 1
var in_sprint := false
var in_fire := false
var in_jump := false

var fx: Fx
var sfx: Sfx
var character := "cyborg"
var lite := false
# The drop at the start of a match (sky.gd): riding in the plane, falling, rolling on landing; null on your feet.
var sky: SkyDrop = null

# A different character (the home screen's Character selection): a new body in place of the old.
func set_character(who: String) -> void:
	character = who
	if not is_inside_tree(): return
	body.queue_free()
	body = Body.new()
	add_child(body)
	body.setup(lite, who)
	body.hold(gun)

func _ready() -> void:
	collision_layer = 1 << 2 # people
	collision_mask = 1 # the map
	floor_snap_length = 0.45
	floor_max_angle = deg_to_rad(50)
	var cap := CapsuleShape3D.new()
	cap.radius = RADIUS
	cap.height = HEIGHT
	shape.shape = cap
	shape.position.y = HEIGHT / 2
	add_child(shape)
	add_child(body)
	body.setup(lite, character)
	for g in Guns.LIST:
		mag[g] = Guns.LIST[g].mag
		reserve[g] = Guns.LIST[g].reserve
	body.hold(gun)
	# The camera: up at the shoulders, out to the right, back 2.6 m; the arm shortens at walls.
	cam_pivot.position = Vector3(0, 1.55, 0)
	add_child(cam_pivot)
	cam_pivot.add_child(arm)
	arm.position = Vector3(0.55, 0.15, 0)
	arm.spring_length = 2.6
	arm.collision_mask = 1
	arm.margin = 0.2
	var sph := SphereShape3D.new()
	sph.radius = 0.15
	arm.shape = sph
	arm.add_child(cam)
	cam.fov = 62
	cam.near = 0.05
	cam.far = 900
	cam.current = true

# On board the plane (main.gd keeps you at its seat): out of sight, nothing to hit.
func board() -> void:
	sky = SkyDrop.new()
	body.visible = false
	shape.disabled = true
	velocity = Vector3.ZERO
	crouch = false
	aim = false
	reloading = 0.0

# Out of the plane, at its speed (the air slows you).
func jump_out(v: Vector3) -> void:
	if not sky or sky.phase != "plane": return
	shape.disabled = false
	sky.jump_out(body, v)
	sfx.play("step", global_position, -6.0)

func look(dx: float, dy: float) -> void:
	yaw -= dx
	pitch = clampf(pitch - dy, deg_to_rad(-70), deg_to_rad(65))

func set_gun(g: String) -> void:
	if g == gun or dead: return
	gun = g
	reloading = 0.0
	body.hold(gun)
	next_shot = 0.25

func reload() -> void:
	var G: Dictionary = Guns.LIST[gun]
	if reloading > 0 or mag[gun] >= G.mag or reserve[gun] <= 0 or dead: return
	reloading = G.reload
	sfx.play("reload", global_position + Vector3.UP, -4.0)
	body.play("reloading", 0.1, 1.6)

func _physics_process(dt: float) -> void:
	if dead:
		velocity.y -= GRAVITY * dt
		velocity.x = move_toward(velocity.x, 0, 20 * dt)
		velocity.z = move_toward(velocity.z, 0, 20 * dt)
		move_and_slide()
		return
	rotation.y = yaw
	cam_pivot.rotation.x = pitch
	# The camera further back on the plane and in the fall, to see the ground coming.
	arm.spring_length = lerpf(arm.spring_length, (9.0 if sky.phase == "plane" else 4.2) if sky else 2.6, minf(1.0, 3 * dt))
	if sky:
		if sky.phase == "plane": return # (Jump: main.gd puts you out)
		yaw = sky.update(dt, self, body, in_move, yaw, in_jump)
		in_jump = false
		rotation.y = yaw
		if sky.phase == "":
			sky = null
			body.hold(gun)
		return
	var target_h := CROUCH_HEIGHT if crouch else HEIGHT
	(shape.shape as CapsuleShape3D).height = lerpf((shape.shape as CapsuleShape3D).height, target_h, 12 * dt)
	shape.position.y = (shape.shape as CapsuleShape3D).height / 2
	cam_pivot.position.y = lerpf(cam_pivot.position.y, 1.0 if crouch else 1.55, 10 * dt)
	var m := in_move.limit_length(1.0)
	var gait := "crouch" if crouch else ("sprint" if in_sprint and m.y > 0.5 and not aim else ("run" if m.length() > 0.55 else "walk"))
	var speed: float = SPEED[gait] * (m.length() if gait != "walk" and gait != "crouch" else minf(1.0, m.length() * 2.0))
	if aim: speed = minf(speed, 2.4)
	if reloading > 0: speed = minf(speed, 3.0)
	var basis_y := Basis(Vector3.UP, yaw)
	var want := basis_y * Vector3(m.x, 0, -m.y).normalized() * speed if m.length() > 0.05 else Vector3.ZERO
	var acc := 30.0 if is_on_floor() else 6.0
	velocity.x = move_toward(velocity.x, want.x, acc * dt)
	velocity.z = move_toward(velocity.z, want.z, acc * dt)
	if is_on_floor():
		if in_jump:
			velocity.y = JUMP
			crouch = false
	else:
		velocity.y -= GRAVITY * dt
	in_jump = false
	move_and_slide()
	# Footsteps.
	var hv := Vector2(velocity.x, velocity.z).length()
	if is_on_floor() and hv > 1.0:
		step_t -= dt * hv
		if step_t <= 0:
			step_t = 1.6
			sfx.play("step", global_position, -14.0 if crouch else -8.0)
	var local := Vector2(m.x, m.y) if m.length() > 0.05 else Vector2.ZERO
	if reloading > 0:
		reloading -= dt
		if reloading <= 0:
			var G: Dictionary = Guns.LIST[gun]
			var take: int = mini(G.mag - mag[gun], reserve[gun])
			mag[gun] += take
			reserve[gun] -= take
	if reloading <= 0 or not is_on_floor():
		body.move(local, hv, crouch, not is_on_floor(), velocity.y)
	_shoot(dt)
	if global_position.y < -40: hurt(1000, null, false)

func _shoot(dt: float) -> void:
	next_shot -= dt
	recoil = move_toward(recoil, 0.0, dt * 0.08)
	if not in_fire or next_shot > 0 or reloading > 0 or sky: return
	var G: Dictionary = Guns.LIST[gun]
	if mag[gun] <= 0:
		reload()
		return
	next_shot = G.interval
	if not G.auto: in_fire = false
	mag[gun] -= 1
	# From the crosshair (the camera's centre) into the world; the tracer from the muzzle to what it hit.
	var space := get_world_3d().direct_space_state
	var vp := get_viewport().get_visible_rect().size
	var from := cam.project_ray_origin(vp / 2)
	var spread: float = G.spread * (0.4 if aim else 1.0) * (1.6 if Vector2(velocity.x, velocity.z).length() > 2.0 else 1.0)
	var dir := (cam.project_ray_normal(vp / 2) + Vector3(randf_range(-1, 1), randf_range(-1, 1), randf_range(-1, 1)) * spread).normalized()
	var q := PhysicsRayQueryParameters3D.create(from + dir * 0.3, from + dir * Guns.RANGE, (1 << 1) | (1 << 2), [get_rid()])
	var r := space.intersect_ray(q)
	var to: Vector3 = r.position if r else from + dir * Guns.RANGE
	fx.shot(body.muzzle.global_position, to, not r.is_empty())
	sfx.play(G.sound, null, -6.0)
	look(0, -G.kick * (0.5 if aim else 1.0)) # (the kick: the view climbs a little)
	pitch = clampf(pitch, deg_to_rad(-70), deg_to_rad(65))
	if r and r.collider and r.collider.has_method("hurt"):
		var head: bool = to.y > r.collider.global_position.y + 1.45
		var killed: bool = r.collider.hurt(G.damage * (Guns.HEAD_MULT if head else 1.0), self, head)
		sfx.play("head" if head else "hit", null, -8.0)
		if killed: kills += 1
		shot_hit.emit(head, killed)

func hurt(amount: float, from, head: bool) -> bool:
	if dead: return false
	hp -= amount
	sfx.play("hurt", null, -6.0)
	if hp <= 0:
		hp = 0
		dead = true
		body.play("death_from_the_front", 0.1)
		died.emit()
		return true
	return false

func respawn(at: Vector3) -> void:
	sky = null
	body.visible = true
	body.rotation = Vector3.ZERO
	body.position = Vector3.ZERO
	body.hold(gun)
	shape.disabled = false
	global_position = at
	velocity = Vector3.ZERO
	hp = Guns.MAX_HP
	dead = false
	for g in Guns.LIST:
		mag[g] = Guns.LIST[g].mag
		reserve[g] = Guns.LIST[g].reserve
	body.play("idle_aiming", 0.0)
