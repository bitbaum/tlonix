#!/usr/bin/env python3
"""Tlonix look: day and night for the desktop, by the real sun.

Run every ten minutes by a user timer. It computes how high the sun stands
over the place (no network: a formula and the clock) and asks Plasma for the
Tlonix Day colour scheme above 3 degrees and Tlonix Night below, the same
moment the sky wallpaper turns. The place is the one given in the system's
configuration, or else the city the time zone is named after; with neither
(a zone like UTC names no city) it changes nothing and says why.

It leaves a choice alone. If you picked another colour scheme in System
Settings, it does nothing until you pick Tlonix Day or Tlonix Night again.
The dark panel is set once per user and is yours to change afterwards.

It also makes the sky the wallpaper: of each desktop once, the first time it
meets that desktop, and only if the desktop still shows Plasma's default
picture. It asks the running Plasma to do that. Nothing is put into a folder
of Plasma's for it: a file of ours in there once kept the lock screen from
loading. A screen plugged in later gets the sky and a bar the same way, and a
computer with a touch screen gets keys to tap, once.

    tlonix-look                  switch if needed, print what was decided
    tlonix-look --dry-run        decide and print, change nothing
    tlonix-look --screens        only the sky and the bar for a screen that is new
                                 (KWin asks for it when the screens change)
    tlonix-look --leave          give this desktop back to Plasma's defaults
                                 (wallpaper, colours, panel) and stay out of it
    tlonix-look --join           the opposite: the sky and the sun's colours again
    tlonix-look --at 2026-06-21T12:00 --dry-run
    tlonix-look --check-against astro-reference.json   compare the formula with an ephemeris
"""
import argparse
import datetime as dt
import json
import math
import os
import re
import shutil
import fcntl
import glob
import subprocess
import sys
import time

DAY, NIGHT = "TlonixDay", "TlonixNight"
DAY_FROM = 3.0  # degrees of solar elevation: day above, night below
# Schemes this program may replace: ours, and Plasma's default (nothing chosen).
OURS = {DAY, NIGHT, "", "BreezeLight"}
ZONES = os.environ.get("TLONIX_ZONES", "")
STATE = os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "tlonix")
LEFT = os.path.join(STATE, "left")  # exists: this person asked Tlonix to stay out of their desktop
SKY = "com.tlonix.sky"
GLASS = "com.tlonix.glass"  # the style of the panel and of what opens from it
KEYS = "/run/current-system/sw/share/applications/org.kde.plasma.keyboard.desktop"  # Plasma's keys to tap


def elevation(now_utc, lat, lon):
    """Solar elevation in degrees, without refraction.

    The Astronomical Almanac's low-precision formula, the same one the
    wallpaper uses (astro.js), so the colours and the sky turn together.
    """
    n = now_utc.timestamp() / 86400 + 2440587.5 - 2451545  # days from J2000
    mean = (280.460 + 0.9856474 * n) % 360
    g = math.radians((357.528 + 0.9856003 * n) % 360)
    lam = math.radians(mean + 1.915 * math.sin(g) + 0.020 * math.sin(2 * g))
    eps = math.radians(23.439 - 0.0000004 * n)
    ra = math.degrees(math.atan2(math.cos(eps) * math.sin(lam), math.cos(lam)))
    dec = math.asin(math.sin(eps) * math.sin(lam))
    sidereal = (280.46061837 + 360.98564736629 * n + lon) % 360
    ha = math.radians(sidereal - ra)
    la = math.radians(lat)
    return math.degrees(math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(ha)))


def check_against(path):
    """Compare elevation() with stored ephemeris values; 0 if within 0.03 degree."""
    with open(path, encoding="utf-8") as f:
        ref = json.load(f)
    worst = 0.0
    for row in ref["rows"]:
        t, lat, lon, alt = row[0], row[1], row[2], row[5]
        worst = max(worst, abs(elevation(dt.datetime.fromtimestamp(t, dt.timezone.utc), lat, lon) - alt))
    ok = worst <= 0.03
    print(f"sun elevation: at most {worst:.4f} degrees from {ref['source']} over {len(ref['rows'])} samples"
          f" ({'within' if ok else 'OUTSIDE'} the 0.03 allowed)")
    return 0 if ok else 1


