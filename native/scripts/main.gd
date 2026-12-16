# The game: the map, the player, three CPU soldiers, the screen. A phone gets lighter settings (a smaller 3D
# resolution, one shadow split, no shadows from small things).
#   Keyboard and mouse: click to play, WASD move, Shift sprint, Space jump, C crouch, R reload, 1 / 2 guns,
#   left button fire, right button aim, Esc lets the mouse go.
#   Touch: ui.gd.
#   Bench (for testing, from the command line): godot --path native -- --bench=<folder> [--mobile] takes
#   screenshots from set places, prints frame and memory figures and quits.
extends Node3D

const BOTS := 3
const K := 24.55 # (the web game's room scale: its test places are in room units)

var mobile := false
var world := World.new()
var fx := Fx.new()
var sfx := Sfx.new()
var player := Player.new()
var bots: Array[Bot] = []
var ui := UI.new()
var home := Home.new()
var drop := Drop.new()
var loot := Loot.new()
var thr := Throwables.new()
var playing := false # (false: the home screen)
var points: Array = []
var respawn_t := 0.0
var bench := ""
var bench_log := []
var bench_only: PackedStringArray = []

func _ready() -> void:
	var args := OS.get_cmdline_user_args()
	for a in args:
		if a.begins_with("--bench="): bench = a.get_slice("=", 1)
	mobile = OS.has_feature("mobile") or args.has("--mobile")
	Settings.load_all(mobile)
	for a in args:
		if a.begins_with("--character="): Settings.character = a.get_slice("=", 1) # (testing: play as this character)
		if a.begins_with("--spots="): bench_only = a.get_slice("=", 1).split(",")
	var t0 := Time.get_ticks_msec()
	if mobile:
		Engine.max_fps = 60
		# Menus and text at a size for a hand-held screen (the HUD sizes itself to the screen).
		get_window().content_scale_factor = 1.7
	add_child(world)
	world.build(mobile)
	add_child(fx)
	add_child(sfx)
	add_child(drop)
	add_child(loot)
	thr.fx = fx
	thr.sfx = sfx
	thr.mobile = mobile
	add_child(thr)
	points = _floor_points(world, 60)
	player.fx = fx
	player.sfx = sfx
	player.thr = thr
	player.character = Settings.character
	player.lite = mobile
	add_child(player)
	player.global_position = world.spawns[0]
	player.yaw = PI
	player.died.connect(_player_died)
	player.shot_hit.connect(func(head, _killed): ui.hit_t = 0.18; ui.hit_head = head)
	for i in BOTS:
		var b := Bot.new()
		b.fx = fx
		b.sfx = sfx
		b.target = player
		b.points = points
		b.world = world
		b.thr = thr
		add_child(b)
		b.global_position = world.spawns[(i + 1) % world.spawns.size()] if world.spawns.size() > 1 else points[randi() % points.size()]
		bots.append(b)
	thr.people = [player] + bots
	var layer := CanvasLayer.new()
	add_child(layer)
	layer.add_child(ui)
	if mobile: ui.touch_on = true
	layer.add_child(home)
	home.deploy.connect(_deploy)
	home.leave.connect(_to_home)
	home.resume.connect(func(): if not ui.touch_on: Input.mouse_mode = Input.MOUSE_MODE_CAPTURED)
	home.character_picked.connect(func(k): player.set_character(k))
	home.settings_changed.connect(_apply_quality)
	_apply_quality()
	_to_home()
	print("main: loaded in %d ms (mobile %s)" % [Time.get_ticks_msec() - t0, mobile])
	if bench != "": _bench()

# Graphics (Settings > Graphics): how sharp the 3D is drawn, and the sun's shadows.
func _apply_quality() -> void:
	var q: Dictionary = Settings.QUALITY[Settings.quality]
	get_viewport().scaling_3d_scale = q.scale
	world.sun.shadow_enabled = q.shadows
	if q.shadows:
		world.sun.directional_shadow_max_distance = q.far
		world.sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS if q.far > 60 else DirectionalLight3D.SHADOW_ORTHOGONAL

