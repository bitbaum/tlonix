#!/usr/bin/env python3
"""Tlonix colours: the terminals in the desktop's own accent, by night or by day.

    tlonix-colours                       write the terminals' colours as things are now
    tlonix-colours terminal              which it is: "dark" or "desktop"
    tlonix-colours terminal desktop      terminals are light when the desktop is light
    tlonix-colours terminal dark         terminals are always dark (as they come)
    tlonix-colours --check               every colour against its ground; for the build

The accent is the desktop's either way. If the one chosen would be too faint
to read on the terminal's ground, it is made lighter or darker until it is not.

It writes into ~/.local/state/tlonix/terminal, which is Tlonix's, and each
terminal's settings in /etc read from there; a settings file of your own is
read after them, or instead of them, and is never touched. The one other
place is ~/.local/share/konsole/Tlonix.colorscheme, because Konsole looks
nowhere else, and only while it differs from the one that comes with Tlonix.

It runs at login and whenever the desktop's colours change (a systemd path
unit looks at kdeglobals and tlonixrc), and then ends.
"""
import colorsys
import fcntl
import json
import os
import signal
import subprocess
import sys

HERE = os.environ.get("TLONIX_TERMINAL", "")  # terminal.json, and night/ and day/ with a file for each terminal
HOME = os.path.expanduser("~")
# (Not XDG_STATE_HOME: Alacritty's settings can name a home folder and no variable.)
OUT = os.path.join(HOME, ".local/state/tlonix/terminal")
KONSOLE = os.path.join(os.environ.get("XDG_DATA_HOME") or os.path.join(HOME, ".local/share"), "konsole/Tlonix.colorscheme")
MARK = "# Written by tlonix-colours, and written again when the desktop's colours change.\n"
TEXT = 4.5  # WCAG's least contrast for a text


def rgb(colour):
    """(r, g, b) of "#rrggbb" or of KDE's "r,g,b"; None if it is neither."""
    try:
        c = [int(colour[i:i + 2], 16) for i in (1, 3, 5)] if colour.startswith("#") else [int(x) for x in colour.split(",")[:3]]
    except ValueError:
        return None
    return tuple(c) if len(c) == 3 and all(0 <= x <= 255 for x in c) else None


def light(colour):
    """Relative luminance, 0 to 1."""
    r, g, b = (v / 12.92 if v <= .03928 else ((v + .055) / 1.055) ** 2.4 for v in (x / 255 for x in rgb(colour)))
    return .2126 * r + .7152 * g + .0722 * b


def contrast(a, b):
    a, b = sorted((light(a), light(b)), reverse=True)
    return (a + .05) / (b + .05)


def readable(colour, palette):
    """The colour, moved away from the palette's ground only as far as a text needs."""
    h, l, s = colorsys.rgb_to_hls(*(v / 255 for v in rgb(colour)))
    step = -.01 if light(palette["ground"]) > .2 else .01
    while True:
        out = "#%02x%02x%02x" % tuple(round(v * 255) for v in colorsys.hls_to_rgb(h, l, s))
        if min(contrast(out, palette["ground"]), contrast(out, palette["surface"])) >= TEXT:
            return out
        l = min(1, max(0, l + step))


def read(file, group, key):
    r = subprocess.run(["kreadconfig6", "--file", file, "--group", group, "--key", key], capture_output=True, encoding="utf-8", errors="replace")
    return r.stdout.strip()


def choice():
    return "desktop" if read("tlonixrc", "Terminal", "Colours") == "desktop" else "dark"


def desktop():
    """("day" or "night", the accent or None for Tlonix's own)."""
    scheme = read("kdeglobals", "General", "ColorScheme")
    ground = read("kdeglobals", "Colors:Window", "BackgroundNormal")
    if rgb(ground):
        hue = "day" if light(ground) > .2 else "night"
    else:
        hue = "night" if "Dark" in scheme or "Night" in scheme else "day"
    accent = read("kdeglobals", "General", "AccentColor")
    if not rgb(accent) and scheme and not scheme.startswith("Tlonix"):
        accent = read("kdeglobals", "Colors:Selection", "BackgroundNormal")
    return hue, accent if rgb(accent) else None


def put(path, text):
    """True if the file had to change. In one step, so that nobody reads half of it."""
    try:
        with open(path, encoding="utf-8") as f:
            if f.read() == text:
                return False
    except (OSError, UnicodeDecodeError):
        pass
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + ".new", "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(path + ".new", path)
    return True


def konsole(text, comes_with):
    try:
        with open(KONSOLE, encoding="utf-8", errors="replace") as f:
            if not f.read().startswith(MARK):
                return  # somebody's own of the same name
    except FileNotFoundError:
        pass
    if text != comes_with:
        put(KONSOLE, MARK + text)
    elif os.path.exists(KONSOLE):
        os.remove(KONSOLE)


def tell(program, number):
    """Ask the running windows of a terminal to read their settings again.

    Only one that listens for the signal: any other would be ended by it.
    """
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            if os.stat(f"/proc/{pid}").st_uid != os.getuid():
                continue
            if os.path.basename(os.readlink(f"/proc/{pid}/exe")) not in (program, f".{program}-wrapped"):
                continue
            with open(f"/proc/{pid}/status", encoding="ascii", errors="replace") as f:
                caught = next(int(line.split()[1], 16) for line in f if line.startswith("SigCgt"))
            if caught >> (number - 1) & 1:
                os.kill(int(pid), number)
        except (OSError, StopIteration):
            continue


