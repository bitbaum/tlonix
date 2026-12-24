#!/usr/bin/env python3
"""Write the Plasma style com.tlonix.glass: the surface of the panel, of
everything that opens from it, and of the small labels under the pointer.

Plasma draws a surface out of nine pieces found by name in an SVG (the four
corners, the four edges, the middle), once as it looks and once as a mask.
Here all nine are cut from one rounded rectangle: near-black glass with a
hairline of light for an edge, the same as the notices, the on-screen
displays and Virgil's window. Everything this style does not name (buttons,
sliders, ...) Plasma takes from its own, in the colours of ./colors.

Run: python3 make-theme.py <Brand.qml> <outdir>
"""
import os, re, sys

brand = open(sys.argv[1]).read()
out = sys.argv[2]


def colour(name):
    """A colour of Brand.qml, as (#rrggbb, opacity)."""
    v = re.search(rf'color {name}: "#([0-9a-f]+)"', brand).group(1)
    return ("#" + v, 1.0) if len(v) == 6 else ("#" + v[2:], round(int(v[:2], 16) / 255, 3))


SURFACE, _ = colour("surface")
_, GLASS = colour("glass")
LINE, LINE_A = colour("line")


def pieces(prefix, r, at, fill, opacity, line):
    """The nine pieces of a rounded rectangle of corner r, its upper left at `at`."""
    x, y = at
    m = 20          # the middle's size
    a, b, e = x + r, x + r + m, x + 2 * r + m
    c, d, f = y + r, y + r + m, y + 2 * r + m
    s = f'fill="{fill}" fill-opacity="{opacity}"'
    # The hairline is a shape one pixel wide, not a stroke: a stroke makes the
    # piece a little larger than it is, and Plasma then leaves a gap beside it.
    h = f'fill="{LINE}" fill-opacity="{LINE_A}"' if line else None
    q = r - 1
    corner = {
        "topleft": (f"M{x} {c}A{r} {r} 0 0 1 {a} {y}V{c}Z", f"M{x} {c}A{r} {r} 0 0 1 {a} {y}V{y + 1}A{q} {q} 0 0 0 {x + 1} {c}Z"),
        "topright": (f"M{b} {y}A{r} {r} 0 0 1 {e} {c}H{b}Z", f"M{b} {y}A{r} {r} 0 0 1 {e} {c}H{e - 1}A{q} {q} 0 0 0 {b} {y + 1}Z"),
        "bottomright": (f"M{e} {d}A{r} {r} 0 0 1 {b} {f}V{d}Z", f"M{e} {d}A{r} {r} 0 0 1 {b} {f}V{f - 1}A{q} {q} 0 0 0 {e - 1} {d}Z"),
        "bottomleft": (f"M{a} {f}A{r} {r} 0 0 1 {x} {d}H{a}Z", f"M{a} {f}A{r} {r} 0 0 1 {x} {d}H{x + 1}A{q} {q} 0 0 0 {a} {f - 1}Z"),
    }
    side = {
        "top": ((a, y, m, r), (a, y, m, 1)),
        "bottom": ((a, d, m, r), (a, f - 1, m, 1)),
        "left": ((x, c, r, m), (x, c, 1, m)),
        "right": ((b, c, r, m), (e - 1, c, 1, m)),
        "center": ((a, c, m, m), None),
    }
    svg = []
    for name, (shape, edge) in corner.items():
        svg.append(f'<g id="{prefix}{name}"><path d="{shape}" {s}/>' + (f'<path d="{edge}" {h}/>' if h else "") + "</g>")
    for name, ((px, py, w, t), edge) in side.items():
        svg.append(f'<g id="{prefix}{name}"><rect x="{px}" y="{py}" width="{w}" height="{t}" {s}/>'
                   + (f'<rect x="{edge[0]}" y="{edge[1]}" width="{edge[2]}" height="{edge[3]}" fill="{LINE}" fill-opacity="{LINE_A}"/>' if h and edge else "") + "</g>")
    return svg


def hints(prefix, sizes, y):
    """How far the content stays from each edge."""
    top, side = sizes
    svg, x = [], 0
    for name, v in (("top", top), ("bottom", top), ("left", side), ("right", side)):
        w, t = (4, v) if name in ("top", "bottom") else (v, 4)
        svg.append(f'<rect id="{prefix}hint-{name}-margin" x="{x}" y="{y}" width="{w}" height="{t}" fill="#f0f"/>')
        x += 24
    return svg


def surface(path, r, margins, opacity, thick=None):
    svg = pieces("", r, (0, 0), SURFACE, opacity, True) + pieces("mask-", r, (80, 0), "#000000", 1, False) + hints("", margins, 80)
    if thick:
        svg += hints("thick-", thick, 110) + ['<rect id="thick-center" x="0" y="140" width="4" height="4" fill="#f0f"/>']
    svg.append('<rect id="hint-stretch-borders" x="110" y="80" width="4" height="4" fill="#f0f"/>')
    file = os.path.join(out, path + ".svg")
    os.makedirs(os.path.dirname(file), exist_ok=True)
    with open(file, "w") as f:
        f.write('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">\n' + "\n".join(svg) + "\n</svg>\n")


# Plasma asks for "solid" where nothing can shine through or a window lies
# against the panel, "translucent" where the picture is behind it.
# What opens (the launcher, the notices, the player) is read, and by day the
# picture behind it is bright: it lets less through than the panel does.
READ = 0.90


def light(rgb):
    """How bright a colour is (WCAG's relative luminance)."""
    r, g, b = (v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in rgb)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def parts(hexed):
    return [int(hexed[i:i + 2], 16) / 255 for i in (1, 3, 5)]


def readable(opacity):
    """Every ink of Brand.qml reads on this surface with pure white behind it."""
    ground = light([v * opacity + 1 - opacity for v in parts(SURFACE)])
    for ink in ("ink", "inkSoft", "inkFaint"):
        ratio = (light(parts(colour(ink)[0])) + 0.05) / (ground + 0.05)
        if ratio < 4.5:
            sys.exit(f"{ink} on a dialog of opacity {opacity} over white: {ratio:.2f}, and 4.5 is needed")


for folder, opacity in (("", GLASS), ("translucent/", 0.72), ("solid/", 0.97), ("opaque/", 1)):
    readable(max(opacity, READ))
    surface(folder + "dialogs/background", 14, (6, 6), max(opacity, READ))
    surface(folder + "widgets/panel-background", 14, (4, 6), opacity, thick=(6, 8))
    surface(folder + "widgets/background", 14, (10, 10), opacity)
    surface(folder + "widgets/tooltip", 10, (6, 8), max(opacity, GLASS))