# The home screen: the character stands at the start, seen from behind; the CPU soldiers wait out of sight.
func _to_home() -> void:
	playing = false
	home.set_match(false)
	ui.visible = false
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	player.respawn(world.spawns[0])
	player.yaw = PI
	player.pitch = -0.08
	for b in bots:
		b.visible = false
		b.process_mode = Node.PROCESS_MODE_DISABLED
	_stop_drop()

static func _flat(a: Vector3, b: Vector3) -> float: return Vector2(a.x - b.x, a.z - b.z).length()

# Pick up what's nearest (a gun in place of the one in the hands puts that one down here).
func _pick_up() -> void:
	if player.dead or player.sky or not player.mv.is_empty(): return
	var it := loot.nearest(player.global_position)
	if player.near_zip() and (not it or _flat(it.global_position, player.global_position) > 1.0):
		player.start_zip()
		return
	if not it: return
	var put := player.pick(loot.take(it))
	if put != "": loot.drop(put, player.global_position + Basis(Vector3.UP, player.yaw) * Vector3(0.4, 0.05, -0.5))

# Killed: what you carried is left where you fell (two guns at most), and you're back in 3 s, empty-handed.
func _player_died() -> void:
	respawn_t = 3.0
	ui.message = "You died"
	for g in player.slots:
		if g != "": loot.drop(g, player.global_position + Vector3(randf_range(-0.6, 0.6), 0.05, randf_range(-0.6, 0.6)))

func _stop_drop() -> void:
	drop.flying = false
	drop.visible = false
	ui.hint = ""

# Deploy: a match against the CPU soldiers, from the start.
func _deploy() -> void:
	playing = true
	home.set_match(true)
	ui.visible = true
	ui.message = ""
	player.respawn(world.spawns[0])
	player.kills = 0
	# Nothing carried: the guns, grenades, Red Smoke, med injects and scopes are in the crates.
	player.empty_handed()
	thr.clear()
	loot.place()
	# Everyone on board the plane; the CPU soldiers jump at random along its run and land somewhere about the middle.
	drop.start()
	player.board()
	player.global_position = drop.seat()
	player.yaw = atan2(-drop.dir.x, -drop.dir.z)
	player.pitch = -0.35
	for i in bots.size():
		var b := bots[i]
		b.process_mode = Node.PROCESS_MODE_INHERIT
		b.respawn(drop.seat())
		var near := points.filter(func(p): return Vector2(p.x, p.z).length() < 40.0)
		var land: Vector3 = (near if near.size() else points)[randi() % maxi(1, (near if near.size() else points).size())]
		b.board(drop.duration * randf_range(0.15, 0.85), land)
	if not ui.touch_on and bench == "": Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

# Points on the floor the bots walk between: random spots across the map whose ground is low (not on furniture).
func _floor_points(w: World, n: int) -> Array:
	var out := []
	var b = w.meta.bounds
	var space := get_world_3d().direct_space_state
	var tries := 0
	while out.size() < n and tries < n * 30:
		tries += 1
		var x := randf_range(b[0][0], b[1][0])
		var z := randf_range(b[0][2], b[1][2])
		var q := PhysicsRayQueryParameters3D.create(Vector3(x, b[1][1] + 5, z), Vector3(x, -5, z), 1)
		var r := space.intersect_ray(q)
		if r and r.position.y < 1.0 and r.normal.y > 0.8: out.append(r.position + Vector3.UP * 0.1)
	if out.is_empty(): out.append(w.spawns[0])
	return out

func _unhandled_input(e: InputEvent) -> void:
	if ui.touch_on and (e is InputEventScreenTouch or e is InputEventScreenDrag): return
	if not playing: return
	if e is InputEventKey and e.pressed and not e.echo and e.keycode == KEY_ESCAPE:
		var open := not home.pause_menu.visible
		home.open_pause(open)
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE if open or ui.touch_on else Input.MOUSE_MODE_CAPTURED
		return
	if home.pause_menu.visible: return
	if e is InputEventMouseButton and e.pressed and Input.mouse_mode != Input.MOUSE_MODE_CAPTURED and not ui.touch_on:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
		return
	if e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		player.look(e.relative.x * 0.0025 * Settings.sensitivity, e.relative.y * 0.0025 * Settings.sensitivity)
	if e is InputEventKey and e.pressed and not e.echo:
		match e.keycode:
			KEY_SPACE: player.in_jump = true
			KEY_C: player.crouch = not player.crouch
			KEY_Z: player.toggle_prone()
			KEY_CTRL, KEY_N: player.in_roll = true
			KEY_R: player.reload()
			KEY_1: player.use_slot(0)
			KEY_2: player.use_slot(1)
			KEY_3: player.use_slot(-1)
			KEY_F: _pick_up()
			KEY_G, KEY_4: player.throw_nade()
			KEY_B: player.nade = "smoke" if player.nade == "frag" else "frag"
			KEY_H: player.heal()

