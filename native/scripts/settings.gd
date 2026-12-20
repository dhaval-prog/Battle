# The player's settings, kept between launches (user://settings.cfg): the character, graphics, look speed and
# name online. As the web game's Settings (src/ui/settingsMenu.js) and character list (src/ui/characters.js).
class_name Settings
extends RefCounted

const FILE := "user://settings.cfg"
const CHARACTERS := {
	"cyborg": {"name": "Cyborg", "role": "Assault", "look": "Low-poly, robot arm and leg"},
	"sayan": {"name": "Sayan", "role": "Brawler", "look": "Torn orange gi, white sash"},
	"nini": {"name": "Nini", "role": "Speedster", "look": "Mech suit, pigtails, pacifier"},
}
# Graphics: how much of the screen's resolution the 3D is drawn at, and the shadows.
const QUALITY := {
	"performance": {"name": "Performance", "scale": 0.65, "shadows": false, "far": 0.0},
	"balanced": {"name": "Balanced", "scale": 0.8, "shadows": true, "far": 40.0},
	"high": {"name": "High", "scale": 1.0, "shadows": true, "far": 90.0},
}

# Mode (the web game's Settings > Mode): Solo (a 6-minute match, everyone back by plane), or a team match
# (you and CPU teammates, Blue, against CPU enemies, Red; nobody comes back, the last team standing wins).
const MODES := {
	"solo": {"name": "Solo"},
	"team3": {"name": "Team 3v3", "teams": [2, 3]},
	"team5": {"name": "Team 5v5", "teams": [4, 5]},
}

static var character := "cyborg"
static var mode := "solo"
static var bots := 3 # (Solo: how many CPU soldiers, 1 to 6)
static var quality := ""
static var sensitivity := 1.0
static var player_name := ""

static func load_all(mobile: bool) -> void:
	var c := ConfigFile.new()
	c.load(FILE)
	character = c.get_value("game", "character", "cyborg")
	if not character in CHARACTERS: character = "cyborg"
	quality = c.get_value("game", "quality", "balanced" if mobile else "high")
	if not quality in QUALITY: quality = "balanced"
	sensitivity = c.get_value("game", "sensitivity", 1.0)
	mode = c.get_value("game", "mode", "solo")
	if not mode in MODES: mode = "solo"
	bots = clampi(c.get_value("game", "bots", 3), 1, 6)
	player_name = c.get_value("game", "name", "")
	if player_name == "": player_name = "%d_User" % randi_range(1000, 9999) # (as the web game: a random number and _User)

static func save() -> void:
	var c := ConfigFile.new()
	c.set_value("game", "character", character)
	c.set_value("game", "quality", quality)
	c.set_value("game", "sensitivity", sensitivity)
	c.set_value("game", "mode", mode)
	c.set_value("game", "bots", bots)
	c.set_value("game", "name", player_name)
	c.save(FILE)
