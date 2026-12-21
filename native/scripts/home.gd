# The home screen, as the web game's (src/ui/home.js): a panel at the top left over the game's own view of the
# character, with Character selection, Deploy (a match against the CPU soldiers), and Play online and Join room
# (shown, not open yet); a settings gear at the top right. In a match it becomes the pause button and menu.
#   signals: deploy, character_picked(key), settings_changed, leave
class_name Home
extends Control

signal deploy
signal character_picked(key: String)
signal settings_changed
signal leave
signal resume

const ORANGE := Color("#c9542e")
const SAND := Color("#d9c98f")

var panel := PanelContainer.new()
var list := VBoxContainer.new()
var sel_name := Label.new()
var settings := PanelContainer.new()
var pause_menu := PanelContainer.new()
var gear := Button.new()
var quality_btns := {}
var mode_btns := {}
var bots_btns := {}
var in_match := false

func _box(bg: Color, radius := 12, border := Color(1, 1, 1, 0.22), pad := 12) -> StyleBoxFlat:
	var b := StyleBoxFlat.new()
	b.bg_color = bg
	b.set_corner_radius_all(radius)
	b.border_color = border
	b.set_border_width_all(1 if border.a > 0 else 0)
	b.set_content_margin_all(pad)
	return b

func _button(text: String, bg := Color(1, 1, 1, 0.08), size := 17, h := 46) -> Button:
	var b := Button.new()
	b.text = text
	b.custom_minimum_size.y = h
	b.add_theme_font_size_override("font_size", size)
	b.add_theme_stylebox_override("normal", _box(bg, 10))
	b.add_theme_stylebox_override("hover", _box(bg.lightened(0.12) if bg.a > 0.5 else Color(1, 1, 1, 0.16), 10))
	b.add_theme_stylebox_override("pressed", _box(bg.darkened(0.15) if bg.a > 0.5 else Color(1, 1, 1, 0.2), 10))
	b.add_theme_stylebox_override("disabled", _box(Color(1, 1, 1, 0.04), 10, Color(1, 1, 1, 0.1)))
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.add_theme_color_override("font_color", Color.WHITE)
	b.add_theme_color_override("font_disabled_color", Color(1, 1, 1, 0.45))
	return b

func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	# ---- The panel ----
	panel.position = Vector2(16, 16)
	panel.custom_minimum_size.x = 340
	panel.add_theme_stylebox_override("panel", _box(Color(0.08, 0.1, 0.09, 0.82), 16, Color(0, 0, 0, 0), 14))
	add_child(panel)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	panel.add_child(v)
	# Character selection: the name picked, and a list of the three.
	var sel := _button("", Color(1, 1, 1, 0.06), 16, 52)
	sel.alignment = HORIZONTAL_ALIGNMENT_LEFT
	var sh := HBoxContainer.new()
	sh.set_anchors_preset(Control.PRESET_FULL_RECT)
	sh.offset_left = 14
	sh.offset_right = -12
	sh.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sl := Label.new()
	sl.text = "Character selection"
	sl.add_theme_font_size_override("font_size", 16)
	sl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	sl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sh.add_child(sl)
	sel_name.add_theme_font_size_override("font_size", 16)
	sel_name.add_theme_color_override("font_color", Color("#1b1b12"))
	sel_name.add_theme_stylebox_override("normal", _box(SAND, 8, Color(0, 0, 0, 0), 6))
	sel_name.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sel_name.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	sh.add_child(sel_name)
	var arrow := Label.new()
	arrow.text = "  ▾"
	arrow.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	sh.add_child(arrow)
	sel.add_child(sh)
	sel.pressed.connect(func(): list.visible = not list.visible)
	v.add_child(sel)
	list.visible = false
	list.add_theme_constant_override("separation", 4)
	for k in Settings.CHARACTERS:
		var c: Dictionary = Settings.CHARACTERS[k]
		var b := _button("%s   ·   %s" % [c.name, c.role], Color(1, 1, 1, 0.05), 15, 40)
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.pressed.connect(func(): _pick(k))
		list.add_child(b)
	v.add_child(list)
	var dep := _button("Deploy  ›", ORANGE, 20, 52)
	dep.pressed.connect(func(): deploy.emit())
	v.add_child(dep)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 10)
	for t in ["Join room", "Play online"]:
		var b := _button(t + "\nComing soon", Color(1, 1, 1, 0.08), 14, 50)
		b.disabled = true
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		row.add_child(b)
	v.add_child(row)
	# ---- The gear (settings; in a match, pause) ----
	gear.custom_minimum_size = Vector2(52, 52)
	gear.add_theme_font_size_override("font_size", 26)
	gear.add_theme_stylebox_override("normal", _box(Color(0.08, 0.1, 0.09, 0.82), 12))
	gear.add_theme_stylebox_override("hover", _box(Color(0.15, 0.17, 0.16, 0.9), 12))
	gear.add_theme_stylebox_override("pressed", _box(Color(0.15, 0.17, 0.16, 0.9), 12))
	gear.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	gear.anchor_left = 1
	gear.anchor_right = 1
	gear.offset_left = -68
	gear.offset_right = -16
	gear.offset_top = 16
	gear.offset_bottom = 68
	gear.pressed.connect(func():
		if in_match: open_pause(not pause_menu.visible)
		else: settings.visible = not settings.visible)
	add_child(gear)
	_build_settings()
	_build_pause()
	_pick(Settings.character, false)
	set_match(false)

