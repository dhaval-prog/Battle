# Shot effects: a muzzle flash (a light and a bright star), a tracer from the muzzle to where it hit, and a puff
# where it hit. Few nodes, reused: a phone draws each as one small mesh for a few frames.
class_name Fx
extends Node3D

var _flash_mat := StandardMaterial3D.new()
var _tracer_mat := StandardMaterial3D.new()
var _puff_mat := StandardMaterial3D.new()
var _quad := QuadMesh.new()
var _beam := BoxMesh.new()

func _ready() -> void:
	for m in [_flash_mat, _tracer_mat, _puff_mat]:
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
		m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
		m.cull_mode = BaseMaterial3D.CULL_DISABLED
		m.no_depth_test = false
	_flash_mat.albedo_color = Color(1.0, 0.75, 0.35, 1.0)
	_flash_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	_tracer_mat.albedo_color = Color(1.0, 0.85, 0.5, 0.9)
	_puff_mat.albedo_color = Color(0.9, 0.85, 0.75, 0.6)
	_puff_mat.blend_mode = BaseMaterial3D.BLEND_MODE_MIX
	_puff_mat.billboard_mode = BaseMaterial3D.BILLBOARD_ENABLED
	_quad.size = Vector2(0.35, 0.35)
	_beam.size = Vector3(0.025, 0.025, 1.0)

# beam: the energy cannon's bolt colour (alpha 0: an ordinary tracer); flash: the muzzle flash (one a shot).
func shot(from: Vector3, to: Vector3, hit: bool, beam := Color(0, 0, 0, 0), flash := true) -> void:
	if beam.a > 0:
		_bolt(from, to, beam)
		if hit: _hitpuff(to)
		return
	if flash: _flash(from)
	_tracer(from, to)
	if hit: _hitpuff(to)

func _bolt(from: Vector3, to: Vector3, c: Color) -> void:
	var t := MeshInstance3D.new()
	t.mesh = _beam
	var m: StandardMaterial3D = _tracer_mat.duplicate()
	m.albedo_color = c
	t.material_override = m
	t.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(t)
	var d := from.distance_to(to)
	t.look_at_from_position(from.lerp(to, 0.5), to, Vector3.UP if absf((to - from).normalized().y) < 0.99 else Vector3.RIGHT)
	t.scale = Vector3(2.2, 2.2, d)
	_die(t, 0.05)
	var l := OmniLight3D.new()
	l.light_color = c
	l.light_energy = 1.5
	l.omni_range = 3.0
	add_child(l)
	l.global_position = from
	_die(l, 0.05)

func _flash(from: Vector3) -> void:
	var f := MeshInstance3D.new()
	f.mesh = _quad
	f.material_override = _flash_mat
	f.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(f)
	f.global_position = from
	f.rotation.z = randf() * TAU
	f.scale = Vector3.ONE * randf_range(0.8, 1.3)
	var l := OmniLight3D.new()
	l.light_color = Color(1.0, 0.7, 0.35)
	l.light_energy = 2.5
	l.omni_range = 4.0
	add_child(l)
	l.global_position = from
	_die(f, 0.05)
	_die(l, 0.05)

func _tracer(from: Vector3, to: Vector3) -> void:
	var d := from.distance_to(to)
	if d > 1.0:
		var t := MeshInstance3D.new()
		t.mesh = _beam
		t.material_override = _tracer_mat
		t.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(t)
		var mid := from.lerp(to, 0.5)
		t.look_at_from_position(mid, to, Vector3.UP if absf((to - from).normalized().y) < 0.99 else Vector3.RIGHT)
		t.scale = Vector3(1, 1, d)
		_die(t, 0.04)

func _hitpuff(to: Vector3) -> void:
	if true:
		var p := MeshInstance3D.new()
		p.mesh = _quad
		p.material_override = _puff_mat
		p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(p)
		p.global_position = to
		var tw := p.create_tween()
		tw.tween_property(p, "scale", Vector3.ONE * 2.2, 0.35)
		tw.parallel().tween_property(p, "transparency", 1.0, 0.35)
		tw.tween_callback(p.queue_free)

# A soft puff of smoke at `at`, growing and fading over `life` s.
func puff(at: Vector3, c: Color, size: float, life: float) -> void:
	var p := MeshInstance3D.new()
	p.mesh = _quad
	var m: StandardMaterial3D = _puff_mat.duplicate()
	m.albedo_color = c
	m.albedo_texture = Throwables._soft()
	p.material_override = m
	p.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(p)
	p.global_position = at
	p.scale = Vector3.ONE * size / 0.35
	var tw := p.create_tween()
	tw.tween_property(p, "scale", Vector3.ONE * size * 3.0 / 0.35, life).set_ease(Tween.EASE_OUT)
	tw.parallel().tween_property(p, "transparency", 1.0, life)
	tw.tween_callback(p.queue_free)

# An explosion: a ball of fire swelling and gone, a flash of light, dark smoke rolling up.
func explosion(at: Vector3) -> void:
	var ball := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.5
	sm.height = 1.0
	sm.radial_segments = 16
	sm.rings = 8
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	m.albedo_color = Color(1.0, 0.6, 0.2, 1.0)
	sm.material = m
	ball.mesh = sm
	ball.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(ball)
	ball.global_position = at + Vector3.UP * 0.3
	ball.scale = Vector3.ONE * 0.6
	var tw := ball.create_tween()
	tw.tween_property(ball, "scale", Vector3.ONE * 5.5, 0.28).set_ease(Tween.EASE_OUT).set_trans(Tween.TRANS_CUBIC)
	tw.parallel().tween_property(ball, "transparency", 1.0, 0.35)
	tw.tween_callback(ball.queue_free)
	var l := OmniLight3D.new()
	l.light_color = Color(1.0, 0.6, 0.3)
	l.light_energy = 8.0
	l.omni_range = 14.0
	add_child(l)
	l.global_position = at + Vector3.UP
	var lt := l.create_tween()
	lt.tween_property(l, "light_energy", 0.0, 0.45)
	lt.tween_callback(l.queue_free)
	for i in 9:
		puff(at + Vector3(randf_range(-1, 1), randf_range(0.2, 1.6), randf_range(-1, 1)), Color(0.22, 0.2, 0.19, 0.75), randf_range(0.6, 1.1), randf_range(1.5, 2.6))

func _die(n: Node, s: float) -> void:
	get_tree().create_timer(s).timeout.connect(n.queue_free)
