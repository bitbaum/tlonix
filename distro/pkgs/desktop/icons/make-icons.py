"""The icons of the programs every Tlonix comes with: one tile of slate, one
drawing in the ink of the text, one detail in moon gold.

    make-icons.py OUT      writes OUT/<name>.svg, and each name's other names
"""
import os
import sys

INK, GOLD = "#ededf0", "#e8c07a"
TILE = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
<defs><linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#454b5a"/><stop offset="1" stop-color="#1e2129"/></linearGradient></defs>
<rect x="5" y="5" width="54" height="54" rx="13" fill="url(#t)" stroke="#6a7183" stroke-width="1.2"/>
%s
</svg>
"""


def line(d, colour=INK, width=4):
    return f'<path d="{d}" fill="none" stroke="{colour}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>'


def shape(d, colour=INK):
    return f'<path d="{d}" fill="{colour}"/>'


def dot(x, y, r, colour=INK):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{colour}"/>'


def box(x, y, w, h, r=2, colour=INK):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{colour}"/>'


# name: (the drawing, the other names programs ask for it by)
ICONS = {
    "utilities-terminal": (line("M18 22l11 10-11 10") + line("M34 43h13", GOLD), ["org.kde.konsole"]),
    "systemsettings": (
        line("M17 22h30M17 32h30M17 42h30", INK, 3) + dot(38, 22, 4.6, GOLD) + dot(25, 32, 4.6, GOLD) + dot(41, 42, 4.6, GOLD),
        ["preferences-system"],
    ),
    "gwenview": (dot(42, 23, 5.5, GOLD) + shape("M14 45l11-16a2 2 0 013.3 0l7 10 4-5a2 2 0 013.2 0l8 11z"), ["org.kde.gwenview"]),
    "okular": (
        shape("M20 14h17l9 9v25a2 2 0 01-2 2H20a2 2 0 01-2-2V16a2 2 0 012-2z")
        + line("M25 29h14M25 35h14M25 41h9", "#2a2e38", 2.6)
        + shape("M37 14l9 9h-7a2 2 0 01-2-2z", GOLD),
        ["org.kde.okular"],
    ),
    "kate": (line("M17 46h30", INK, 3) + line("M17 38h10", INK, 3) + shape("M27 38l2-7 14-14a3 3 0 014.3 0l.7.7a3 3 0 010 4.3L34 36z", GOLD), ["org.kde.kate", "accessories-text-editor", "kwrite", "org.kde.kwrite"]),
    "elisa": (dot(32, 32, 17) + '<g fill="none" stroke="#2a2e38" stroke-width="1.300"><circle cx="32" cy="32" r="13.500"/><circle cx="32" cy="32" r="10.200"/></g>' + dot(32, 32, 6.500, GOLD) + dot(32, 32, 1.700, "#1e2129"), ["org.kde.elisa"]),
    "ark": (box(14, 17, 36, 10, 2.5) + box(17, 29, 30, 19, 2.5) + box(27, 33, 10, 4, 2, GOLD), ["org.kde.ark"]),
    "spectacle": (line("M16 25v-6a3 3 0 013-3h6M39 16h6a3 3 0 013 3v6M48 39v6a3 3 0 01-3 3h-6M25 48h-6a3 3 0 01-3-3v-6") + dot(32, 32, 6, GOLD), ["org.kde.spectacle"]),
    "accessories-calculator": (
        box(18, 13, 28, 9, 2.5)
        + "".join(box(18 + 10.3 * x, 27 + 9 * y, 7.4, 6, 2) for y in range(3) for x in range(3) if (x, y) not in ((2, 1), (2, 2)))
        + box(38.6, 36, 7.4, 15, 2.5, GOLD),
        ["org.kde.kcalc", "kcalc"],
    ),
    "clock": ('<circle cx="32" cy="32" r="17" fill="none" stroke="' + INK + '" stroke-width="3"/>' + line("M32 22v10l7 5", GOLD, 3), ["org.kde.kclock", "preferences-system-time"]),
    "haruna": (shape("M25 19.500a2 2 0 013-1.700l19 12.500a2 2 0 010 3.400L28 46.200a2 2 0 01-3-1.700z") + box(16, 17, 4, 30, 2, GOLD), ["org.kde.haruna"]),
    "utilities-system-monitor": (line("M13 35h8l5-15 8 26 5-17 3 6h9", GOLD, 3.4) + line("M15 50h34", INK, 2), ["org.kde.plasma-systemmonitor"]),
    "preferences-desktop-emoticons": (
        dot(32, 32, 17) + dot(26, 28, 2.6, "#2a2e38") + dot(38, 28, 2.6, "#2a2e38") + line("M23.500 36.500a10 10 0 0017 0", "#c08a2e", 3.4),
        ["org.kde.plasma.emojier"],
    ),
    "tlonix-keys": (
        box(12, 19, 40, 26, 4)
        + "".join(box(16 + 7 * x, 23.5, 4.4, 4.4, 1.2, "#2a2e38") for x in range(5))
        + "".join(box(16 + 7 * x, 30.5, 4.4, 4.4, 1.2, "#2a2e38") for x in range(5))
        + box(21, 37.5, 22, 4, 1.4, "#c08a2e"),
        [],
    ),
    "cups": (
        box(21, 13, 22, 12, 2) + box(13, 24, 38, 18, 4) + dot(45, 30, 2.2, "#c08a2e") + box(20, 35, 24, 16, 2, GOLD) + line("M25 41h14M25 46h9", "#2a2e38", 2.2),
        [],
    ),
    "tlonix-get": (line("M32 15v21M23 28l9 9 9-9", GOLD) + line("M16 39v6a3 3 0 003 3h26a3 3 0 003-3v-6"), []),
}


def main(out):
    os.makedirs(out, exist_ok=True)
    for name, (drawing, others) in ICONS.items():
        with open(os.path.join(out, name + ".svg"), "w") as f:
            f.write(TILE % drawing)
        for other in others:
            os.symlink(name + ".svg", os.path.join(out, other + ".svg"))


if __name__ == "__main__":
    main(sys.argv[1])
