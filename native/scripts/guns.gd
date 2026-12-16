# The two guns of this first build, as in the web game (src/net/protocol.js GUN, main.js GUNS): damage a hit, the
# shortest time between shots, the magazine, the spread while moving.
class_name Guns

const LIST := {
	"tommy": {"name": "Thompson", "damage": 22, "interval": 0.085, "mag": 30, "reserve": 150, "reload": 2.1, "spread": 0.012, "kick": 0.011, "sound": "rifle", "auto": true},
	"pistol": {"name": "Pistol", "damage": 28, "interval": 0.18, "mag": 12, "reserve": 60, "reload": 1.4, "spread": 0.008, "kick": 0.02, "sound": "pistol", "auto": false},
}
const HEAD_MULT := 2.2
const MAX_HP := 100.0
const RANGE := 300.0
