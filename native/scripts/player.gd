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
var gun := "" # (in the hands: slots[active], "" for none)
var slots := ["", ""] # (two guns carried, as in the web game)
var active := 0
var mag := {}
var reserve := {}
var scope := {} # gun -> the scope fitted to it (4 or 8; the sniper's own 4x unless an 8x is fitted)
var spare_scope := 0 # (a scope found that fits neither gun carried: kept for one that does)
var grenades := 0
var smokes := 0
var bandages := 0
var heals_used := 0
var nade := "frag" # (which a throw throws: "frag" or "smoke"; B switches)
var healing := 0.0 # (s left of a med inject going in)
var thr: Throwables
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

# Gun 1 or 2 (or the other one: -1).
func use_slot(i: int) -> void:
	if i < 0: i = 1 - active
	if dead or slots[i] == "" or i == active and gun == slots[i]: return
	active = i
	_hold()

func _hold() -> void:
	gun = slots[active]
	reloading = 0.0
	aim = aim and gun != ""
	body.hold(gun)
	next_shot = 0.25

# What's been picked up (loot.gd ids): a gun into an empty slot or in place of the one in the hands (that one
# put down: its id is given back); a scope onto a gun it fits; supplies added. "" if nothing is put down.
func pick(id: String) -> String:
	sfx.play("pick", null, -8.0)
	if id in Guns.LIST:
		var G: Dictionary = Guns.LIST[id]
		if id in slots:
			# (one already carried: its rounds taken, and it in the hands)
			reserve[id] += G.reserve
			active = slots.find(id)
			_hold()
			return ""
		var put := ""
		var i := slots.find("")
		if i == -1:
			i = active
			put = slots[i]
		slots[i] = id
		mag[id] = G.mag
		reserve[id] = G.reserve
		active = i
		_hold()
		if spare_scope and spare_scope in G.get("scopes", []):
			scope[id] = spare_scope
			spare_scope = 0
		return put
	var T: Dictionary = Loot.THINGS[id]
	if T.has("give"):
		set(T.give, get(T.give) + T.n)
		return ""
	# A scope: onto the gun in the hands if it fits, else the other gun, else kept spare.
	for g in [gun, slots[1 - active]]:
		if g != "" and T.mag in Guns.LIST[g].get("scopes", []) and scope.get(g, 0) < T.mag:
			scope[g] = T.mag
			return ""
	if spare_scope < T.mag: spare_scope = T.mag
	return ""

# The magnification of the gun in the hands' sight (0: none, iron sights).
func sight() -> int:
	if gun == "": return 0
	return scope.get(gun, Guns.LIST[gun].get("scope", 0))

# Aiming down a scope: the view through it, not over the shoulder.
func scoped() -> bool: return aim and sight() > 0 and not sky

func aim_fov() -> float:
	if not aim or gun == "": return 62.0
	var m := sight()
	return 62.0 / (m * 1.1) if m > 0 else 45.0

func reload() -> void:
	if gun == "": return
	var G: Dictionary = Guns.LIST[gun]
	if reloading > 0 or mag[gun] >= G.mag or reserve[gun] <= 0 or dead or healing > 0: return
	reloading = G.reload
	sfx.play("reload", global_position + Vector3.UP, -4.0)
	body.play("reloading", 0.1, 1.6)

# A grenade (frag or Red Smoke, whichever is chosen) thrown where you look.
func throw_nade() -> void:
	if dead or sky or healing > 0: return
	var kind := nade
	if kind == "frag" and grenades <= 0 and smokes > 0: kind = "smoke"
	if kind == "smoke" and smokes <= 0 and grenades > 0: kind = "frag"
	if (kind == "frag" and grenades <= 0) or (kind == "smoke" and smokes <= 0): return
	if kind == "frag": grenades -= 1
	else: smokes -= 1
	var dir := -cam.global_transform.basis.z
	var at := global_position + Vector3.UP * 1.6 + Basis(Vector3.UP, yaw) * Vector3(0.3, 0, -0.4)
	thr.throw(kind, at, (dir + Vector3.UP * 0.25).normalized() * 14.0 + velocity * 0.5, self)
	body.play("toss_grenade", 0.1, 1.4)

