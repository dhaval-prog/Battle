# The screen: the touch controls (a move stick on the left, dragging anywhere on the right turns the view, round
# buttons for fire, aim, jump, crouch, reload and the gun) and the HUD (health, ammo, kills, the crosshair, a hit
# mark, a red edge when hurt, frames a second). Drawn in code: one canvas, no textures.
class_name UI
extends Control

const STICK_R := 90.0
const LOOK_K := 0.0042 # radians per pixel dragged

var touch_on := false
var stick_id := -1
var stick_origin := Vector2.ZERO
var stick_pos := Vector2.ZERO
var look_id := -1
var look_last := Vector2.ZERO
var held := {} # finger -> button name
var buttons := {} # name -> [centre, radius, label]

var move := Vector2.ZERO
var look_delta := Vector2.ZERO
var fire := false
var sprint := false
var pressed := {} # one-shot presses: jump, crouch, reload, gun, aim

var hp := 100.0
var ammo := ""
var gun_name := ""
var kills := 0
var alive := 0
var fps := 0
var info := ""
var hit_t := 0.0
var hit_head := false
var hurt_t := 0.0
var message := ""
var hint := ""
var pick := "" # (what Pick up would take: its name, or "")
var slots: Array = [{}, {}] # (the two guns carried: name, ammo, scope, colour)
var active := 0
var supplies := ""
var nade := "frag"
var scope := 0 # (looking down a scope of this magnification: its view drawn over the screen)
var fuel := -1.0 # (the jetpack's tank, 0..1; -1 without one)
var heal_t := 0.0 # (a med inject going in: how far, 1 -> 0) # (what to do now: on the plane, in the fall)
var font: Font

func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	font = ThemeDB.fallback_font
	# Touch controls on phones and tablets; elsewhere only once a real finger touches the screen.
	touch_on = OS.has_feature("mobile")

func _layout() -> void:
	var s := size
	if minf(s.x, s.y) < 50: return
	var u := minf(s.x, s.y) / 390.0
	buttons = {
		"fire": [Vector2(s.x - 110 * u, s.y - 120 * u), 52 * u, "FIRE"],
		"fire2": [Vector2(110 * u, s.y * 0.34), 34 * u, "FIRE"],
		"aim": [Vector2(s.x - 70 * u, s.y - 235 * u), 32 * u, "AIM"],
		"jump": [Vector2(s.x - 215 * u, s.y - 70 * u), 34 * u, "JUMP"],
		"crouch": [Vector2(s.x - 225 * u, s.y - 160 * u), 30 * u, "CROUCH"],
		"reload": [Vector2(s.x - 175 * u, s.y - 245 * u), 28 * u, "R"],
		"gun": [Vector2(s.x * 0.5, s.y - 40 * u), 30 * u, "GUN"],
		"nade": [Vector2(s.x - 60 * u, s.y - 315 * u), 26 * u, "FRAG" if nade == "frag" else "SMOKE"],
		"nadekind": [Vector2(s.x - 190 * u, s.y - 322 * u), 17 * u, "⇄"],
		"heal": [Vector2(s.x - 130 * u, s.y - 318 * u), 26 * u, "MED"],
		"prone": [Vector2(s.x - 300 * u, s.y - 105 * u), 26 * u, "PRONE"],
		"roll": [Vector2(s.x - 300 * u, s.y - 190 * u), 24 * u, "ROLL"],
	}
	if pick != "": buttons["pick"] = [Vector2(s.x * 0.5 - 120 * u, s.y * 0.7), 32 * u, "PICK"]

# Half the screen outside a circle (side -1: above its middle, 1: below), as one polygon.
static func _fan(c: Vector2, r: float, side: int, s: Vector2) -> PackedVector2Array:
	var pts := PackedVector2Array()
	pts.append(Vector2(c.x - r, c.y))
	for i in 33:
		var a := PI - PI * i / 32.0
		pts.append(c + Vector2(cos(a) * r, side * sin(a) * r))
	pts.append(Vector2(c.x + r, c.y))
	pts.append(Vector2(c.x + r, c.y + side * (s.y / 2 + 4)))
	pts.append(Vector2(c.x - r, c.y + side * (s.y / 2 + 4)))
	return pts

