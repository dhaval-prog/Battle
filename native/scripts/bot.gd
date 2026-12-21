# A CPU soldier (as the web game's ai/enemy.js and ai/teams.js). It comes down from the plane with nothing, runs
# for the nearest gun (in a crate, which opens as it walks up, or lying about) and takes it with any grenades
# beside it. Then it goes for a foe: whoever hit it in the last 3 s, else the nearest it can see, else the
# nearest; chooses again every half second or so. Seeing its foe (a ray from its eyes to their chest that no wall
# or Red Smoke stops) it strafes and fires its gun as that gun fires (the shotgun's pellets close in, a rocket,
# the sniper's single shots), less accurate further off and at a faster target, and now and then throws a frag.
# A teammate of yours (Blue, in a team match) keeps near you when it has nothing to fight, and wears a name tag.
# Shots and blasts from its own side don't hurt it. Wears the light model (half the textures).
class_name Bot
extends CharacterBody3D

signal died(by)

const GRAVITY := 18.0
const SEE := 70.0 # m (TEAM.sight)
const SPEED := 3.6
const PICK := 0.5 # s between choosing a foe (TEAM.pick)
const GRUDGE := 3.0 # s it keeps going for whoever hit it (TEAM.grudge)
const FOLLOW := 22.0 # m: a teammate further than this from you comes back to you (TEAM.follow)
const GRAB := 1.1 # m: near enough a gun to take it

var body := Body.new()
var hp := Guns.MAX_HP
var dead := false
var team := "red"
var pname := "Bot"
var kills := 0
var gun := "" # (in its hands; "" until it finds one)
var mag := 0
var reserve := 0
var reloading := 0.0
var grenades := 0
var target: Node3D = null
var foes: Array = [] # (everyone on the other side: main.gd sets it)
var leader: Node3D = null # (a teammate: you, kept near)
var hit_by: Node3D = null
var hit_t := 99.0
var fired_t := 99.0 # (s since it last fired: the map shows it then)
var pick_t := 0.0
var nade_t := 3.0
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
var fx: Fx
var sfx: Sfx
var world: World
var thr: Throwables
var loot: Loot
var tag: Label3D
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
	body.hold("")
	tag = Label3D.new()
	tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	tag.no_depth_test = true
	tag.fixed_size = true
	tag.pixel_size = 0.0011
	tag.font_size = 30
	tag.outline_size = 8
	tag.position.y = 2.15
	tag.modulate = Color("#7fb4ff")
	tag.visible = false
	add_child(tag)
	_new_goal()

# Its side and name for a new match (a Blue one shows its name over its head).
func join(side: String, who: String) -> void:
	team = side
	pname = who
	kills = 0
	tag.text = who
	tag.visible = side == "blue"

func alive() -> bool: return not dead and is_inside_tree() and process_mode != Node.PROCESS_MODE_DISABLED

func _new_goal() -> void:
	if points.is_empty(): return
	goal = points[randi() % points.size()]

static func _flat(a: Vector3, b: Vector3) -> float: return Vector2(a.x - b.x, a.z - b.z).length()

