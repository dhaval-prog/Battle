# The snow mountains' rock (world/snowPeak.js): a seamless 512 x 512 grey picture that is both the rock's shade
# and its bumps (dark = deep): broken granite with vertical joints, fine grain, layered bands and dark cracks.
#   python3 tools/pack-rock.py   -> public/textures/rock.jpg
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

N = 512
rng = np.random.default_rng(7)

def vnoise(period, sy=1.0):
    """Seamless value noise: a random lattice `period` cells across (sy: cells down per cell across), smoothed."""
    py = max(1, int(round(period * sy)))
    g = rng.random((py, period))
    y = np.arange(N) / N * py; x = np.arange(N) / N * period
    yi, xi = np.floor(y).astype(int), np.floor(x).astype(int)
    fy, fx = y - yi, x - xi
    s = lambda t: t * t * (3 - 2 * t)
    fy, fx = s(fy)[:, None], s(fx)[None, :]
    a = g[yi[:, None] % py, xi[None, :] % period]; b = g[yi[:, None] % py, (xi[None, :] + 1) % period]
    c = g[(yi[:, None] + 1) % py, xi[None, :] % period]; d = g[(yi[:, None] + 1) % py, (xi[None, :] + 1) % period]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy

def fbm(p0, octaves, sy=1.0, ridged=False):
    s, a, n = np.zeros((N, N)), 0.5, 0
    for o in range(octaves):
        v = vnoise(p0 * 2 ** o, sy)
        if ridged: v = 1 - np.abs(v * 2 - 1)
        s += v * a; n += a; a *= 0.5
    return s / n

base = fbm(4, 7)
joints = fbm(6, 4, sy=0.35, ridged=True) ** 7  # long vertical joints
bands = 0.5 + 0.5 * np.sin(np.linspace(0, 2 * np.pi * 9, N)[:, None] + fbm(3, 4) * 7)  # layered bands
grain = fbm(64, 2)
v = 0.42 + (base - 0.5) * 1.25 + (bands - 0.5) * 0.12 + (grain - 0.5) * 0.22 - joints * 0.75

img = Image.fromarray(np.clip(v * 255, 0, 255).astype(np.uint8), 'L')
# Dark cracks, drawn across the picture's edges too (so it still tiles).
cr = Image.new('L', (N, N), 0); d = ImageDraw.Draw(cr)
for c in range(90):
    x, y = rng.random() * N, rng.random() * N
    vert = rng.random() < 0.7
    pts = [(x, y)]
    for k in range(14):
        x += (rng.random() - 0.5) * 9 if vert else 5 + rng.random() * 9
        y += 4 + rng.random() * 9 if vert else (rng.random() - 0.5) * 7
        pts.append((x, y))
    w = int(1 + rng.random() * 2.5)
    for ox in (-N, 0, N):
        for oy in (-N, 0, N):
            d.line([(p[0] + ox, p[1] + oy) for p in pts], fill=255, width=w)
cr = cr.filter(ImageFilter.GaussianBlur(0.8))
out = np.asarray(img, dtype=np.float32) * (1 - np.asarray(cr, dtype=np.float32) / 255 * 0.85)
Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'L').save('public/textures/rock.jpg', quality=88)
print('public/textures/rock.jpg')