func _button_at(p: Vector2) -> String:
	for n in buttons:
		if p.distance_to(buttons[n][0]) < buttons[n][1] * 1.15: return n
	return ""

func _input(e: InputEvent) -> void:
	if e is InputEventScreenTouch or e is InputEventScreenDrag: touch_on = true
	if e is InputEventScreenTouch:
		if e.pressed:
			var b := _button_at(e.position)
			if b != "":
				held[e.index] = b
				if b == "fire" or b == "fire2": fire = true
				else: pressed[b] = true
				# (the fire buttons also turn the view while held, as in the web game)
				if (b == "fire" or b == "fire2") and look_id == -1:
					look_id = e.index
					look_last = e.position
			elif e.position.x < size.x * 0.4 and stick_id == -1:
				stick_id = e.index
				stick_origin = e.position
				stick_pos = e.position
			elif look_id == -1:
				look_id = e.index
				look_last = e.position
		else:
			if held.has(e.index):
				var b: String = held[e.index]
				held.erase(e.index)
				if (b == "fire" or b == "fire2") and not held.values().has("fire") and not held.values().has("fire2"): fire = false
			if e.index == stick_id:
				stick_id = -1
				move = Vector2.ZERO
				sprint = false
			if e.index == look_id: look_id = -1
	elif e is InputEventScreenDrag:
		if e.index == stick_id:
			stick_pos = e.position
			var d: Vector2 = (stick_pos - stick_origin) / STICK_R
			# (pushed far up: sprint)
			sprint = d.y < -1.25
			d = d.limit_length(1.0)
			move = Vector2(d.x, -d.y)
		elif e.index == look_id:
			look_delta += (e.position - look_last) * LOOK_K
			look_last = e.position

func take_look() -> Vector2:
	var d := look_delta
	look_delta = Vector2.ZERO
	return d

func take(name: String) -> bool:
	var v: bool = pressed.get(name, false)
	pressed.erase(name)
	return v

func _process(dt: float) -> void:
	size = get_viewport_rect().size # (a Control under a CanvasLayer isn't sized by its anchors: without this it stays 0 x 0 and nothing shows)
	hit_t = maxf(0.0, hit_t - dt)
	hurt_t = maxf(0.0, hurt_t - dt)
	_layout()
	queue_redraw()

func _text(p: Vector2, t: String, sz: int, c := Color.WHITE, align := HORIZONTAL_ALIGNMENT_LEFT, _w := -1.0) -> void:
	var tw := font.get_string_size(t, HORIZONTAL_ALIGNMENT_LEFT, -1, sz).x
	if align == HORIZONTAL_ALIGNMENT_CENTER: p.x -= tw / 2
	elif align == HORIZONTAL_ALIGNMENT_RIGHT: p.x -= tw
	draw_string_outline(font, p, t, HORIZONTAL_ALIGNMENT_LEFT, -1, sz, 4, Color(0, 0, 0, 0.6))
	draw_string(font, p, t, HORIZONTAL_ALIGNMENT_LEFT, -1, sz, c)