def zone_name():
    """The system's time zone name ("Europe/Lisbon"), or "" when it has none."""
    tz = os.environ.get("TZ", "").lstrip(":")
    if tz and not tz.startswith("/"):
        return tz
    try:
        target = os.path.realpath("/etc/localtime")
    except OSError:
        return ""
    return target.split("/zoneinfo/", 1)[1] if "/zoneinfo/" in target else ""


def place():
    """(latitude, longitude, how we know), or (None, None, why not). Never asks the network."""
    zone = zone_name()
    try:
        with open(ZONES, encoding="utf-8") as f:
            city = json.load(f).get(zone)
    except (OSError, ValueError):
        city = None
    if city:
        return city[0], city[1], f"time zone {zone}"
    return None, None, (f"the time zone {zone} names no city" if zone else "this system has no time zone set")


def read(file, group, key):
    r = subprocess.run(["kreadconfig6", "--file", file, "--group", group, "--key", key],
                       capture_output=True, text=True)
    return r.stdout.strip()


def take_turns():
    """Let only one tlonix-look at a time change this person's desktop.

    The timer may start a run at the very moment somebody types `--leave` or
    `--join`. Without this, that run could read "Breeze Light" just after
    leave() set it, take it for Plasma's untouched default, and switch the
    colours back. With it, the second one waits until the first is done and
    then sees what the first left behind. The lock is let go when the program
    ends.
    """
    try:
        os.makedirs(STATE, exist_ok=True)
        lock = open(os.path.join(STATE, "lock"), "w")
        fcntl.flock(lock, fcntl.LOCK_EX)
        return lock
    except OSError:
        return None  # a home that cannot be written to: nothing to take turns over


def apply(tool, value):
    """Run one of Plasma's own plasma-apply-* tools; True only if it did its work.

    Started from the timer or from a terminal on the desktop, the tool finds
    the Wayland display. Started from anywhere else (a console, a remote
    login) there is none, and without one the tool would crash. It only has to
    write a setting and tell Plasma over D-Bus, so there it is told to open no
    window.
    """
    env = dict(os.environ)
    if not env.get("WAYLAND_DISPLAY"):
        env["QT_QPA_PLATFORM"] = "offscreen"
    r = subprocess.run([tool, value], check=False, capture_output=True, env=env)
    return r.returncode == 0


def panel_once():
    """The dark panel: applied once per user, then never touched again."""
    old, mark = os.path.join(STATE, "panel-style-set"), os.path.join(STATE, "panel-style-glass")
    if os.path.exists(mark):
        return
    # Whoever got Plasma's dark style from here before gets the glass; a style
    # chosen by hand is a choice.
    ours = ("", "default", "breeze-dark") if os.path.exists(old) else ("", "default")
    if read("plasmarc", "Theme", "name") in ours:
        if not apply("plasma-apply-desktoptheme", GLASS):
            return  # not marked: the next run tries again
    os.makedirs(STATE, exist_ok=True)
    open(mark, "w").close()


def plasma(script, said=None):
    """Run a line of Plasma's own desktop scripting in the running desktop.

    True if Plasma ran it. What the script printed is appended to `said`.
    """
    r = subprocess.run(["busctl", "--user", "call", "org.kde.plasmashell", "/PlasmaShell",
                        "org.kde.PlasmaShell", "evaluateScript", "s", script], capture_output=True, text=True)
    if r.returncode == 0 and said is not None:
        said.append(r.stdout)
    return r.returncode == 0


# The sky for a desktop that still shows Plasma's default picture. A desktop
# whose owner chose a picture, or another kind of wallpaper, is left as it is.
TO_THE_SKY = ('if (d.wallpaperPlugin === "org.kde.image") { '
              'd.currentConfigGroup = ["Wallpaper", "org.kde.image", "General"]; '
              f'if (d.readConfig("Image", "") === "") d.wallpaperPlugin = "{SKY}"; }}')


CLOCKS = ("com.tlonix.clock", "org.kde.plasma.digitalclock")