func _process(dt: float) -> void:
	if not playing or home.pause_menu.visible:
		player.in_move = Vector2.ZERO
		player.in_fire = false
		player.in_sprint = false
		player.aim = false
		if not playing: return
	# What's asked of the player: the touch controls, or the keyboard and mouse.
	elif ui.touch_on:
		player.in_move = ui.move
		player.in_sprint = ui.sprint
		player.in_fire = ui.fire
		var l := ui.take_look() * Settings.sensitivity
		player.look(l.x, l.y)
		if ui.take("jump"): player.in_jump = true
		if ui.take("crouch"): player.crouch = not player.crouch
		if ui.take("reload"): player.reload()
		if ui.take("gun"): player.use_slot(-1)
		if ui.take("pick"): _pick_up()
		if ui.take("nade"): player.throw_nade()
		if ui.take("nadekind"): player.nade = "smoke" if player.nade == "frag" else "frag"
		if ui.take("heal"): player.heal()
		if ui.take("prone"): player.toggle_prone()
		if ui.take("roll"): player.in_roll = true
		player.in_jump_held = ui.held.values().has("jump")
		if ui.take("aim"): player.aim = not player.aim
	elif bench == "":
		var cap := Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
		player.in_move = Vector2(float(Input.is_key_pressed(KEY_D)) - float(Input.is_key_pressed(KEY_A)), float(Input.is_key_pressed(KEY_W)) - float(Input.is_key_pressed(KEY_S)))
		player.in_sprint = Input.is_key_pressed(KEY_SHIFT)
		player.in_jump_held = Input.is_key_pressed(KEY_SPACE)
		player.in_fire = cap and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)
		player.aim = cap and Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT)
		# With a mouse: looking needs the pointer held by the game (a click takes it, Esc gives it back).
		if not cap and not player.dead: ui.message = "Click to play  ·  Esc pauses"
		elif cap and ui.message.begins_with("Click to play"): ui.message = ""
	# The drop: everyone on board sits under the plane; Jump puts you out (or the end of its run does).
	if drop.flying:
		for b in bots:
			if b.sky and b.sky.phase == "plane":
				b.global_position = drop.seat()
				if drop.t >= b.jump_at or drop.done: b.jump_out(drop.seat(), drop.velocity())
		if player.sky and player.sky.phase == "plane":
			player.global_position = drop.seat()
			if player.in_jump or drop.done:
				player.in_jump = false
				player.jump_out(drop.velocity())
	var phase: String = player.sky.phase if player.sky else ""
	ui.hint = ("JUMP: jump out" if ui.touch_on else "Space: jump out") if phase == "plane" else \
		(("Stick forward: dive  ·  left / right: turn" if ui.touch_on else "W: dive  ·  A / D: turn") if phase == "fall" else "")
	player.cam.fov = lerpf(player.cam.fov, player.aim_fov(), minf(1.0, 12 * dt))
	# The crates open for whoever walks up; what's in reach of the player shows a Pick up.
	loot.update(dt, [player] + bots)
	var near := loot.nearest(player.global_position) if not player.dead and not player.sky else null
	var zip := player.near_zip() and (not near or _flat(near.global_position, player.global_position) > 1.0)
	ui.pick = (("Ride the zip-line  [F]" if not ui.touch_on else "Zip-line") if zip else
		("Pick up %s  [F]" % Loot.item_name(near.get_meta("id")) if not ui.touch_on else Loot.item_name(near.get_meta("id"))) if near else "")
	ui.fuel = player.fuel if player.jetpack else -1.0
	ui.slots = player.slots.map(func(g): return {"name": Guns.LIST[g].name, "ammo": "%d / %d" % [player.mag[g], player.reserve[g]], "scope": player.sight() if g == player.gun else player.scope.get(g, Guns.LIST[g].get("scope", 0)), "colour": Guns.LIST[g].colour} if g != "" else {})
	ui.active = player.active
	ui.supplies = "Frag %d   Smoke %d   Med %d" % [player.grenades, player.smokes, player.bandages]
	ui.nade = player.nade
	ui.scope = player.sight() if player.scoped() and player.cam.fov < 40.0 else 0
	ui.heal_t = player.healing / Guns.HEAL_TIME if player.healing > 0 else 0.0
	# The match: the player back after 3 s, a bot 5 s after it falls, somewhere out of the player's sight.
	if player.dead:
		respawn_t -= dt
		if respawn_t <= 0:
			player.respawn(world.spawns[0])
			player.empty_handed()
			ui.message = ""
	for b in bots:
		if b.dead and b.dead_t > 5.0:
			var far: Vector3 = points[randi() % points.size()]
			for i in 8:
				var p: Vector3 = points[randi() % points.size()]
				if p.distance_to(player.global_position) > far.distance_to(player.global_position): far = p
			b.respawn(far)
	var hp_before := ui.hp
	ui.hp = player.hp
	if player.hp < hp_before: ui.hurt_t = 0.5
	ui.ammo = ("%d / %d" % [player.mag[player.gun], player.reserve[player.gun]] + ("  reloading" if player.reloading > 0 else "")) if player.gun != "" else ""
	ui.gun_name = Guns.LIST[player.gun].name if player.gun != "" else "No gun: find a crate"
	ui.kills = player.kills
	ui.alive = 1 + bots.filter(func(b): return not b.dead).size()
	ui.fps = int(Engine.get_frames_per_second())

