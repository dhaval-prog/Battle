#!/bin/sh
# Every picture Godot pulled out of the models (assets/**/*.png) is kept compressed on the graphics card
# (VRAM Compressed: ASTC or ETC2 on a phone, S3TC or BPTC on a computer) instead of as plain pixels, which is four
# to eight times the memory. Run after a first import of new models, then import again:
#   sh native/tools/compress-textures.sh && godot --headless --path native --import
cd "$(dirname "$0")/.." || exit 1
find assets -name '*.png.import' -exec sed -i 's/^compress\/mode=0$/compress\/mode=2/' {} +
echo "textures set to VRAM Compressed: $(grep -l '^compress/mode=2$' $(find assets -name '*.png.import') | wc -l)"