def parts(menu, notices, clock):
    """Plasma's scripting that puts one set of menu, clock and notices where the other was."""
    pairs = (("com.tlonix.launcher", "org.kde.plasma.kickoff"), ("com.tlonix.notices", "org.kde.plasma.notifications"))
    return """
var CLOCKS = %s, CLOCK = "%s", MENUS = %s, MENU = "%s", TOLD = %s, TELLS = "%s";
var but = function (s) { return String(s || "").split(",").filter(function (x) { return x && TOLD.indexOf(x) < 0; }); };
if (knownWidgetTypes.indexOf(MENU) >= 0 && knownWidgetTypes.indexOf(CLOCK) >= 0) panels().forEach(function (p) { p.widgets().forEach(function (w) {
  if (MENUS.indexOf(w.type) >= 0 && w.type !== MENU) {
    var at = w.index; w.remove(); var k = p.addWidget(MENU); k.index = at;
  } else if (CLOCKS.indexOf(w.type) >= 0 && w.type !== CLOCK) {
    var ours = w.type === CLOCKS[0], place = w.index;
    w.currentConfigGroup = [ours ? "General" : "Appearance"];
    var cities = String(w.readConfig(ours ? "cities" : "selectedTimeZones", "")).split(",").filter(function (z) { return z.indexOf("/") > 0; });
    w.remove(); var c = p.addWidget(CLOCK); c.index = place;
    c.currentConfigGroup = [ours ? "Appearance" : "General"];
    if (cities.length) c.writeConfig(ours ? "selectedTimeZones" : "cities", ours ? ["Local"].concat(cities) : cities.slice(0, 6));
    c.reloadConfig();
  } else if (w.type === "com.tlonix.playing" && CLOCK !== CLOCKS[0]) {
    w.remove();
  } else if (w.type === "org.kde.plasma.systemtray") {
    w.currentConfigGroup = ["General"];
    w.writeConfig("knownItems", but(w.readConfig("knownItems", "")).concat(TOLD));
    w.writeConfig("extraItems", but(w.readConfig("extraItems", "")).concat([TELLS]));
    w.reloadConfig();
  }
}); });
""" % (json.dumps(CLOCKS), clock, json.dumps(pairs[0]), menu, json.dumps(pairs[1]), notices)


TO_PLASMAS_PARTS = parts("org.kde.plasma.kickoff", "org.kde.plasma.notifications", CLOCKS[1])
TO_OUR_PARTS = parts("com.tlonix.launcher", "com.tlonix.notices", CLOCKS[0])


def sky_once(wait=90):
    """The sky as the wallpaper of each desktop, offered once per desktop.

    The desktops already offered it are written down (by Plasma's number for
    each), so a desktop somebody later gives back to Plasma's default picture
    keeps it, and a screen plugged in next month gets the sky. The first
    time, Plasma may still be starting: it is asked again for a while.
    """
    bus = os.environ.get("DBUS_SESSION_BUS_ADDRESS") or os.path.exists(os.path.join(os.environ.get("XDG_RUNTIME_DIR", "/nowhere"), "bus"))
    if not shutil.which("busctl") or not bus:
        return  # no desktop session to ask
    mark = os.path.join(STATE, "desktops-offered-the-sky")
    met = set()
    if os.path.exists(mark):
        met = set(int(n) for n in re.findall(r"\d+", open(mark).read()))
    script = (f"const met = [{','.join(str(n) for n in sorted(met))}]; const all = []; "
              "for (const d of desktops()) { all.push(d.id); if (met.indexOf(d.id) >= 0) continue; "
              + TO_THE_SKY + " } print(all.join(','));")
    until = time.monotonic() + (0 if met else wait)
    while True:
        said = []
        now = set()
        if plasma(script, said):
            now = set(int(n) for n in re.findall(r"\d+", said[0]))
        if now or time.monotonic() >= until:
            break
        time.sleep(2)
    if now - met:
        os.makedirs(STATE, exist_ok=True)
        with open(mark, "w") as f:
            f.write(" ".join(str(n) for n in sorted(met | now)) + "\n")