func _draw() -> void:
	var s := size
	if minf(s.x, s.y) < 50: return
	var u := minf(s.x, s.y) / 390.0
	var c := s / 2
	# A red edge when hurt.
	if hurt_t > 0:
		var a := hurt_t / 0.5 * 0.45
		for i in 6:
			var w := (6 - i) * 10.0 * u
			draw_rect(Rect2(Vector2.ZERO, s), Color(0.8, 0, 0, a / 6), false, w)
	# The crosshair, and a hit mark (an X, red for the head).
	var cc := Color(1, 1, 1, 0.9)
	for d in [Vector2(1, 0), Vector2(-1, 0), Vector2(0, 1), Vector2(0, -1)]:
		draw_line(c + d * 5 * u, c + d * 13 * u, Color(0, 0, 0, 0.5), 3.5 * u)
		draw_line(c + d * 5 * u, c + d * 13 * u, cc, 1.8 * u)
	if hit_t > 0:
		var hc := Color(1, 0.2, 0.15) if hit_head else Color(1, 1, 1)
		for d in [Vector2(1, 1), Vector2(-1, 1), Vector2(1, -1), Vector2(-1, -1)]:
			draw_line(c + d * 7 * u, c + d * 15 * u, hc, 2.5 * u)
	# Health.
	var hb := Rect2(Vector2(20 * u, 18 * u), Vector2(180 * u, 14 * u))
	draw_rect(hb, Color(0, 0, 0, 0.45))
	draw_rect(Rect2(hb.position, Vector2(hb.size.x * clampf(hp / 100.0, 0, 1), hb.size.y)), Color(0.98, 0.8, 0.2) if hp > 30 else Color(0.95, 0.25, 0.2))
	_text(Vector2(22 * u, 52 * u), "%d / 100" % int(hp), int(16 * u))
	_text(Vector2(s.x / 2, 30 * u), "%d ALIVE   ·   %d KILLS" % [alive, kills], int(15 * u), Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 0)
	_text(Vector2(s.x - 72 * u, 30 * u), "%d fps" % fps, int(13 * u), Color(1, 1, 1, 0.7), HORIZONTAL_ALIGNMENT_RIGHT, 0)
	if info != "": _text(Vector2(s.x - 72 * u, 50 * u), info, int(11 * u), Color(1, 1, 1, 0.6), HORIZONTAL_ALIGNMENT_RIGHT, 0)
	_text(Vector2(s.x / 2 + (60 if touch_on else -90) * u, s.y - 32 * u), "%s  %s" % [gun_name, ammo], int(16 * u))
	if message != "": _text(Vector2(s.x / 2, s.y * 0.38), message, int(30 * u), Color(1, 0.45, 0.3), HORIZONTAL_ALIGNMENT_CENTER, 0)
	# Looking down a scope: the world through a round glass, black round it, a fine cross with a dot.
	if scope > 0:
		var r := minf(s.x, s.y) * 0.46
		var ring := PackedVector2Array()
		for i in 65: ring.append(c + Vector2.from_angle(TAU * i / 64.0) * r)
		draw_rect(Rect2(0, 0, c.x - r, s.y), Color.BLACK)
		draw_rect(Rect2(c.x + r, 0, s.x - c.x - r, s.y), Color.BLACK)
		for side in [-1, 1]:
			draw_colored_polygon(_fan(c, r, side, s), Color.BLACK)
		draw_polyline(ring, Color(0, 0, 0, 0.9), 6 * u)
		draw_line(Vector2(c.x - r, c.y), Vector2(c.x + r, c.y), Color(0, 0, 0, 0.85), 1.4 * u)
		draw_line(Vector2(c.x, c.y - r), Vector2(c.x, c.y + r), Color(0, 0, 0, 0.85), 1.4 * u)
		draw_circle(c, 2.2 * u, Color(0.9, 0.1, 0.1))
		_text(Vector2(c.x + r - 40 * u, c.y + r - 20 * u), "%d×" % scope, int(14 * u), Color(1, 1, 1, 0.7))
	# The two guns carried (the one in the hands lit), and the grenades, smoke and med injects.
	var cw := 150 * u
	for i in 2:
		var sl: Dictionary = slots[i]
		var r := Rect2(Vector2(s.x - (2 - i) * (cw + 8 * u) - 12 * u, s.y - 74 * u) if not touch_on else Vector2(c.x - cw - 4 * u + i * (cw + 8 * u), 42 * u), Vector2(cw, 46 * u))
		draw_rect(r, Color(0, 0, 0, 0.55 if i == active else 0.32))
		if i == active: draw_rect(r, Color(1, 0.8, 0.3, 0.9), false, 2.0 * u)
		_text(r.position + Vector2(8 * u, 12 * u), str(i + 1), int(10 * u), Color(1, 1, 1, 0.5))
		if sl.is_empty():
			_text(r.position + Vector2(22 * u, 28 * u), "empty", int(13 * u), Color(1, 1, 1, 0.35))
			continue
		draw_rect(Rect2(r.position + Vector2(0, r.size.y - 3 * u), Vector2(r.size.x, 3 * u)), sl.colour)
		_text(r.position + Vector2(22 * u, 19 * u), sl.name + ("  %d×" % sl.scope if sl.scope > 0 else ""), int(13 * u))
		_text(r.position + Vector2(22 * u, 37 * u), sl.ammo, int(12 * u), Color(1, 1, 1, 0.75))
	_text(Vector2(s.x - 12 * u if not touch_on else c.x, (s.y - 84 * u) if not touch_on else 104 * u), supplies + ("   [%s]" % ("Frag" if nade == "frag" else "Red Smoke")), int(12 * u), Color(1, 1, 1, 0.8), HORIZONTAL_ALIGNMENT_RIGHT if not touch_on else HORIZONTAL_ALIGNMENT_CENTER, 0)
	if pick != "": _text(Vector2(c.x, s.y * 0.64), pick, int(17 * u), Color(1, 0.92, 0.6), HORIZONTAL_ALIGNMENT_CENTER, 0)
	if fuel >= 0:
		var fb := Rect2(Vector2(20 * u, 60 * u if not touch_on else 140 * u), Vector2(120 * u, 7 * u))
		draw_rect(fb, Color(0, 0, 0, 0.5))
		draw_rect(Rect2(fb.position, Vector2(fb.size.x * fuel, fb.size.y)), Color(1.0, 0.6, 0.25))
		_text(fb.position + Vector2(fb.size.x + 6 * u, 7 * u), "Jetpack", int(11 * u), Color(1, 1, 1, 0.8))
	if heal_t > 0:
		var hb2 := Rect2(Vector2(c.x - 70 * u, s.y * 0.58), Vector2(140 * u, 8 * u))
		draw_rect(hb2, Color(0, 0, 0, 0.5))
		draw_rect(Rect2(hb2.position, Vector2(hb2.size.x * (1 - heal_t), hb2.size.y)), Color(0.4, 0.95, 0.6))
		_text(hb2.position + Vector2(hb2.size.x / 2, -6 * u), "Med inject", int(12 * u), Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 0)
	if hint != "": _text(Vector2(s.x / 2, s.y * 0.84), hint, int(18 * u), Color(1, 1, 1, 0.92), HORIZONTAL_ALIGNMENT_CENTER, 0)
	if not touch_on: return
	# The touch controls.
	if stick_id != -1:
		draw_circle(stick_origin, STICK_R * u, Color(1, 1, 1, 0.12))
		draw_arc(stick_origin, STICK_R * u, 0, TAU, 40, Color(1, 1, 1, 0.35), 2.0 * u)
		draw_circle(stick_origin + (stick_pos - stick_origin).limit_length(STICK_R * u), 34 * u, Color(1, 1, 1, 0.4))
	else:
		var o := Vector2(130 * u, s.y - 120 * u)
		draw_arc(o, STICK_R * u * 0.8, 0, TAU, 40, Color(1, 1, 1, 0.22), 2.0 * u)
		draw_circle(o, 28 * u, Color(1, 1, 1, 0.18))
	for n in buttons:
		var b: Array = buttons[n]
		var on := held.values().has(n)
		draw_circle(b[0], b[1], Color(0.95, 0.7, 0.3, 0.55) if on else Color(0, 0, 0, 0.35))
		draw_arc(b[0], b[1], 0, TAU, 40, Color(1, 1, 1, 0.5), 2.0 * u)
		_text(b[0] + Vector2(0, 5 * u), b[2], int(12 * u), Color.WHITE, HORIZONTAL_ALIGNMENT_CENTER, 0)