# The loot: up to a crate (it opens), everything in it picked up, a scope, a grenade, Red Smoke, a med inject, a rocket.
func _bench_loot() -> void:
	var shot := func(n: String): get_viewport().get_texture().get_image().save_png("%s/%s.png" % [bench, n])
	var c: Dictionary = loot.crates[1]
	var fwd: Vector3 = c.node.global_transform.basis.z
	player.global_position = c.pos + fwd * 1.15 + Vector3.UP * 0.1
	player.yaw = atan2(fwd.x, fwd.z) # (facing the crate)
	player.pitch = -0.45
	for b in bots: b.global_position = Vector3(0, -100, 0)
	for i in 50: await get_tree().physics_frame
	shot.call("loot-crate")
	var got := []
	for i in 10:
		var it := loot.nearest(player.global_position)
		if not it: break
		got.append(it.get_meta("id"))
		_pick_up()
	print("BENCH loot picked %s: slots %s scope %s spare %d frag %d smoke %d med %d" % [got, player.slots, player.scope, player.spare_scope, player.grenades, player.smokes, player.bandages])
	player.pitch = -0.05
	for i in 20: await get_tree().physics_frame
	shot.call("loot-held")
	# Every gun once, at the far wall.
	player.global_position = Vector3(0, 0.1, 19.64)
	player.yaw = 0.0
	for g in Guns.ORDER:
		player.pick(g)
		player.mag[g] = Guns.LIST[g].mag
		for i in 24: await get_tree().physics_frame
		player.in_fire = true
		for i in (2 if g != "rocket" else 1): await get_tree().physics_frame
		await get_tree().process_frame
		shot.call("gun-" + g)
		player.in_fire = false
		for i in 6: await get_tree().physics_frame
	# The sniper's 4x, then an 8x fitted.
	player.pick("sniper")
	player.aim = true
	for i in 40: await get_tree().physics_frame
	shot.call("loot-scope4")
	player.pick("scope8")
	for i in 30: await get_tree().physics_frame
	shot.call("loot-scope8")
	player.aim = false
	# A frag grenade, then Red Smoke.
	player.grenades = 1
	player.smokes = 1
	player.pitch = -0.25
	for i in 30: await get_tree().physics_frame
	player.nade = "frag"
	player.throw_nade()
	for i in int(FUSE_FRAMES): await get_tree().physics_frame
	shot.call("loot-boom")
	player.nade = "smoke"
	player.throw_nade()
	for i in 360: await get_tree().physics_frame
	shot.call("loot-smoke")
	# A med inject.
	player.bandages = 1
	player.hp = 50
	player.heal()
	for i in 60: await get_tree().physics_frame
	shot.call("loot-inject")
	for i in 80: await get_tree().physics_frame
	print("BENCH inject: hp %d bandages %d; mags %s" % [player.hp, player.bandages, player.mag])
	thr.clear()