func _physics_process(dt: float) -> void:
	hit_t += dt
	fired_t += dt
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
			body.hold(gun)
		return
	if reloading > 0:
		reloading -= dt
		if reloading <= 0:
			var n := mini(Guns.LIST[gun].mag, reserve)
			mag = n
			reserve -= n
	# Who it goes for.
	pick_t -= dt
	if pick_t <= 0 or not _up(target):
		pick_t = PICK * randf_range(0.8, 1.2)
		target = _choose()
	think -= dt
	if think <= 0:
		think = 0.2
		sees = _can_see(target)
	var want := Vector3.ZERO
	var item: Node3D = _gun_to_take() if gun == "" else null
	if item:
		# No gun: to the nearest, and take it (with any grenades beside it).
		if _flat(item.global_position, global_position) < GRAB and item.visible: _take(item)
		else: want = _toward(item.global_position, SPEED * 1.15, dt)
	elif gun != "" and sees and _up(target):
		var d := target.global_position - global_position
		d.y = 0
		var dist := d.length()
		rotation.y = lerp_angle(rotation.y, atan2(-d.x, -d.z), minf(1.0, 8 * dt))
		var side := Basis(Vector3.UP, rotation.y) * Vector3(strafe, 0, 0)
		want = side * 2.2
		var G: Dictionary = Guns.LIST[gun]
		var keep: float = G.get("range", 40.0) * 0.6 # (the shotgun goes in close)
		if dist > keep: want += d.normalized() * 2.4
		if randf() < dt * 0.6: strafe = -strafe
		_fire(dt, dist)
		nade_t -= dt
		if nade_t <= 0:
			nade_t = randf_range(4.0, 9.0)
			if grenades > 0 and dist > 8 and dist < 25 and randf() < 0.5: _throw(target.global_position)
	else:
		burst = 0
		# Nothing in sight: a teammate comes back to you if far off; otherwise toward its foe, or about.
		if leader and _up(leader) and _flat(leader.global_position, global_position) > FOLLOW:
			want = _toward(leader.global_position, SPEED * 1.2, dt)
		elif _up(target) and gun != "":
			want = _toward(target.global_position, SPEED, dt)
		else:
			if _flat(goal, global_position) < 1.5: _new_goal()
			want = _toward(goal, SPEED, dt)
	velocity.x = move_toward(velocity.x, want.x, 20 * dt)
	velocity.z = move_toward(velocity.z, want.z, 20 * dt)
	velocity.y = 0.0 if is_on_floor() else velocity.y - GRAVITY * dt
	move_and_slide()
	# Stuck on something: somewhere else a while.
	stuck_t += dt
	if stuck_t > 1.2:
		if global_position.distance_to(last_pos) < 0.5 and not sees:
			_new_goal()
			target = null
			pick_t = 2.5
		last_pos = global_position
		stuck_t = 0.0
	var local := Basis(Vector3.UP, -rotation.y) * Vector3(velocity.x, 0, velocity.z)
	body.move(Vector2(local.x, -local.z), Vector2(velocity.x, velocity.z).length(), false, not is_on_floor(), velocity.y)
	if global_position.y < -40: hurt(1000, null, false)

func _toward(p: Vector3, speed: float, dt: float) -> Vector3:
	var to := p - global_position
	to.y = 0
	if to.length() < 0.3: return Vector3.ZERO
	var w := to.normalized() * speed
	rotation.y = lerp_angle(rotation.y, atan2(-w.x, -w.z), minf(1.0, 6 * dt))
	return w

static func _up(n) -> bool:
	if not n or not is_instance_valid(n) or n.dead or not n.visible: return false
	return not (n.sky and n.sky.phase == "plane")

# Whoever hit it lately; else the nearest it can see; else the nearest.
func _choose() -> Node3D:
	if hit_t < GRUDGE and _up(hit_by) and hit_by in foes: return hit_by
	var seen: Node3D = null
	var seen_d := INF
	var near: Node3D = null
	var near_d := INF
	for f in foes:
		if not _up(f): continue
		var d := _flat(f.global_position, global_position)
		if d < near_d:
			near_d = d
			near = f
		if d < seen_d and _can_see(f):
			seen_d = d
			seen = f
	return seen if seen else near

# The nearest gun lying about or in a crate (unopened ones too: walking up opens them).
func _gun_to_take() -> Node3D:
	if not loot: return null
	var best: Node3D = null
	var bd := INF
	for it in loot.items:
		if not is_instance_valid(it) or not it.get_meta("id") in Guns.LIST: continue
		var d := _flat(it.global_position, global_position) + absf(it.global_position.y - global_position.y) * 3.0
		if d < bd:
			bd = d
			best = it
	return best

func _take(it: Node3D) -> void:
	gun = loot.take(it)
	var G: Dictionary = Guns.LIST[gun]
	mag = G.mag
	reserve = G.reserve
	body.hold(gun)
	sfx.play("pick", global_position, -8.0)
	for o in loot.items.duplicate():
		if is_instance_valid(o) and o.visible and o.get_meta("id") == "grenades" and _flat(o.global_position, global_position) < Loot.REACH:
			loot.take(o)
			grenades += 2

func _eyes() -> Vector3: return global_position + Vector3.UP * 1.6

func _can_see(f: Node3D) -> bool:
	if not _up(f): return false
	var to := f.global_position + Vector3.UP * 1.2
	if _eyes().distance_to(to) > SEE: return false
	if thr and thr.blocks(_eyes(), to): return false # (nobody sees through Red Smoke)
	var q := PhysicsRayQueryParameters3D.create(_eyes(), to, 1 << 1)
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()

