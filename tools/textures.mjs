// Downloads the village's surface textures from Poly Haven (all CC0: free to use, no credit
// needed) and stores them small, as WebP, in public/tex/: <name>.webp (colour) and <name>_n.webp
// (normal map, OpenGL convention, as three.js expects).
// Usage: NODE_USE_ENV_PROXY=1 node tools/textures.mjs   (behind a proxy; needs api.polyhaven.com, dl.polyhaven.org)
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

// name in the game: [Poly Haven id, size in pixels]
const LIST = {
  plaster: ['white_rough_plaster', 1024], // house walls outside (tinted per house)
  plaster2: ['yellow_plaster', 1024], // some houses
  inner: ['painted_plaster_wall', 512], // walls inside
  blocks: ['concrete_block_wall', 512], // the broken ends of walls
  rubble: ['rubble', 512],
  tiles: ['terracotta_floor_tiles', 512], // floors downstairs
  tiles2: ['worn_tile_floor', 512], // floors upstairs
  concrete: ['concrete_floor_worn_001', 1024], // roofs, stairs, slabs
  road: ['gravel_road', 1024], // the streets
  dirt: ['brown_mud_dry', 512], // yards
  doorwood: ['wood_peeling_paint_weathered', 512], // doors and shutters
  furniture: ['wood_table_worn', 512],
  planks: ['weathered_planks', 512], // crates, firewood, carts
  metal: ['rusty_painted_metal', 512], // gates, tanks, the car
  sheet: ['rusty_corrugated_iron', 512], // sheds, awnings
};

mkdirSync('public/tex', { recursive: true });
for (const [name, [id, size]] of Object.entries(LIST)) {
  const files = await (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
  for (const [key, suffix, q] of [['Diffuse', '', 80], ['nor_gl', '_n', 85]]) {
    const url = files[key]['1k'].jpg.url;
    const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
    const out = await sharp(buf).resize(size, size).webp({ quality: q }).toBuffer();
    writeFileSync(`public/tex/${name}${suffix}.webp`, out);
    console.log(`${name}${suffix}.webp  ${id}  ${(out.length / 1024).toFixed(0)} KB`);
  }
}