func _center(p: PanelContainer, w: float) -> void:
	p.custom_minimum_size.x = w
	p.add_theme_stylebox_override("panel", _box(Color(0.08, 0.1, 0.09, 0.94), 16, Color(1, 1, 1, 0.12), 20))
	p.visible = false
	add_child(p)

# Kept to the screen (a Control under a CanvasLayer isn't sized by its anchors), the menus in its middle.
func _process(_dt: float) -> void:
	size = get_viewport_rect().size
	for p in [settings, pause_menu]:
		if p.visible: p.position = ((size - p.size) / 2).round()

func _title(v: VBoxContainer, t: String) -> void:
	var l := Label.new()
	l.text = t
	l.add_theme_font_size_override("font_size", 22)
	v.add_child(l)

func _build_settings() -> void:
	_center(settings, 420)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 12)
	settings.add_child(v)
	_title(v, "Settings")
	var gl := Label.new()
	gl.text = "Graphics"
	gl.modulate.a = 0.75
	v.add_child(gl)
	var q := HBoxContainer.new()
	q.add_theme_constant_override("separation", 8)
	for k in Settings.QUALITY:
		var b := _button(Settings.QUALITY[k].name, Color(1, 1, 1, 0.08), 15, 42)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.pressed.connect(func():
			Settings.quality = k
			_mark_quality()
			Settings.save()
			settings_changed.emit())
		quality_btns[k] = b
		q.add_child(b)
	v.add_child(q)
	_mark_quality()
	# Mode, and in Solo how many CPU soldiers.
	var ml := Label.new()
	ml.text = "Mode"
	ml.modulate.a = 0.75
	v.add_child(ml)
	var mrow := HBoxContainer.new()
	mrow.add_theme_constant_override("separation", 8)
	for k in Settings.MODES:
		var b := _button(Settings.MODES[k].name, Color(1, 1, 1, 0.08), 15, 42)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.pressed.connect(func(): Settings.mode = k; _mark_quality(); Settings.save())
		mode_btns[k] = b
		mrow.add_child(b)
	v.add_child(mrow)
	var bl := Label.new()
	bl.text = "CPU soldiers (Solo)"
	bl.modulate.a = 0.75
	v.add_child(bl)
	var brow := HBoxContainer.new()
	brow.add_theme_constant_override("separation", 6)
	for n in range(1, 7):
		var b := _button(str(n), Color(1, 1, 1, 0.08), 15, 38)
		b.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		b.pressed.connect(func(): Settings.bots = n; _mark_quality(); Settings.save())
		bots_btns[n] = b
		brow.add_child(b)
	v.add_child(brow)
	_mark_quality()
	var ll := Label.new()
	ll.text = "Look speed"
	ll.modulate.a = 0.75
	v.add_child(ll)
	var s := HSlider.new()
	s.min_value = 0.3
	s.max_value = 2.5
	s.step = 0.05
	s.value = Settings.sensitivity
	s.custom_minimum_size.y = 32
	s.value_changed.connect(func(x): Settings.sensitivity = x; Settings.save())
	v.add_child(s)
	var nl := Label.new()
	nl.text = "Name (online)"
	nl.modulate.a = 0.75
	v.add_child(nl)
	var n := LineEdit.new()
	n.text = Settings.player_name
	n.max_length = 16
	n.custom_minimum_size.y = 40
	n.text_changed.connect(func(t): if t.strip_edges() != "": Settings.player_name = t.strip_edges(); Settings.save())
	v.add_child(n)
	var close := _button("Close", ORANGE, 17, 46)
	close.pressed.connect(func(): settings.visible = false)
	v.add_child(close)

func _mark_quality() -> void:
	for group in [[mode_btns, Settings.mode], [bots_btns, Settings.bots]]:
		for k in group[0]:
			var on2: bool = k == group[1]
			group[0][k].add_theme_stylebox_override("normal", _box(SAND if on2 else Color(1, 1, 1, 0.08), 10))
			group[0][k].add_theme_color_override("font_color", Color("#1b1b12") if on2 else Color.WHITE)
	for k in quality_btns:
		var on: bool = k == Settings.quality
		quality_btns[k].add_theme_stylebox_override("normal", _box(SAND if on else Color(1, 1, 1, 0.08), 10))
		quality_btns[k].add_theme_color_override("font_color", Color("#1b1b12") if on else Color.WHITE)

func _build_pause() -> void:
	_center(pause_menu, 320)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	pause_menu.add_child(v)
	_title(v, "Paused")
	var r := _button("Resume", ORANGE, 18, 50)
	r.pressed.connect(func(): open_pause(false); resume.emit())
	v.add_child(r)
	var s := _button("Settings", Color(1, 1, 1, 0.08), 17, 46)
	s.pressed.connect(func(): settings.visible = true)
	v.add_child(s)
	var l := _button("Leave match", Color(1, 1, 1, 0.08), 17, 46)
	l.pressed.connect(func(): open_pause(false); leave.emit())
	v.add_child(l)

func open_pause(on: bool) -> void:
	pause_menu.visible = on
	if not on: settings.visible = false

func _pick(k: String, tell := true) -> void:
	Settings.character = k
	sel_name.text = "  %s  " % Settings.CHARACTERS[k].name
	list.visible = false
	Settings.save()
	if tell: character_picked.emit(k)

# Home (the panel) or a match (only the pause button).
func set_match(on: bool) -> void:
	in_match = on
	panel.visible = not on
	settings.visible = false
	pause_menu.visible = false
	gear.text = "II" if on else "⚙"
