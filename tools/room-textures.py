# Textures made in code for the room's furniture (tools/pack-room.mjs runs this): writes a PNG to stdout.
#   python3 -I tools/room-textures.py velvet   a tiling velvet / microfibre normal map, 512 x 512: fine fibres
#                                              and soft "crushed" patches where the pile lies a different way
#   python3 -I tools/room-textures.py screen   the switched-off TV screen, 512 x 288: near black, with a faint
#                                              soft reflection of the window and the curtains in it
# Same output every time (fixed seeds).
import io
import sys

import numpy as np
from PIL import Image, ImageFilter


def tile_noise(n, sigma, rng):
    # Tiling noise: white noise filtered in frequency space (so it wraps), normalised to -1..1.
    f = np.fft.fft2(rng.standard_normal((n, n)))
    k = np.fft.fftfreq(n)[:, None] ** 2 + np.fft.fftfreq(n)[None, :] ** 2
    h = np.real(np.fft.ifft2(f * np.exp(-k * (2 * np.pi * sigma) ** 2 / 2)))
    return h / np.abs(h).max()


def velvet():
    n, rng = 512, np.random.default_rng(7)
    fibres = tile_noise(n, 0.9, rng)  # the pile, a pixel or two across
    nap = tile_noise(n, 3.0, rng)  # little tufts
    crush = tile_noise(n, 40.0, rng)  # broad patches of pile lying another way
    h = 0.35 * fibres + 0.45 * nap + 1.0 * crush
    gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2
    gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    s = 2.2  # strength: soft, it's fabric
    nx, ny, nz = -gx * s, -gy * s, np.ones_like(h)
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    rgb = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    return Image.fromarray((rgb * 255 + 0.5).astype(np.uint8), 'RGB')


def screen():
    w, h = 512, 288
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    base = 0.018 + 0.012 * (1 - y)  # a touch lighter at the top (the ceiling's light)
    img = np.stack([base, base * 1.04, base * 1.12], -1)  # (cool, as a dark panel looks)
    refl = np.zeros((h, w), np.float32)
    # The window across the room: a soft bright rectangle with its frame's cross, off to one side.
    win = (x > 0.08) & (x < 0.34) & (y > 0.12) & (y < 0.78)
    frame = ((np.abs(x - 0.21) < 0.006) | (np.abs(y - 0.45) < 0.008)) & win
    refl[win & ~frame] = 1.0
    # The curtains beside it: soft dark-light folds.
    cur = (x > 0.36) & (x < 0.58) & (y > 0.05) & (y < 0.95)
    refl[cur] = 0.25 + 0.15 * np.sin(x[cur] * 140)
    r = Image.fromarray((refl * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9))
    refl = np.asarray(r, np.float32) / 255
    img = img + refl[..., None] * np.array([0.24, 0.25, 0.26])  # faint: a dark screen reflects little
    img = np.clip(img, 0, 1) ** (1 / 2.2)  # (linear -> sRGB)
    return Image.fromarray((img * 255 + 0.5).astype(np.uint8), 'RGB')


out = io.BytesIO()
{'velvet': velvet, 'screen': screen}[sys.argv[1]]().save(out, 'PNG', optimize=True)
sys.stdout.buffer.write(out.getvalue())
