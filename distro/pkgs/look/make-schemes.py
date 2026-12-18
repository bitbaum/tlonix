#!/usr/bin/env python3
"""Derive Tlonix Day / Tlonix Night from Breeze: blue tints -> neutral greys,
blue accents -> the one warm accent, then check every text/background pair
against WCAG (7:1 for normal text, 4.5:1 for inactive text).

Run: python3 make-schemes.py <BreezeLight.colors> <BreezeDark.colors> <outdir>
Writes TlonixDay.colors and TlonixNight.colors; exits 1 if a pair fails, so a
build that ships these schemes has passed the check.
"""
import colorsys, configparser, sys

ACCENT_HUE = 33 / 360

def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = map(ch, c)
    return .2126 * r + .7152 * g + .0722 * b

def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + .05) / (lb + .05)

def remap(c, key, dark):
    r, g, b = (v / 255 for v in c)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if 0.50 <= h <= 0.62 and s > .45:          # Breeze's blue accent family
        h, s = ACCENT_HUE, min(1, s * 1.05)
    elif s < .45 or 0.5 <= h <= 0.7:            # bluish greys -> true neutral
        s = 0
        if dark and key.startswith("Background"):
            l *= .62                             # deeper surfaces at night
    out = colorsys.hls_to_rgb(h, l, s)
    return tuple(round(v * 255) for v in out)

def build(src, name, dark):
    cp = configparser.RawConfigParser(); cp.optionxform = str
    cp.read(src)
    for sec in cp.sections():
        for k, v in cp.items(sec):
            parts = v.split(",")
            if len(parts) == 3 and all(p.strip().isdigit() for p in parts):
                cp.set(sec, k, ",".join(map(str, remap(tuple(map(int, parts)), k, dark))))
    # Text on the accent must be dark: white on it is only about 2:1.
    for k in ("ForegroundNormal", "ForegroundActive", "ForegroundInactive"):
        if cp.has_option("Colors:Selection", k):
            cp.set("Colors:Selection", k, "17,17,17" if k != "ForegroundInactive" else "60,40,20")
    # Breeze's translated names ("Breeze Hell") would name the wrong scheme.
    for k, _ in cp.items("General"):
        if k.startswith("Name["):
            cp.remove_option("General", k)
    cp.set("General", "Name", name)
    cp.set("General", "ColorScheme", name.replace(" ", ""))
    if cp.has_section("WM"):
        bg = cp.get("Colors:Header", "BackgroundNormal")
        fg = cp.get("Colors:Header", "ForegroundNormal")
        for k in ("activeBackground", "inactiveBackground"):
            cp.set("WM", k, bg)
        for k in ("activeForeground",):
            cp.set("WM", k, fg)
    return cp

def ensure(cp, sec, k, need):
    """Move a text colour away from its background until it meets `need`."""
    bg = tuple(map(int, cp.get(sec, "BackgroundNormal").split(",")))
    fg = tuple(map(int, cp.get(sec, k).split(",")))
    step = -1 if lum(bg) > .4 else 1
    while contrast(fg, bg) < need + .1 and 0 < fg[0] + step < 255:
        fg = tuple(max(0, min(255, v + step * 3)) for v in fg)
    cp.set(sec, k, ",".join(map(str, fg)))


def check(cp, name):
    bad = []
    for sec in ("Colors:Window", "Colors:View", "Colors:Button", "Colors:Header",
                "Colors:Tooltip", "Colors:Complementary", "Colors:Selection"):
        if not cp.has_section(sec):
            continue
        bg = tuple(map(int, cp.get(sec, "BackgroundNormal").split(",")))
        for k, need in (("ForegroundNormal", 7.0), ("ForegroundInactive", 4.5)):
            fg = tuple(map(int, cp.get(sec, k).split(",")))
            r = contrast(fg, bg)
            mark = "ok " if r >= need else "LOW"
            print(f"  {mark} {name:10} {sec:22} {k:19} {r:5.2f} (need {need})")
            if r < need:
                bad.append((sec, k, r))
    return bad

if __name__ == "__main__":
    light, darkf, out = sys.argv[1:4]
    bad = []
    for src, name, dark in ((light, "Tlonix Day", False), (darkf, "Tlonix Night", True)):
        cp = build(src, name, dark)
        for sec in cp.sections():
            if sec.startswith("Colors:") and cp.has_option(sec, "BackgroundNormal"):
                for k, need in (("ForegroundNormal", 7.0), ("ForegroundInactive", 4.5)):
                    if cp.has_option(sec, k):
                        ensure(cp, sec, k, need)
        bad += check(cp, name)
        with open(f"{out}/{name.replace(' ', '')}.colors", "w") as f:
            cp.write(f, space_around_delimiters=False)
    sys.exit(1 if bad else 0)