const FUSE_FRAMES := 3.5 * 60 + 5

# Lying down and crawling, a roll, the jetpack, an ascender up and the zip-line down.
func _bench_moves() -> void:
	var shot := func(n: String): get_viewport().get_texture().get_image().save_png("%s/%s.png" % [bench, n])
	var wait := func(n: int):
		for i in n: await get_tree().physics_frame
	player.respawn(Vector3(0, 0.1, 19.64))
	player.empty_handed()
	player.pick("tommy")
	player.yaw = PI * 0.75
	player.pitch = -0.2
	await wait.call(30)
	player.toggle_prone()
	await wait.call(100)
	shot.call("move-prone")
	player.in_move = Vector2(0.6, 0.8)
	await wait.call(90)
	shot.call("move-crawl")
	player.in_move = Vector2.ZERO
	player.toggle_prone()
	await wait.call(90)
	player.crouch = false
	await wait.call(20)
	var at := player.global_position
	player.in_roll = true
	await wait.call(28)
	shot.call("move-roll")
	await wait.call(60)
	print("BENCH roll: %.2f m, prone %s crouch %s" % [at.distance_to(player.global_position), player.prone, player.crouch])
	player.put_on_jetpack()
	player.in_jump = true
	player.in_jump_held = true
	await wait.call(150)
	shot.call("move-jet")
	print("BENCH jetpack: up %.1f m, fuel %.2f" % [player.global_position.y - at.y, player.fuel])
	player.in_jump_held = false
	await wait.call(200)
	player.take_off_jetpack()
	var R = World.rides()
	if R:
		var a: Dictionary = R.ascenders[0]
		var foot := Vector3(a.foot[0], a.foot[1], a.foot[2])
		var dir := Vector3(a.dir[0], 0, a.dir[2])
		player.global_position = foot - dir * 1.3 + Vector3.UP * 0.1
		player.velocity = Vector3.ZERO
		player.yaw = atan2(-dir.x, -dir.z)
		player.pitch = 0.1
		player.in_move = Vector2(0, 1)
		var n := 0
		while (player.mv.get("phase", "") != "up" or player.global_position.y < 4.0) and n < 400:
			n += 1
			await get_tree().physics_frame
		player.in_move = Vector2.ZERO
		shot.call("move-ascend")
		n = 0
		while not player.mv.is_empty() and n < 600:
			n += 1
			await get_tree().physics_frame
		await wait.call(20)
		shot.call("move-ascend-top")
		print("BENCH ascender: at %s (exit %s)" % [player.global_position, a.exit])
		var z: Dictionary = R.ziplines[0]
		player.global_position = Vector3(z.board[0], z.board[1] + 0.1, z.board[2])
		player.velocity = Vector3.ZERO
		player.yaw = atan2(-z.dir[0], -z.dir[2])
		await wait.call(10)
		print("BENCH zip near: %s" % player.near_zip())
		player.start_zip()
		await wait.call(80)
		shot.call("move-zip")
		n = 0
		while not player.mv.is_empty() and n < 900:
			n += 1
			await get_tree().physics_frame
		print("BENCH zip end at %s (to %s) after %d frames" % [player.global_position, z.to, n])