# A bar like the one that is there (Virgil may have given the desktop another
# shape), on each screen named in `wanted` that has none. A bar is known as in
# the first layout: by its role, or by its status corner. A dock is not copied:
# there is one. It answers with what it has seen: where Plasma's screens are (a
# new one can be KWin's before it is Plasma's), and which have a bar now.
A_BAR = """
(function (wanted) {
  var read = function (o, group, key) { o.currentConfigGroup = [group]; return String(o.readConfig(key, "")); };
  var bars = panels().filter(function (p) {
    // (A panel of a screen that is gone: asked for its height, Plasma falls.)
    if (p.screen < 0 || p.screen >= screenCount) return false;
    var role = read(p, "General", "TlonixRole");
    return role === "bar" || (role === "" && p.widgets().some(function (w) { return w.type === "org.kde.plasma.systemtray"; }));
  });
  if (!bars.length) return;
  var like = bars[0];
  for (var s = 0; s < screenCount; s++) {
    var at = screenGeometry(s).x + "," + screenGeometry(s).y;
    var has = bars.some(function (p) { return p.screen === s; }), give = !has && wanted.indexOf(at) >= 0;
    print("screen " + at + (has || give ? " bar;" : " bare;"));
    if (!give) continue;
    var bar = new Panel();
    // (Asked for the first screen, Plasma takes it as done already: see the first layout.)
    if (s === 0 && screenCount > 1) bar.screen = 1;
    bar.screen = s;
    bar.currentConfigGroup = ["General"];
    bar.writeConfig("TlonixRole", "bar");
    ["location", "lengthMode", "alignment", "height", "floating", "hiding", "opacity"].forEach(function (k) { bar[k] = like[k]; });
    // (Plasma lists them as they were added, not as they stand.)
    like.widgets().sort(function (a, b) { return a.index - b.index; }).forEach(function (w) {
      var made = bar.addWidget(w.type);
      if (!made) return;
      if (w.type === "org.kde.plasma.systemtray") {
        // Its settings name a panel inside it, which is its own.
        if (knownWidgetTypes.indexOf("com.tlonix.notices") >= 0) {
          made.currentConfigGroup = ["General"];
          made.writeConfig("knownItems", ["org.kde.plasma.notifications"]);
        }
      } else ["General", "Appearance"].forEach(function (group) {
        w.currentConfigGroup = [group]; made.currentConfigGroup = [group];
        w.configKeys.forEach(function (key) {
          // (A list is read as one text, and written as one it would be one entry.)
          var value = w.readConfig(key), list = typeof value === "string" && value.indexOf(",") >= 0;
          made.writeConfig(key, list ? value.split(",") : value);
        });
      });
      made.reloadConfig();
    });
  }
})(%s);
"""


def screens_now():
    """The screens in use, {name: "x,y"}: Plasma counts them, only KWin has names for them."""
    if not os.environ.get("WAYLAND_DISPLAY"):
        return {}  # from a console or a remote login the tool would crash (see apply)
    r = subprocess.run(["kscreen-doctor", "-j"], capture_output=True, text=True)
    try:
        outputs = json.loads(r.stdout)["outputs"]
        return {o["name"]: f"{o['pos']['x']},{o['pos']['y']}" for o in outputs if o["enabled"] and o["connected"]}
    except (ValueError, KeyError, TypeError):
        return {}


def bar_once():
    """A bar on a screen that was plugged in later, offered once per screen.

    Plasma lays a new person's bars out once, on the screens of that moment.
    The screens met are written down by name, with whether they had a bar: one
    without, that nobody plugged in just now, had it taken away, and stays so.
    When a screen comes, the others are looked at too: Plasma counts screens,
    and if the new one becomes the first, the bar goes there and leaves the
    old one bare. The first time, everything is only written down.
    """
    mark = os.path.join(STATE, "screens-offered-a-bar")
    try:
        with open(mark) as f:
            met = json.load(f)
    except (OSError, ValueError):
        met = {}
    now = screens_now()
    came = met and any(name not in met for name in now)
    said = []
    if not now or not plasma(A_BAR % json.dumps([at for name, at in now.items() if came and met.get(name, True)]), said):
        return  # Plasma is not up yet: the next run asks again
    seen = dict(re.findall(r"screen (-?\d+,-?\d+) (bar|bare);", said[0]))
    looked = {name: seen[at] == "bar" for name, at in now.items() if at in seen}
    # (Nothing seen: there is no bar yet to be like, or none is wanted.)
    if looked and {**met, **looked} != met:
        os.makedirs(STATE, exist_ok=True)
        with open(mark, "w") as f:
            json.dump({**met, **looked}, f)


