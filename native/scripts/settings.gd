# The player's settings, kept between launches (user://settings.cfg): the character, graphics, look speed and
# name online. As the web game's Settings (src/ui/settingsMenu.js) and character list (src/ui/characters.js).
class_name Settings
extends RefCounted

const FILE := "user://settings.cfg"
const CHARACTERS := {
	"cyborg": {"name": "Cyborg", "role": "Assault", "look": "Tattoos, robot arm and leg"},
	"sayan": {"name": "Sayan", "role": "Brawler", "look": "Torn orange gi, white sash"},
	"nini": {"name": "Nini", "role": "Speedster", "look": "Mech suit, pigtails, pacifier"},
}
# Graphics: how much of the screen's resolution the 3D is drawn at, and the shadows.
const QUALITY := {
	"performance": {"name": "Performance", "scale": 0.65, "shadows": false, "far": 0.0},
	"balanced": {"name": "Balanced", "scale": 0.8, "shadows": true, "far": 40.0},
	"high": {"name": "High", "scale": 1.0, "shadows": true, "far": 90.0},
}

static var character := "cyborg"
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
	player_name = c.get_value("game", "name", "")
	if player_name == "": player_name = "%d_User" % randi_range(1000, 9999) # (as the web game: a random number and _User)

static func save() -> void:
	var c := ConfigFile.new()
	c.set_value("game", "character", character)
	c.set_value("game", "quality", quality)
	c.set_value("game", "sensitivity", sensitivity)
	c.set_value("game", "name", player_name)
	c.save(FILE)