# ---- Bench: screenshots from set places, and the frame's figures there.
func _bench() -> void:
	DirAccess.make_dir_recursive_absolute(bench)
	# The home screen, its character list and its settings, then a match.
	for i in 40: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png(bench + "/home.png")
	home.list.visible = true
	for i in 3: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png(bench + "/home-list.png")
	home.list.visible = false
	home.settings.visible = true
	for i in 3: await get_tree().process_frame
	get_viewport().get_texture().get_image().save_png(bench + "/home-settings.png")
	home.settings.visible = false
	_deploy()
	if bench_only.is_empty() or "drop" in bench_only:
		# On board, then out: falling spread out, diving, the flare and the roll, on your feet.
		drop.t = drop.duration * 0.35
		for i in 30: await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png(bench + "/drop-plane.png")
		player.in_jump = true
		for i in 50: await get_tree().physics_frame
		get_viewport().get_texture().get_image().save_png(bench + "/drop-fall.png")
		player.in_move = Vector2(0.3, 1)
		for i in 70: await get_tree().physics_frame
		get_viewport().get_texture().get_image().save_png(bench + "/drop-dive.png")
		player.in_move = Vector2.ZERO
		var n := 0
		while player.sky and player.sky.phase != "roll" and n < 3000:
			n += 1
			await get_tree().physics_frame
		print("BENCH drop landed after %d physics frames at %s" % [n, player.global_position])
		for i in 8: await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png(bench + "/drop-roll.png")
		for i in 60: await get_tree().process_frame
		get_viewport().get_texture().get_image().save_png(bench + "/drop-landed.png")
		print("BENCH bots: %s" % str(bots.map(func(b): return [b.sky.phase if b.sky else "on foot", snapped(b.global_position, Vector3.ONE * 0.1)])))
	# (the places below: everyone on foot)
	player.respawn(world.spawns[0])
	for b in bots:
		b.respawn(points[0])
		b.visible = true
	_stop_drop()
	for b in bots: b.set_physics_process(false)
	if bench_only.is_empty() or "loot" in bench_only: await _bench_loot()
	if bench_only.is_empty() or "moves" in bench_only: await _bench_moves()
	player.empty_handed()
	player.pick("tommy")
	var spots := [["start", 0.0, 0.8, 0.0], ["spawn", 0.9, -1.5, PI], ["forest-edge", 0.9, 0.35, PI - 0.15], ["in-forest", -0.6, 2.0, -PI / 2 + 0.2], ["bridge", 0.3, -0.2, -2.2], ["room", 0.0, 0.0, 0.6]]
	for s in spots:
		if bench_only.size() and not s[0] in bench_only: continue
		var x: float = s[1] * K
		var z: float = s[2] * K
		var q := PhysicsRayQueryParameters3D.create(Vector3(x, 80, z), Vector3(x, -5, z), 1)
		var r := get_world_3d().direct_space_state.intersect_ray(q)
		player.global_position = (r.position if r else Vector3(x, 0, z)) + Vector3.UP * 0.05
		player.velocity = Vector3.ZERO
		# The web game's yaw turns from +z; this body's front is -z.
		player.yaw = s[3] + PI
		player.pitch = -0.05
		# Two bots in view, a few metres ahead.
		var fwd := Basis(Vector3.UP, player.yaw) * Vector3(0, 0, -1)
		for i in 2:
			bots[i].global_position = player.global_position + fwd * (6.0 + i * 4.0) + Basis(Vector3.UP, player.yaw) * Vector3((i * 2 - 1) * 1.8, 0.2, 0)
			bots[i].rotation.y = player.yaw + PI
		for i in 40: await get_tree().process_frame
		player.in_fire = s[0] == "spawn"
		for i in 4: await get_tree().process_frame
		var img := get_viewport().get_texture().get_image()
		player.in_fire = false
		img.save_png("%s/%s.png" % [bench, s[0]])
		var line := "BENCH %s draws %d prims %d objects %d vram %.1f MB tex %.1f MB buf %.1f MB static %.1f MB" % [s[0],
			Performance.get_monitor(Performance.RENDER_TOTAL_DRAW_CALLS_IN_FRAME), Performance.get_monitor(Performance.RENDER_TOTAL_PRIMITIVES_IN_FRAME),
			Performance.get_monitor(Performance.RENDER_TOTAL_OBJECTS_IN_FRAME), Performance.get_monitor(Performance.RENDER_VIDEO_MEM_USED) / 1e6,
			Performance.get_monitor(Performance.RENDER_TEXTURE_MEM_USED) / 1e6, Performance.get_monitor(Performance.RENDER_BUFFER_MEM_USED) / 1e6,
			Performance.get_monitor(Performance.MEMORY_STATIC) / 1e6]
		print(line)
	get_tree().quit()
