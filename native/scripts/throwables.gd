# What flies and goes off (as the web game's weapons/grenades.js, projectiles.js and fx/redSmoke.js): frag
# grenades that bounce and roll and go off when the fuse runs out; Red Smoke canisters that pour thick red smoke
# for a while (nobody sees through it); rockets that fly straight, slowly, trailing smoke, and go off on the
# first thing they meet. A blast hurts everyone near (Guns.blast).
class_name Throwables
extends Node3D

const GRAVITY := 9.81
const DRAG := 0.04
const FUSE := 3.5 # s
const BOUNCE := 0.38
const ROCKET_SPEED := 26.0
const ROCKET_RANGE := 150.0
# Red Smoke (fx/redSmoke.js RED_SMOKE): s it pours out, puffs a second, s a puff lasts, a puff's size (m).
const SMOKE_BURN := 16.0
const SMOKE_RATE := 38.0
const SMOKE_LIFE := 11.0
const SMOKE_SIZE := 4.2

var fx: Fx
var sfx: Sfx
var people: Array = [] # (whoever a blast can hurt: the player and the bots; main.gd sets it)
var mobile := false
var live := [] # { kind, node, vel, t, by, rest }
var smokes := [] # { at, t, parts } (pouring or hanging)
var _grenade_scene: PackedScene
var _smoke_scene: PackedScene

func _ready() -> void:
	_grenade_scene = load("res://assets/models/grenade.glb")
	_smoke_scene = load("res://assets/items/smokes.glb")

func _model(scene: PackedScene, size: float) -> Node3D:
	var holder := Node3D.new()
	var m: Node3D = scene.instantiate()
	holder.add_child(m)
	var b := Loot._bounds(m)
	var k := size / maxf(0.01, maxf(b.size.x, maxf(b.size.y, b.size.z)))
	m.scale = Vector3.ONE * k
	m.position = -b.get_center() * k
	add_child(holder)
	return holder

# A grenade thrown from `at` at `vel` ("frag" or "smoke"), by `by`.
func throw(kind: String, at: Vector3, vel: Vector3, by) -> void:
	var n := _model(_grenade_scene if kind == "frag" else _smoke_scene, 0.2 if kind == "frag" else 0.16)
	n.global_position = at
	live.append({"kind": kind, "node": n, "vel": vel, "t": FUSE if kind == "frag" else 1.6, "by": by})
	sfx.play("throw", at, -6.0)

# A rocket from `at` along `dir`, by `by` (not hitting them).
func rocket(at: Vector3, dir: Vector3, by) -> void:
	var n := Node3D.new()
	var body := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = 0.06
	cm.height = 0.55
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.35, 0.38, 0.3)
	cm.material = mat
	body.mesh = cm
	body.rotation.x = PI / 2
	n.add_child(body)
	var glow := OmniLight3D.new()
	glow.light_color = Color(1, 0.6, 0.3)
	glow.light_energy = 2.0
	glow.omni_range = 3.0
	n.add_child(glow)
	add_child(n)
	n.global_position = at
	n.look_at(at + dir, Vector3.UP if absf(dir.y) < 0.99 else Vector3.RIGHT)
	live.append({"kind": "rocket", "node": n, "vel": dir.normalized() * ROCKET_SPEED, "t": ROCKET_RANGE / ROCKET_SPEED, "by": by, "puff": 0.0})

func clear() -> void:
	for g in live: g.node.queue_free()
	for s in smokes: s.parts.queue_free()
	live.clear()
	smokes.clear()

func _physics_process(dt: float) -> void:
	var space := get_world_3d().direct_space_state
	for i in range(live.size() - 1, -1, -1):
		var g: Dictionary = live[i]
		var n: Node3D = g.node
		var p := n.global_position
		g.t -= dt
		if g.kind == "rocket":
			var to: Vector3 = p + g.vel * dt
			var ex := []
			if g.by and g.by is CollisionObject3D: ex.append(g.by.get_rid())
			var r := space.intersect_ray(PhysicsRayQueryParameters3D.create(p, to, 1 | (1 << 1) | (1 << 2), ex))
			# (its smoke trail)
			g.puff += dt * 30.0
			while g.puff >= 1.0:
				g.puff -= 1.0
				fx.puff(p - g.vel.normalized() * 0.35, Color(0.85, 0.85, 0.82, 0.55), randf_range(0.25, 0.4), 1.6)
			if r or g.t <= 0:
				_boom(r.position if r else to, g.by)
				n.queue_free()
				live.remove_at(i)
				continue
			n.global_position = to
			continue
		# A grenade: falling, a little air drag, bouncing off what it meets, rolling to a stop.
		if not g.get("rest", false):
			g.vel.y -= GRAVITY * dt
			g.vel *= 1.0 - DRAG * dt
			var to: Vector3 = p + g.vel * dt
			var r := space.intersect_ray(PhysicsRayQueryParameters3D.create(p, to + g.vel.normalized() * 0.05, 1))
			if r:
				var nrm: Vector3 = r.normal
				g.vel = g.vel.bounce(nrm) * BOUNCE
				g.vel -= nrm * nrm.dot(g.vel) * 0.3 # (more of the bounce lost into the ground)
				to = r.position + nrm * 0.05
				if nrm.y > 0.6 and g.vel.length() < 0.6: g.rest = true
			n.global_position = to
			n.rotate_x(dt * g.vel.length() * 3.0)
		if g.t <= 0:
			if g.kind == "frag": _boom(n.global_position, g.by)
			else: _pour(n.global_position)
			n.queue_free()
			live.remove_at(i)
	# The smoke: pouring for a while, then hanging and thinning out.
	for i in range(smokes.size() - 1, -1, -1):
		var s: Dictionary = smokes[i]
		s.t += dt
		if s.t > SMOKE_BURN: s.parts.emitting = false
		if s.t > SMOKE_BURN + SMOKE_LIFE + 1.0:
			s.parts.queue_free()
			smokes.remove_at(i)

