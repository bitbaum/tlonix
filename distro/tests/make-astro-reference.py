#!/usr/bin/env python3
"""Write the reference the sky is checked against: where the Sun and the Moon
are, by an ephemeris, at 1,000 random moments and places.

The ephemeris is PyEphem (the XEphem engine: VSOP87 for the Sun, a full lunar
theory for the Moon). For each sample it gives the apparent place of date as
seen from the surface (topocentric), with no air (no refraction), at sea
level: the same thing the wallpaper's astro.js and tlonix-look compute.

    nix shell --impure --expr 'with import <nixpkgs> {}; python3.withPackages (p: [ p.ephem ])' \
      --command python3 distro/tests/make-astro-reference.py distro/tests/astro-reference.json

The moments are spread over 2026 to 2035, the places evenly over the globe
between 89 degrees south and north, rounded to 0.1 degree as the sky uses
them. The seed is fixed: the same file comes out every time.
"""
import calendar
import datetime as dt
import json
import math
import random
import sys

import ephem

SAMPLES = 1000
SEED = 20261218


def deg(angle):
    return round(math.degrees(float(angle)), 4)


def main():
    rng = random.Random(SEED)
    start = calendar.timegm((2026, 1, 1, 0, 0, 0))
    end = calendar.timegm((2036, 1, 1, 0, 0, 0))
    rows = []
    for _ in range(SAMPLES):
        t = int(rng.uniform(start, end))
        lat = round(max(-89.0, min(89.0, math.degrees(math.asin(rng.uniform(-1, 1))))), 1)
        lon = round(rng.uniform(-180, 180), 1)
        here = ephem.Observer()
        here.lat, here.lon = str(lat), str(lon)
        here.elevation, here.pressure = 0, 0
        here.date = ephem.Date(dt.datetime.fromtimestamp(t, dt.timezone.utc).replace(tzinfo=None))
        sun, moon = ephem.Sun(here), ephem.Moon(here)
        rows.append([t, lat, lon,
                     deg(sun.ra), deg(sun.dec), deg(sun.alt),
                     deg(moon.ra), deg(moon.dec), deg(moon.alt), round(moon.phase / 100, 4)])
    out = {
        "source": f"PyEphem {ephem.__version__}: apparent topocentric places of date, no refraction, sea level",
        "columns": ["unix time (s)", "latitude", "longitude",
                    "sun ra", "sun dec", "sun altitude",
                    "moon ra", "moon dec", "moon altitude", "moon lit fraction"],
        "rows": rows,
    }
    with open(sys.argv[1], "w", encoding="utf-8") as f:
        f.write(json.dumps(out, separators=(",", ":")).replace("],[", "],\n[") + "\n")
    print(f"{len(rows)} samples from PyEphem {ephem.__version__} -> {sys.argv[1]}")


if __name__ == "__main__":
    main()