# A med inject: two seconds to take it out and put it in, then 15 back (five a life at most).
func heal() -> void:
	if dead or sky or healing > 0 or bandages <= 0 or hp >= Guns.MAX_HP or heals_used >= Guns.HEAL_COUNT: return
	healing = Guns.HEAL_TIME
	reloading = 0.0
	aim = false
	sfx.play("inject", null, -6.0)

# Nothing carried (the start of a match, as in the web game: everything is found).
func empty_handed() -> void:
	slots = ["", ""]
	active = 0
	mag.clear()
	reserve.clear()
	scope.clear()
	spare_scope = 0
	grenades = 0
	smokes = 0
	bandages = 0
	_hold()

func add_kill() -> void:
	kills += 1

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
	arm.spring_length = lerpf(arm.spring_length, (9.0 if sky.phase == "plane" else 4.2) if sky else (0.0 if scoped() else 2.6), minf(1.0, (20.0 if scoped() else 3.0) * dt))
	arm.position.x = lerpf(arm.position.x, 0.0 if scoped() else 0.55, minf(1.0, 20 * dt))
	if sky:
		body.visible = sky.phase != "plane"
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
	if healing > 0: speed = minf(speed, 1.7)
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
	if healing > 0:
		healing -= dt
		if healing <= 0 and not dead:
			bandages -= 1
			heals_used += 1
			hp = minf(Guns.MAX_HP, hp + Guns.HEAL_HP)
	# Looking down a scope: the view from the eye (the body out of it).
	body.visible = not scoped()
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
	if gun == "" or not in_fire or next_shot > 0 or reloading > 0 or healing > 0 or sky: return
	var G: Dictionary = Guns.LIST[gun]
	if mag[gun] <= 0:
		reload()
		return
	next_shot = G.interval
	if not G.auto: in_fire = false
	mag[gun] -= 1
	# From the crosshair (the camera's centre) into the world; the tracer from the muzzle to what it hit.
	var vp := get_viewport().get_visible_rect().size
	var from := cam.project_ray_origin(vp / 2)
	var moving := Vector2(velocity.x, velocity.z).length() > 2.0
	var spread: float = (G.get("aim_spread", G.spread * 0.4) if aim else G.spread) * (1.6 if moving else 1.0)
	sfx.play(G.sound, null, -6.0)
	look(0, -G.kick * (0.5 if aim else 1.0)) # (the kick: the view climbs a little)
	pitch = clampf(pitch, deg_to_rad(-70), deg_to_rad(65))
	var fwd := cam.project_ray_normal(vp / 2)
	if G.get("rocket", false):
		# (the rocket leaves the tube toward what the crosshair is on)
		var aim_r := get_world_3d().direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(from + fwd * 0.3, from + fwd * Guns.RANGE, 1 | (1 << 1) | (1 << 2), [get_rid()]))
		var tgt: Vector3 = aim_r.position if aim_r else from + fwd * Guns.RANGE
		var m := body.muzzle.global_position
		thr.rocket(m, (tgt - m).normalized(), self)
		fx.shot(m, m, false)
		return
	for i in G.get("pellets", 1):
		var cone: float = G.get("cone", 0.0)
		var dir := (fwd + Vector3(randf_range(-1, 1), randf_range(-1, 1), randf_range(-1, 1)) * (spread + cone)).normalized()
		_ray(from, dir, G, G.get("range", Guns.RANGE), i == 0)

# One round (or pellet) along `dir`: what it hits is hurt (twice and more to the head).
func _ray(from: Vector3, dir: Vector3, G: Dictionary, reach: float, flash: bool) -> void:
	var q := PhysicsRayQueryParameters3D.create(from + dir * 0.3, from + dir * reach, (1 << 1) | (1 << 2), [get_rid()])
	var r := get_world_3d().direct_space_state.intersect_ray(q)
	var to: Vector3 = r.position if r else from + dir * reach
	fx.shot(body.muzzle.global_position, to, not r.is_empty(), G.get("beam", Color(0, 0, 0, 0)), flash)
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
	healing = 0.0
	heals_used = 0
	body.play("idle_aiming", 0.0)
