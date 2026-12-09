"""Draws the Dessert masterplan over the master blueprint, to check it against the drawing.
Usage: node tools/dessert/plan-check.mjs sheet02 plan.json && python3 tools/dessert/plan-overlay.py plan.json out.png [--plain]
Buildings with labelled sizes in red, estimated ones in orange, lanes in translucent blue at their width,
open spaces in green, wells in cyan, palms and trees as green dots, poles as black squares.
--plain draws on white instead of the blueprint (the plan alone)."""
import json, sys
from PIL import Image, ImageDraw, ImageFont

REF = 'docs/reference/desert-village/batch-2/08-top-down-full-plan-building-ids.png'
plan = json.load(open(sys.argv[1]))
plain = '--plain' in sys.argv
base = Image.open(REF).convert('RGBA')
if plain:
    base = Image.new('RGBA', base.size, (250, 247, 240, 255))
else:
    base = Image.blend(base, Image.new('RGBA', base.size, (255, 255, 255, 255)), 0.35)
ov = Image.new('RGBA', base.size, (0, 0, 0, 0))
d = ImageDraw.Draw(ov)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 20)
except OSError:
    font = ImageFont.load_default()

d.polygon([tuple(p) for p in plan['outline']], outline=(120, 80, 30, 255), fill=(222, 196, 150, 90) if plain else None, width=5)
for s in plan['spaces']:
    d.polygon([tuple(p) for p in s['poly']], fill=(60, 170, 60, 60), outline=(30, 120, 30, 255), width=3)
for l in plan['lanes']:
    pts = [tuple(p) for p in l['px']]
    d.line(pts, fill=(40, 110, 230, 110), width=max(2, int(l['width'])), joint='curve')
    d.line(pts, fill=(20, 60, 200, 255), width=2)
for b in plan['buildings']:
    col = (220, 30, 30) if b['measured'] else (240, 140, 20)
    d.polygon([tuple(p) for p in b['poly']], fill=col + (70,), outline=col + (255,), width=4)
for w in plan['wells']:
    x, y = w['px']; r = w['r']
    d.ellipse([x - r, y - r, x + r, y + r], fill=(0, 200, 230, 200), outline=(0, 90, 120, 255), width=3)
for t in plan['trees']:
    x, y = t['px']; r = 14 if t['kind'] == 'palm' else 22
    d.ellipse([x - r, y - r, x + r, y + r], fill=(30, 150, 50, 200), outline=(0, 70, 0, 255), width=2)
for p in plan['poles']:
    x, y = p['px']
    d.rectangle([x - 9, y - 9, x + 9, y + 9], fill=(20, 20, 20, 255))
out = Image.alpha_composite(base, ov)
d2 = ImageDraw.Draw(out)
for b in plan['buildings']:
    xs = [p[0] for p in b['poly']]; ys = [p[1] for p in b['poly']]
    cx, cy = sum(xs) / 4, sum(ys) / 4
    d2.text((cx, cy), b['id'], fill=(0, 0, 0, 255), font=font, anchor='mm', stroke_width=3, stroke_fill=(255, 255, 255, 255))
for l in plan['lanes']:
    x, y = l['px'][len(l['px']) // 2]
    d2.text((x, y), l['id'], fill=(10, 40, 160, 255), font=font, anchor='mm', stroke_width=3, stroke_fill=(255, 255, 255, 255))
d2.text((40, 30), f"Dessert masterplan over the blueprint - scale: {plan['scale']}", fill=(0, 0, 0, 255), font=font)
out.convert('RGB').save(sys.argv[2])
