"""Paint the Tlonix Sky moon from nothing: an albedo map on a sphere, seen
face-on. Maria are low, smooth basins; craters follow a power-law in size,
each a darker bowl with a lit rim; a few young craters throw bright rays.
The shader lights it for the real phase, so this is the full, even face.

    make-moon.py out.png [--size 768] [--seed 7]
"""
import argparse
import numpy as np
from PIL import Image
from scipy import ndimage

ap = argparse.ArgumentParser()
ap.add_argument("out"); ap.add_argument("--size", type=int, default=768); ap.add_argument("--seed", type=int, default=7)
a = ap.parse_args()
rng = np.random.default_rng(a.seed)
N = a.size
y, x = np.mgrid[-1:1:N * 1j, -1:1:N * 1j]
r2 = x * x + y * y
disc = r2 <= 1.0
z = np.sqrt(np.clip(1 - r2, 0, 1))
# sphere coordinates, so features foreshorten toward the limb
lon = np.arctan2(x, z); lat = np.arcsin(np.clip(y, -1, 1))


def fbm(scale, octaves=5):
    out = np.zeros((N, N)); amp = 1.0; tot = 0
    for o in range(octaves):
        n = rng.standard_normal((int(scale * 2 ** o) + 2,) * 2)
        n = ndimage.zoom(n, N / n.shape[0], order=3)[:N, :N]
        out += amp * n; tot += amp; amp *= 0.5
    return out / tot


# maria: large smooth dark basins, a few merged, mostly in the upper-left/centre like the real nearside
maria = fbm(3, 4) + 0.9 * np.exp(-((x + 0.25) ** 2 + (y - 0.2) ** 2) / 0.18) + 0.5 * np.exp(-((x - 0.3) ** 2 + (y - 0.35) ** 2) / 0.06)
maria = ndimage.gaussian_filter(maria, N * 0.012)
mare = np.clip((maria - 0.5 + 0.12 * fbm(24, 4)) * 3.0, 0, 1)   # ragged shores
mare = ndimage.gaussian_filter(mare, N * 0.002)

alb = 0.76 + 0.07 * fbm(16, 6) + 0.03 * fbm(60, 3)   # highlands: fine bright speckle
alb = alb * (1 - 0.5 * mare) + 0.035 * fbm(30, 4) * mare
relief = np.zeros((N, N))

# craters on the sphere: positions uniform on the visible hemisphere
n_cr = 1400
for i in range(n_cr):
    rad = 0.004 * (rng.pareto(2.3) + 1)         # many small, few large
    rad = min(rad, 0.05)
    ux, uy = rng.uniform(-1, 1, 2)
    if ux * ux + uy * uy > 0.97: continue
    d = np.sqrt(((x - ux) / np.sqrt(max(1 - ux * ux - uy * uy, 0.05)) ** 0.0) ** 2 + (y - uy) ** 2)
    # foreshorten radially near the limb
    uz = np.sqrt(1 - ux * ux - uy * uy)
    dx, dy = x - ux, y - uy
    rr = np.hypot(ux, uy) + 1e-6
    radial = (dx * ux + dy * uy) / rr; tang = (-dx * uy + dy * ux) / rr
    d = np.hypot(radial / max(uz, 0.15), tang) / rad
    m = d < 2.2
    if not m.any(): continue
    bowl = np.where(d < 1, -(1 - d * d), 0.0)
    rim = np.exp(-((d - 1.0) / 0.18) ** 2) * 0.55
    relief[m] += (bowl + rim)[m] * rad * 8
    age = rng.random()
    alb[m] -= (0.025 * (d < 1) * (1 - age))[m]
    alb[m] += (0.03 * np.exp(-((d - 1.0) / 0.25) ** 2) * age)[m]   # fresh rims are bright
    if rad > 0.012 and age > 0.96:               # a young crater with rays
        ang = np.arctan2(dy, dx)
        rays = np.clip(np.cos(ang * rng.integers(9, 17) + rng.uniform(0, 6)) , 0, 1) ** 8
        ray = rays * np.exp(-np.clip(d - 1, 0, None) / 6) * (d > 0.9)
        alb += 0.07 * ray + 0.08 * np.exp(-((d - 1.0) / 0.5) ** 2)

# relief shading: soft, low light from the upper left (full-moon flatness kept)
gy, gx = np.gradient(ndimage.gaussian_filter(relief, 1.0))
shade = 1 + (-gx * 0.6 - gy * 0.6) * N * 0.012       # full moon: almost flat
alb = np.clip(alb * np.clip(shade, 0.9, 1.1), 0, 1)
# faint warm-cool tint: highlands warm, maria a little cooler
rgb = np.dstack([alb * (1.0 + 0.03 * (1 - mare)), alb * 0.985, alb * (0.93 + 0.06 * mare)])
rgb *= (0.9 + 0.1 * z)[..., None]               # a hint of limb darkening
alpha = np.clip((1 - np.sqrt(r2)) * N * 0.5, 0, 1)
img = np.dstack([np.clip(rgb, 0, 1), alpha]) * 255
Image.fromarray(img.astype(np.uint8), "RGBA").save(a.out, optimize=True)
print(a.out, N)
