# Every gun in the game, as in the web game (src/net/protocol.js GUN, main.js GUNS, player/vitals.js GUN_AMMO):
# damage a hit, the shortest time between shots (s), the magazine and the rounds carried, the reload (s), the
# spread from the hip (rad), the view's kick a shot (rad). pellets / range: the shotgun's cone; rocket: fires a
# rocket (throwables.gd) in place of a round; scope: the magnification it has of its own (the sniper's 4x);
# scopes: those found that fit it (world/newGuns.js SCOPE_FITS). model: its file (in the guns' held frame: the
# right hand's grip at the origin, the barrel along +z, metres).
class_name Guns

const LIST := {
	"tommy": {"name": "Thompson", "damage": 22, "interval": 0.085, "mag": 50, "reserve": 150, "reload": 2.1, "spread": 0.012, "kick": 0.011, "sound": "rifle", "auto": true,
		"model": "res://assets/models/tommy.glb", "node": "tommy", "scopes": [4, 8], "colour": Color("#a855f7")},
	"pistol": {"name": "Pistol", "damage": 28, "interval": 0.18, "mag": 12, "reserve": 48, "reload": 1.4, "spread": 0.008, "kick": 0.02, "sound": "pistol", "auto": false,
		"model": "res://assets/models/pistol.glb", "node": "pistol", "colour": Color("#3b9bff")},
	"laser": {"name": "Energy Cannon", "damage": 16, "interval": 0.07, "mag": 80, "reserve": 160, "reload": 2.4, "spread": 0.01, "kick": 0.002, "sound": "laser", "auto": true,
		"model": "res://assets/items/laser.glb", "colour": Color("#f5b70a"), "beam": Color(0.3, 1.0, 0.4)},
	"shotgun": {"name": "Shotgun", "damage": 11, "interval": 0.85, "mag": 6, "reserve": 24, "reload": 2.6, "spread": 0.02, "kick": 0.05, "sound": "shotgun", "auto": false,
		"pellets": 8, "cone": 0.06, "range": 26.0, "model": "res://assets/items/shotgun.glb", "colour": Color("#a855f7")},
	"sniper": {"name": "Sniper Rifle", "damage": 75, "interval": 1.25, "mag": 5, "reserve": 20, "reload": 2.8, "spread": 0.05, "aim_spread": 0.0, "kick": 0.07, "sound": "sniper", "auto": false,
		"scope": 4, "scopes": [8], "model": "res://assets/items/sniper.glb", "colour": Color("#f5b70a")},
	"rocket": {"name": "Rocket Launcher", "damage": 0, "interval": 2.2, "mag": 1, "reserve": 4, "reload": 2.4, "spread": 0.004, "kick": 0.06, "sound": "rocket", "auto": false,
		"rocket": true, "model": "res://assets/items/rocket.glb", "colour": Color("#f5b70a")},
}
const ORDER := ["tommy", "pistol", "laser", "shotgun", "sniper", "rocket"]
const HEAD_MULT := 2.2
const MAX_HP := 100.0
const RANGE := 300.0
# Grenades and rockets: full damage within `full` m, none past `none` (player/vitals.js BLAST).
const BLAST_FULL := 2.0
const BLAST_NONE := 7.0
const BLAST_DAMAGE := 180.0
# Med injects (protocol.js HEAL): each heals `hp`, at most `count` a life, `time` s to take one out and inject.
const HEAL_HP := 15.0
const HEAL_COUNT := 5
const HEAL_TIME := 2.0

static func blast(dist: float) -> float:
	if dist >= BLAST_NONE: return 0.0
	return BLAST_DAMAGE * (1.0 if dist <= BLAST_FULL else 1.0 - (dist - BLAST_FULL) / (BLAST_NONE - BLAST_FULL))

# A gun's model, its marks found (muzzle, eye): a new copy.
static func make(g: String) -> Node3D:
	var G: Dictionary = LIST[g]
	var s: Node3D = load(G.model).instantiate()
	if G.has("node"):
		var named := s.find_child(G.node, true, false) as Node3D
		if named: named.transform = Transform3D.IDENTITY # (the web game holds this node itself, at scale 1)
	return s
