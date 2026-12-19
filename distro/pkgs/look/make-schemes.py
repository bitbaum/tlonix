#!/usr/bin/env python3
"""Derive Tlonix Day / Tlonix Night from Breeze: blue tints -> neutral greys,
blue accents -> the one accent, the Moon's gold, then check every
text/background pair against WCAG.

The accent is the website's: by night the gold of the Moon, by day a darker
gold that still shows on a light ground, and a darker one again where the
gold is itself the text.

What is checked: normal text 7:1 and inactive text 4.5:1 on every surface;
accent-coloured text (links, the active item) 4.5:1 on its surface; text on
the accent (a selected row) 4.5:1, because nothing reaches 7:1 on the day's
gold and the gold is not to be given up for it; and the accent as a mark (a
focus ring, a ticked box) 3:1 against the surfaces it is drawn on.

Run: python3 make-schemes.py <BreezeLight.colors> <BreezeDark.colors> <outdir>
Writes TlonixDay.colors and TlonixNight.colors; exits 1 if a pair fails, so a
build that ships these schemes has passed the check.
"""
import colorsys, configparser, sys

MOON_GOLD = (0xE8, 0xC0, 0x7A)   # the accent by night, and on any dark surface
DAY_GOLD = (0xB0, 0x7D, 0x2B)    # the accent by day: rings, ticks, the selected row
DAY_GOLD_INK = (0x8C, 0x5F, 0x1A)  # the day's gold as text on a light surface

def lum(c):
    def ch(v):
        v /= 255
        return v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4
    r, g, b = map(ch, c)
    return .2126 * r + .7152 * g + .0722 * b

def contrast(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True)
    return (la + .05) / (lb + .05)

def remap(c, key, dark, on_dark):
    """dark: the night scheme. on_dark: this colour's own surface is dark."""
    r, g, b = (v / 255 for v in c)
    h, l, s = colorsys.rgb_to_hls(r, g, b)
    if 0.50 <= h <= 0.62 and s > .45:          # Breeze's blue accent family
        if key == "BackgroundAlternate":        # a tint of the accent: the gold's hue at the tint's own lightness
            gh, _, gs = colorsys.rgb_to_hls(*(v / 255 for v in (MOON_GOLD if dark else DAY_GOLD)))
            h, s = gh, min(gs, .5)
        elif key.startswith("Foreground"):      # the accent as text
            return MOON_GOLD if on_dark else DAY_GOLD_INK
        else:                                   # the accent itself
            return MOON_GOLD if dark else DAY_GOLD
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
        on_dark = dark
        if cp.has_option(sec, "BackgroundNormal"):
            on_dark = lum(tuple(map(int, cp.get(sec, "BackgroundNormal").split(",")))) < .2
        for k, v in cp.items(sec):
            parts = v.split(",")
            if len(parts) == 3 and all(p.strip().isdigit() for p in parts):
                cp.set(sec, k, ",".join(map(str, remap(tuple(map(int, parts)), k, dark, on_dark))))
    # Text on the accent is dark: white on the gold is 1.7:1 by night and 3.5:1 by day.
    for k, _ in cp.items("Colors:Selection"):
        if k.startswith("Foreground"):
            cp.set("Colors:Selection", k, "30,22,10" if k == "ForegroundInactive" else "17,17,17")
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

# Text and what it must reach against its surface: normal text 7:1, the rest 4.5:1.
NEEDS = (("ForegroundNormal", 7.0), ("ForegroundInactive", 4.5), ("ForegroundActive", 4.5), ("ForegroundLink", 4.5))


def ensure(cp, sec, k, need):
    """Move a text colour away from its background until it meets `need`."""
    bg = tuple(map(int, cp.get(sec, "BackgroundNormal").split(",")))
    fg = tuple(map(int, cp.get(sec, k).split(",")))
    step = -1 if lum(bg) > .2 else 1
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
        for k, need in NEEDS:
            if sec == "Colors:Selection":
                need = min(need, 4.5)
            fg = tuple(map(int, cp.get(sec, k).split(",")))
            r = contrast(fg, bg)
            mark = "ok " if r >= need else "LOW"
            print(f"  {mark} {name:12} {sec:22} {k:19} {r:5.2f} (need {need})")
            if r < need:
                bad.append((sec, k, r))
        # the accent as a mark on this surface: a focus ring, a ticked box
        if sec != "Colors:Selection":
            for k in ("DecorationFocus", "DecorationHover"):
                r = contrast(tuple(map(int, cp.get(sec, k).split(","))), bg)
                mark = "ok " if r >= 3 else "LOW"
                print(f"  {mark} {name:12} {sec:22} {k:19} {r:5.2f} (need 3.0)")
                if r < 3:
                    bad.append((sec, k, r))
    return bad

if __name__ == "__main__":
    light, darkf, out = sys.argv[1:4]
    bad = []
    for src, name, dark in ((light, "Tlonix Day", False), (darkf, "Tlonix Night", True)):
        cp = build(src, name, dark)
        for sec in cp.sections():
            if sec.startswith("Colors:") and cp.has_option(sec, "BackgroundNormal"):
                for k, need in NEEDS:
                    if cp.has_option(sec, k):
                        ensure(cp, sec, k, min(need, 4.5) if sec == "Colors:Selection" else need)
                if sec != "Colors:Selection":   # on a grey surface the day's gold goes a shade darker to stay a clear mark
                    for k in ("DecorationFocus", "DecorationHover"):
                        ensure(cp, sec, k, 3.0)
        bad += check(cp, name)
        with open(f"{out}/{name.replace(' ', '')}.colors", "w") as f:
            cp.write(f, space_around_delimiters=False)
    sys.exit(1 if bad else 0)
