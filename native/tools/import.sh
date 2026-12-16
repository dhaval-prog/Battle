#!/bin/sh
# Imports a fresh export (tools/export-world.cjs) into Godot: drops the old pictures and import records of the
# world files, imports, sets every picture to VRAM Compressed (tools/compress-textures.sh) and imports again.
#   GODOT=/path/to/godot sh native/tools/import.sh
cd "$(dirname "$0")/.." || exit 1
GODOT=${GODOT:-godot}
rm -f assets/world/*.png assets/world/*.png.import assets/world/*.glb.import
"$GODOT" --headless --path . --import > /dev/null 2>&1
sh tools/compress-textures.sh
"$GODOT" --headless --path . --import 2>&1 | grep -iE "^ERROR" | grep -v "Screen space"
echo "imported"