def new_screens(looks=6):
    """The sky and the bar for a screen that just came. Plasma needs a moment to
    make its desktop, and a second screen of a dock comes after the first. The
    bar waits that moment too: Plasma may be about to bring back one of its own
    (a screen it knows, now in another socket), and then there would be two."""
    for _ in range(looks):
        sky_once(wait=0)
        time.sleep(2)
        bar_once()


def touch_screen():
    """Whether this computer has a touch screen, as udev knows it."""
    for file in glob.glob("/run/udev/data/c13:*"):  # 13: the kernel's number for what one types and points with
        try:
            with open(file) as f:
                if "E:ID_INPUT_TOUCHSCREEN=1\n" in f:
                    return True
        except OSError:
            pass
    return False


def keys_to_tap_once():
    """Keys to tap, where a finger can: Plasma's own, brought up when a finger
    touches a field. KWin keeps their program running, so a computer without a
    touch screen is not given them. Set once per person; what is chosen
    afterwards in System Settings (Virtual Keyboard) stays.
    """
    mark = os.path.join(STATE, "keys-to-tap-set")
    if os.path.exists(mark) or not os.path.exists(KEYS) or not touch_screen():
        return
    if not read("kwinrc", "Wayland", "InputMethod"):
        # (--notify: KWin starts them at once.)
        r = subprocess.run(["kwriteconfig6", "--notify", "--file", "kwinrc", "--group", "Wayland",
                            "--key", "InputMethod", KEYS], capture_output=True)
        if r.returncode:
            return  # not marked: the next run tries again
    os.makedirs(STATE, exist_ok=True)
    open(mark, "w").close()


def leave():
    """Undo, for the person running this, what Tlonix set on their desktop.

    Only what still is as Tlonix set it: a wallpaper, scheme or panel style
    chosen by hand since then is not touched. Afterwards this program does
    nothing for this person until `--join`.
    """
    # Tlonix stays out of this desktop from this moment on, whatever happens below.
    os.makedirs(STATE, exist_ok=True)
    open(LEFT, "w").close()
    done, failed = [], []
    if plasma(f'for (const d of desktops()) {{ if (d.wallpaperPlugin === "{SKY}") d.wallpaperPlugin = "org.kde.image"; }}'):
        done.append("the wallpaper is Plasma's own again wherever it was the sky")
    else:
        failed.append("the wallpaper (is Plasma running? Otherwise: right-click the desktop, Desktop and Wallpaper)")
    # The menu, the clock and the notices are Tlonix's own; without Tlonix they
    # would be holes in the panel. Plasma's stand in their places.
    if plasma(TO_PLASMAS_PARTS):
        done.append("the menu, the clock and the notifications are Plasma's again")
    else:
        failed.append("the menu, the clock and the notifications")
    if read("kdeglobals", "General", "ColorScheme") in (DAY, NIGHT):
        if apply("plasma-apply-colorscheme", "BreezeLight") and read("kdeglobals", "General", "ColorScheme") == "BreezeLight":
            done.append("the colours are Breeze Light")
        else:
            failed.append("the colours (System Settings, Colours)")
    if read("plasmarc", "Theme", "name") == GLASS:
        if apply("plasma-apply-desktoptheme", "default") and read("plasmarc", "Theme", "name") == "default":
            done.append("the panel follows the colours again")
        else:
            failed.append("the panel's style (System Settings, Plasma Style)")
    if read("kwinrc", "Wayland", "InputMethod") == KEYS and os.path.exists(os.path.join(STATE, "keys-to-tap-set")):
        subprocess.run(["kwriteconfig6", "--notify", "--file", "kwinrc", "--group", "Wayland",
                        "--key", "InputMethod", ""], capture_output=True)
        done.append("a finger brings up no keys to tap")
    # Plasma files a person's panels under its shell's name, and Tlonix's
    # shell has its own. So that the same panels are there under Plasma's own
    # shell, should Tlonix go: file them there too, once the sky is out of them.
    cfg = os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config")
    ours = os.path.join(cfg, "plasma-com.tlonix.shell-appletsrc")
    if os.path.exists(ours):
        for _ in range(20):
            with open(ours) as f:
                text = f.read()
                clean = f"wallpaperplugin={SKY}" not in text and "plugin=com.tlonix." not in text
            if clean:
                shutil.copyfile(ours, os.path.join(cfg, "plasma-org.kde.plasma.desktop-appletsrc"))
                break
            time.sleep(0.25)
    if done:
        print("Left: " + "; ".join(done) + ".")
    if failed:
        print("Could not change: " + "; ".join(failed) + ".")
    print("Tlonix will not change this desktop again until: tlonix-look --join")
    return 1 if failed else 0