def stamp():
    """Which writing of the two files this is."""
    at = os.environ.get("XDG_CONFIG_HOME") or os.path.join(HOME, ".config")
    out = []
    for name in ("kdeglobals", "tlonixrc"):
        try:
            s = os.stat(os.path.join(at, name))
            out.append((s.st_ino, s.st_mtime_ns))
        except OSError:
            out.append(None)
    return out


def look_again():
    """Tell the open programs that the colours are new.

    Plasma's own tool for the accent (plasma-apply-colorscheme --accent-color,
    6.8) says so before it has written them, and every open window is then one
    accent behind. Said once more, now that they are written: to the programs
    of Qt and KDE, and to what writes GTK's colours down (kde-gtk-config).
    Once for each change: what was said last is kept in a file.
    """
    now = "\n".join((read("kdeglobals", "General", "AccentColor"), read("kdeglobals", "Colors:Selection", "BackgroundNormal"))) + "\n"
    if not put(os.path.join(OUT, "said"), now):
        return
    name = b"AccentColor"
    for notice in (["/KGlobalSettings", "org.kde.KGlobalSettings", "notifyChange", "ii", "0", "0"],
                    ["/kdeglobals", "org.kde.kconfig.notify", "ConfigChanged", "a{saay}", "1", "General", "1", str(len(name)), *map(str, name)]):
        subprocess.run(["busctl", "--user", "emit", *notice], capture_output=True, check=False)


def write():
    with open(os.path.join(HERE, "terminal.json"), encoding="utf-8") as f:
        palettes = json.load(f)
    hue, chosen = desktop()
    if choice() == "dark":
        hue = "night"
    accent = readable(chosen, palettes[hue]) if chosen else palettes[hue]["accent"]

    def filled(hue, name, accent):
        with open(os.path.join(HERE, hue, name), encoding="utf-8") as f:
            return f.read().replace("@accent@", accent)

    changed = set()
    for name, comment in (("kitty.conf", "# "), ("ghostty.conf", "# "), ("alacritty.toml", "# "), ("wezterm.lua", "-- ")):
        if put(os.path.join(OUT, name), comment + MARK[2:] + filled(hue, name, accent)):
            changed.add(name)
    # Alacritty and WezTerm look at the file themselves.
    if "kitty.conf" in changed:
        tell("kitty", signal.SIGUSR1)
    if "ghostty.conf" in changed:
        tell("ghostty", signal.SIGUSR2)
    look_again()
    konsole(filled(hue, "Tlonix.colorscheme", accent), filled("night", "Tlonix.colorscheme", palettes["night"]["accent"]))
    print(f"terminals: {hue}, accent {accent}" + ("" if changed else " (as before)"))


def check():
    with open(os.path.join(HERE, "terminal.json"), encoding="utf-8") as f:
        palettes = json.load(f)
    bad = 0

    def need(what, a, b, least=TEXT):
        nonlocal bad
        ratio = contrast(a, b)
        bad += ratio < least
        print(f"  {'ok ' if ratio >= least else 'LOW'} {what:34} {ratio:5.2f} (need {least})")

    for hue in ("night", "day"):
        p = palettes[hue]
        for name in ("ink", "quiet", "faint", "accent"):
            need(f"{hue}: {name}", p[name], p["ground"])
            need(f"{hue}: {name} on the raised surface", p[name], p["surface"])
        need(f"{hue}: ink where it is marked", p["ink"], p["marked"])
        for i, c in enumerate(p["colours"]):
            if (hue, i) == ("night", 0):
                continue  # the night's black: a ground, on which the text below has to show
            need(f"{hue}: colour {i}", c, p["ground"])
        need(f"{hue}: white on black", p["colours"][15] if hue == "night" else p["ground"], p["colours"][0])
        # Whatever accent somebody picks in System Settings, black and white too.
        for r in range(0, 256, 51):
            for g in range(0, 256, 51):
                for b in range(0, 256, 51):
                    a = readable("#%02x%02x%02x" % (r, g, b), p)
                    if min(contrast(a, p["ground"]), contrast(a, p["surface"])) < TEXT:
                        print(f"  LOW {hue}: the accent {r},{g},{b} became {a}")
                        bad += 1
        if readable(p["accent"], p) != p["accent"]:
            print(f"  LOW {hue}: Tlonix's own accent would be changed")
            bad += 1
    return 1 if bad else 0


def main(args):
    if args == ["--check"]:
        return check()
    if args == ["terminal"]:
        print(choice())
        return 0
    if len(args) == 2 and args[0] == "terminal" and args[1] in ("desktop", "dark"):
        subprocess.run(["kwriteconfig6", "--file", "tlonixrc", "--group", "Terminal", "--key", "Colours", args[1]], check=True)
        if choice() != args[1]:  # (on a full disk it writes nothing and says nothing)
            sys.exit("tlonix-colours: the choice was not kept; is the disk full?")
        args = []
    if args:
        asked = args[0] in ("-h", "--help")
        print(__doc__.strip(), file=sys.stdout if asked else sys.stderr)
        return 0 if asked else 2
    # One at a time: a choice made by hand also wakes the path unit.
    os.makedirs(OUT, exist_ok=True)
    alone = os.open(OUT, os.O_RDONLY)
    fcntl.flock(alone, fcntl.LOCK_EX)
    # An accent is written in two steps, and systemd does not look while this
    # runs: if a file is another one by the end, once more.
    for _ in range(5):
        before = stamp()
        write()
        if stamp() == before:
            break
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv[1:]))
    except (OSError, subprocess.CalledProcessError) as e:  # a full disk, a home that cannot be written
        sys.exit(f"tlonix-colours: {e}")