# Its gun's way of firing: bursts from the automatic ones, single shots from the rest.
func _fire(dt: float, dist: float) -> void:
	fire_t -= dt
	if fire_t > 0 or reloading > 0: return
	var G: Dictionary = Guns.LIST[gun]
	if dist > G.get("range", SEE): return
	if mag <= 0:
		if reserve > 0:
			reloading = G.reload
			body.play("reloading", 0.1, 1.6)
		else:
			gun = "" # (out of rounds: off to find another)
			body.hold("")
		return
	if G.auto:
		if burst <= 0:
			burst = randi_range(3, 6)
			fire_t = randf_range(0.5, 1.1) # (a pause between bursts)
			return
		burst -= 1
		fire_t = maxf(G.interval, 0.12)
	else:
		fire_t = maxf(G.interval, 0.45) + randf_range(0.1, 0.5)
	mag -= 1
	fired_t = 0.0
	var tv := Vector2(target.velocity.x, target.velocity.z).length()
	var good := 1.6 if gun == "sniper" else 1.0
	var chance := clampf((0.55 - dist * 0.008 - tv * 0.04) * good, 0.08, 0.7)
	var from := body.muzzle.global_position
	sfx.play(G.sound if dist < 20 else "far", from, -10.0, 0.95)
	if G.get("rocket", false):
		var at := target.global_position + Vector3.UP * 0.6 + Vector3(randf_range(-1, 1), 0, randf_range(-1, 1)) * dist * 0.04
		thr.rocket(from, (at - from).normalized(), self)
		fx.shot(from, from, false)
		return
	for i in G.get("pellets", 1):
		var aim := target.global_position + Vector3.UP * randf_range(0.9, 1.6)
		if randf() >= chance: aim += Vector3(randf_range(-1.2, 1.2), randf_range(-0.4, 0.8), randf_range(-1.2, 1.2))
		var q := PhysicsRayQueryParameters3D.create(from, from + (aim - from).normalized() * G.get("range", Guns.RANGE), (1 << 1) | (1 << 2), [get_rid()])
		var r := get_world_3d().direct_space_state.intersect_ray(q)
		var to: Vector3 = r.position if r else aim
		fx.shot(from, to, not r.is_empty(), G.get("beam", Color(0, 0, 0, 0)), i == 0)
		if r and r.collider and r.collider.has_method("hurt") and r.collider in foes:
			# (at you: most of the gun's damage; at another CPU soldier, 9-13 a hit as in the web game)
			var dmg: float = G.damage * 0.6 if r.collider is Player else randf_range(9, 13) * (G.damage / 22.0)
			if r.collider.hurt(dmg, self, false): kills += 1

# A frag lobbed to land by `at` (in the air about a second).
func _throw(at: Vector3) -> void:
	grenades -= 1
	var from := global_position + Vector3.UP * 1.6
	var d := at - from
	var flat := Vector2(d.x, d.z).length()
	var t := clampf(flat / 14.0, 0.5, 1.6)
	var v := Vector3(d.x / t, (d.y + 0.5 * Throwables.GRAVITY * t * t) / t, d.z / t)
	thr.throw("frag", from, v, self)
	body.play("toss_grenade", 0.1, 1.4)

func add_kill() -> void:
	kills += 1

func hurt(amount: float, from, head: bool) -> bool:
	if dead: return false
	if from and from != self and "team" in from and from.team == team: return false # (no friendly fire)
	hp -= amount
	if from and from != self:
		sees = true
		hit_by = from
		hit_t = 0.0
	if hp <= 0:
		dead = true
		dead_t = 0.0
		body.play("death_from_the_front" if randf() < 0.5 else "death_from_back_headshot", 0.1)
		collision_layer = 0
		tag.visible = false
		died.emit(from)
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

# Back at `at`, empty-handed (as everyone starts).
func respawn(at: Vector3) -> void:
	sky = null
	body.rotation = Vector3.ZERO
	body.position = Vector3.ZERO
	gun = ""
	mag = 0
	reserve = 0
	reloading = 0.0
	grenades = 0
	target = null
	hit_by = null
	hit_t = 99.0
	body.hold("")
	visible = true
	global_position = at
	hp = Guns.MAX_HP
	dead = false
	dead_t = 0.0
	collision_layer = 1 << 2
	tag.visible = team == "blue"
	body.play("idle_aiming", 0.0)
	_new_goal()