def join():
    """The opposite of leave(): the sky wherever Plasma's default picture shows, and the sun's colours."""
    if os.path.exists(LEFT):
        os.remove(LEFT)
    for mark in ("panel-style-set", "panel-style-glass", "keys-to-tap-set"):
        if os.path.exists(os.path.join(STATE, mark)):
            os.remove(os.path.join(STATE, mark))
    plasma(TO_OUR_PARTS)
    plasma("for (const d of desktops()) { " + TO_THE_SKY + " }")
    return None  # and carry on: decide day or night now


def main():
    ap = argparse.ArgumentParser(description="Tlonix Day or Tlonix Night, by the sun.")
    ap.add_argument("--at", help="decide for this local time instead of now, e.g. 2026-06-21T12:00")
    ap.add_argument("--latitude", type=float, help="degrees north (with --longitude: skip the time zone)")
    ap.add_argument("--longitude", type=float, help="degrees east")
    ap.add_argument("--dry-run", action="store_true", help="print the decision, change nothing")
    ap.add_argument("--check-against", metavar="FILE", help="compare the sun formula with stored ephemeris values")
    ap.add_argument("--leave", action="store_true", help="give this desktop back to Plasma's defaults and stay out of it")
    ap.add_argument("--join", action="store_true", help="undo --leave: the sky and the sun's colours again")
    ap.add_argument("--screens", action="store_true", help="only the sky and the bar for a screen that is new")
    a = ap.parse_args()
    if a.check_against:
        return check_against(a.check_against)
    if not a.dry_run:
        turn = take_turns()  # noqa: F841 (held until the program ends)
    if a.leave:
        return leave()
    if a.join:
        join()
    elif os.path.exists(LEFT) and not a.dry_run:
        print("This desktop left the Tlonix look (tlonix-look --leave); nothing changed. To come back: tlonix-look --join")
        return 0
    if a.screens and not a.dry_run:
        new_screens()
        return 0
    if (a.latitude is None) != (a.longitude is None):
        ap.error("give both --latitude and --longitude, or neither")
    done = colours(a)
    if not a.dry_run and shutil.which("plasma-apply-colorscheme"):
        sky_once()
        bar_once()
        keys_to_tap_once()
    return done


def colours(a):
    """Tlonix Day or Tlonix Night, by the sun over the place."""

    now = dt.datetime.fromisoformat(a.at).astimezone() if a.at else dt.datetime.now().astimezone()
    if a.latitude is not None:
        lat, lon, how = round(a.latitude, 1), round(a.longitude, 1), "set by hand"
    else:
        lat, lon, how = place()
    if lat is None:
        # No place, no sun: nothing is guessed and nothing is changed.
        print(f"{now:%H:%M} no place to compute the sun for: {how}. "
              "Set tlonix.sky.location, or a time zone that names a city. Nothing changed.")
        return 0
    elev = elevation(now.astimezone(dt.timezone.utc), lat, lon)
    want = DAY if elev > DAY_FROM else NIGHT
    said = f"{now:%H:%M} sun {elev:+.1f} degrees over {lat:.1f}, {lon:.1f} ({how}): {want}"

    if a.dry_run or not shutil.which("plasma-apply-colorscheme"):
        print(said + ("" if a.dry_run else " (no Plasma here, nothing changed)"))
        return 0
    panel_once()
    have = read("kdeglobals", "General", "ColorScheme")
    if have not in OURS:
        print(f"{said}; left alone, the colour scheme is {have}, chosen by hand")
    elif have != want:
        if apply("plasma-apply-colorscheme", want) and read("kdeglobals", "General", "ColorScheme") == want:
            print(f"{said}; switched from {have or 'the default'}")
        else:
            print(f"{said}; could not switch from {have or 'the default'}: plasma-apply-colorscheme failed")
            return 1
    else:
        print(said)
    return 0


if __name__ == "__main__":
    sys.exit(main())
