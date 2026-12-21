# Sounds made in code (the web game makes its own too): a rifle crack, a pistol snap, a hit tick, footsteps, a
# reload. Each is a short PCM clip built once at start.
class_name Sfx
extends Node

const RATE := 22050
var clips := {}

func _ready() -> void:
	clips.rifle = _shot(0.22, 900.0, 0.55)
	clips.pistol = _shot(0.16, 1500.0, 0.45)
	clips.far = _shot(0.3, 400.0, 0.25)
	clips.hit = _tone(0.06, 1800.0, 0.35)
	clips.head = _tone(0.09, 2600.0, 0.4)
	clips.step = _shot(0.05, 300.0, 0.18)
	clips.reload = _clicks()
	clips.hurt = _tone(0.12, 180.0, 0.5)
	clips.shotgun = _shot(0.45, 700.0, 0.75)
	clips.sniper = _shot(0.6, 1100.0, 0.8)
	clips.rocket = _shot(0.5, 260.0, 0.6)
	clips.laser = _zap()
	clips.boom = _boom()
	clips.pick = _tone(0.08, 1250.0, 0.3)
	clips.hiss = _hiss()
	clips.inject = _tone(0.25, 520.0, 0.3)
	clips.throw = _shot(0.08, 220.0, 0.25)

func _wav(data: PackedFloat32Array) -> AudioStreamWAV:
	var w := AudioStreamWAV.new()
	w.format = AudioStreamWAV.FORMAT_16_BITS
	w.mix_rate = RATE
	var b := PackedByteArray()
	b.resize(data.size() * 2)
	for i in data.size(): b.encode_s16(i * 2, int(clampf(data[i], -1.0, 1.0) * 32000.0))
	w.data = b
	return w

# A gunshot: a burst of noise, low-passed, falling off fast, with a thump.
func _shot(len_s: float, cut: float, vol: float) -> AudioStreamWAV:
	var n := int(len_s * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	var lp := 0.0
	var k := 1.0 - exp(-TAU * cut / RATE)
	for i in n:
		var t := float(i) / RATE
		lp += (randf_range(-1, 1) - lp) * k
		var env := exp(-t * 28.0)
		d[i] = (lp * 2.2 + sin(TAU * 70.0 * t) * exp(-t * 40.0) * 0.8) * env * vol
	return _wav(d)

func _tone(len_s: float, f: float, vol: float) -> AudioStreamWAV:
	var n := int(len_s * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	for i in n:
		var t := float(i) / RATE
		d[i] = sin(TAU * f * t) * exp(-t * 40.0) * vol
	return _wav(d)

# The energy cannon's bolt: a falling buzz.
func _zap() -> AudioStreamWAV:
	var n := int(0.12 * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	var ph := 0.0
	for i in n:
		var t := float(i) / RATE
		ph += TAU * (1400.0 - t * 7000.0) / RATE
		d[i] = (signf(sin(ph)) * 0.25 + randf_range(-0.1, 0.1)) * exp(-t * 22.0)
	return _wav(d)

# An explosion: a long rumble of low noise and a deep thump.
func _boom() -> AudioStreamWAV:
	var n := int(1.6 * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	var lp := 0.0
	var k := 1.0 - exp(-TAU * 180.0 / RATE)
	for i in n:
		var t := float(i) / RATE
		lp += (randf_range(-1, 1) - lp) * k
		d[i] = (lp * 3.5 * exp(-t * 2.6) + sin(TAU * (48.0 - t * 12.0) * t) * exp(-t * 5.0)) * 0.8
	return _wav(d)

# Red Smoke pouring out: a steady hiss, fading.
func _hiss() -> AudioStreamWAV:
	var n := int(2.0 * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	var hp := 0.0
	for i in n:
		var t := float(i) / RATE
		var x := randf_range(-1, 1)
		hp = x - hp * 0.2
		d[i] = hp * 0.18 * minf(1.0, t * 8.0) * (1.0 - t / 2.0)
	return _wav(d)

func _clicks() -> AudioStreamWAV:
	var n := int(0.5 * RATE)
	var d := PackedFloat32Array()
	d.resize(n)
	for at in [0.02, 0.3]:
		var s := int(at * RATE)
		for i in int(0.03 * RATE):
			if s + i < n: d[s + i] += randf_range(-1, 1) * exp(-float(i) / RATE * 200.0) * 0.6
	return _wav(d)

# Plays a clip once; with `at`, from there in the world (quieter far off).
func play(name: String, at = null, vol_db := 0.0, pitch := 1.0) -> void:
	var p
	if at == null:
		p = AudioStreamPlayer.new()
	else:
		p = AudioStreamPlayer3D.new()
		p.unit_size = 8.0
		p.max_distance = 120.0
	add_child(p)
	if at != null: p.global_position = at
	p.stream = clips[name]
	p.volume_db = vol_db
	p.pitch_scale = pitch * randf_range(0.95, 1.05)
	p.finished.connect(p.queue_free)
	p.play()