func _boom(at: Vector3, by) -> void:
	fx.explosion(at)
	sfx.play("boom", at, 4.0)
	for p in people:
		if not is_instance_valid(p) or p.dead or not p.visible: continue
		var d: float = (p.global_position + Vector3.UP * 1.1).distance_to(at)
		var dmg := Guns.blast(d)
		if dmg > 0:
			var killed: bool = p.hurt(dmg, by, false)
			if killed and by and by.has_method("add_kill"): by.add_kill()

func _pour(at: Vector3) -> void:
	sfx.play("hiss", at, -2.0)
	var parts := CPUParticles3D.new()
	add_child(parts)
	parts.global_position = at + Vector3.UP * 0.2
	var q := QuadMesh.new()
	q.size = Vector2.ONE
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.billboard_mode = BaseMaterial3D.BILLBOARD_PARTICLES
	m.vertex_color_use_as_albedo = true
	m.albedo_texture = _soft()
	q.material = m
	parts.mesh = q
	var rate := SMOKE_RATE * (0.35 if mobile else 1.0)
	parts.amount = int(rate * SMOKE_LIFE)
	parts.lifetime = SMOKE_LIFE
	parts.randomness = 0.3
	parts.direction = Vector3.UP
	parts.spread = 80.0
	parts.initial_velocity_min = 0.6
	parts.initial_velocity_max = 2.2
	parts.gravity = Vector3(0, 0.05, 0)
	parts.damping_min = 0.4
	parts.damping_max = 0.8
	parts.scale_amount_min = SMOKE_SIZE * 0.6
	parts.scale_amount_max = SMOKE_SIZE * 1.15
	var curve := Curve.new()
	curve.add_point(Vector2(0, 0.25))
	curve.add_point(Vector2(0.3, 1.0))
	curve.add_point(Vector2(1, 1.2))
	parts.scale_amount_curve = curve
	var grad := Gradient.new()
	grad.set_color(0, Color(0.75, 0.04, 0.05, 0.0))
	grad.set_color(1, Color(0.9, 0.35, 0.35, 0.0))
	grad.add_point(0.08, Color(0.72, 0.03, 0.04, 0.85))
	grad.add_point(0.7, Color(0.85, 0.2, 0.2, 0.6))
	parts.color_ramp = grad
	parts.emitting = true
	smokes.append({"at": at, "t": 0.0, "parts": parts})

# Does Red Smoke stand between `a` and `b`? (Nobody sees through it: the CPU soldiers' sight.)
func blocks(a: Vector3, b: Vector3) -> bool:
	for s in smokes:
		var age: float = s.t
		if age > SMOKE_BURN + SMOKE_LIFE * 0.7: continue
		var r := minf(4.5, 1.0 + age * 0.8)
		var c: Vector3 = s.at + Vector3.UP * 1.2
		var ab := b - a
		var k := clampf((c - a).dot(ab) / maxf(ab.length_squared(), 1e-4), 0.0, 1.0)
		if (a + ab * k).distance_to(c) < r: return true
	return false

static var _soft_tex: Texture2D
static func _soft() -> Texture2D:
	if _soft_tex: return _soft_tex
	var img := Image.create(64, 64, false, Image.FORMAT_RGBA8)
	for y in 64:
		for x in 64:
			var d := Vector2(x - 31.5, y - 31.5).length() / 32.0
			var a := clampf(1.0 - d, 0.0, 1.0)
			img.set_pixel(x, y, Color(1, 1, 1, a * a * (0.8 + randf() * 0.2)))
	_soft_tex = ImageTexture.create_from_image(img)
	return _soft_tex
