"""What this computer has and does, for a person and, with --json, for a program.

    tlonix settings [WORDS]   Virgil's settings, with their values now
    tlonix programs [WORDS]   the programs in the menu, and what was added by Virgil
    tlonix keys               every key, as it is now
    tlonix playing            what plays

Nothing here changes anything.
"""

import configparser
import json
import os
import re
import subprocess

from . import virgil

FACTS = os.environ.get("TLONIX_FACTS", "/etc/tlonix/facts.json")
KEYS = os.environ.get("TLONIX_KEYS_JSON", "/run/current-system/sw/share/tlonix/keys.json")


def facts():
    try:
        with open(FACTS, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _named(words, *texts):
    text = " ".join(t for t in texts if t).lower()
    return all(w in text for w in " ".join(words).lower().split())


def settings(words=()):
    known = virgil.call("GET", "/api/catalogue")["settings"]
    known = [s for s in known if _named(words, s["id"], s["name"], *(s.get("words") or s.get("synonyms") or []))]
    now = {}
    for i in range(0, len(known), 40):  # (he answers forty at a time)
        now |= virgil.call("POST", "/api/values", {"ids": [s["id"] for s in known[i : i + 40]]})["values"]
    out = []
    for s in known:
        row = {"id": s["id"], "name": s["name"], "type": s["type"], "level": s.get("level", "user")}
        row |= {k: s[k] for k in ("min", "max", "unit") if k in s}
        if s.get("options"):
            row["choices"] = [o["value"] for o in s["options"]]
        v = now.get(s["id"], {})
        row |= {k: v[k] for k in ("value", "said", "error") if k in v}
        out.append(row)
    return {"settings": out}


def _entry(path):
    p = configparser.RawConfigParser(strict=False, interpolation=None, delimiters=("=",), comment_prefixes=("#",))
    p.optionxform = str
    try:
        p.read(path, encoding="utf-8")
        return dict(p["Desktop Entry"])
    except (configparser.Error, KeyError, OSError, UnicodeDecodeError):
        return {}


def programs(words=()):
    home = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
    system = (os.environ.get("XDG_DATA_DIRS") or "/run/current-system/sw/share").split(":")
    seen = {}
    for base in [home, *system]:  # the first of a name wins, as in the menu
        apps = os.path.join(base, "applications")
        for at, _, files in os.walk(apps, followlinks=True):
            for f in files:
                if not f.endswith(".desktop"):
                    continue
                name = os.path.relpath(os.path.join(at, f), apps).replace("/", "-")[:-8]
                if name not in seen:
                    seen[name] = (_entry(os.path.join(at, f)), base == home)
    out = []
    for name, (e, own) in seen.items():
        if e.get("Type") != "Application" or "true" in (e.get("NoDisplay"), e.get("Hidden")):
            continue
        command = re.sub(r"\s*%[a-zA-Z]", "", e.get("Exec", ""))
        if _named(words, name, e.get("Name"), e.get("GenericName"), e.get("Keywords"), command):
            out.append({"id": name, "name": e.get("Name", name), "about": e.get("Comment") or e.get("GenericName") or "", "command": command, "from": "this person's own menu" if own else "the system"})
    out.sort(key=lambda a: a["name"].lower())
    return {"menu": out, "addedWithVirgil": _added()}


def _added():
    known = facts()
    if not known.get("systemSettings"):
        return []
    try:
        with open(os.path.join(known["flake"], known["systemSettings"]), encoding="utf-8") as f:
            return json.load(f).get("packages", [])
    except (OSError, ValueError, KeyError, AttributeError):
        return []


def keys():
    try:
        return {"asOf": "now", "groups": virgil.call("GET", "/api/keys")["groups"]}
    except virgil.NotRunning:
        pass
    # Virgil reads what the person changed by hand; without him it is the list the system was built with.
    try:
        with open(KEYS, encoding="utf-8") as f:
            scheme = json.load(f)
    except (OSError, ValueError):
        raise virgil.NotRunning(virgil.NOT_RUNNING) from None
    groups = {}
    for a in [*scheme.get("actions", {}).values(), *scheme.get("kept", [])]:
        if a.get("key"):
            groups.setdefault(a["group"], []).append({"does": a["does"], "key": a["key"]})
    return {"asOf": "the system was built", "groups": [{"name": n, "keys": k} for n, k in groups.items()]}


def _bus(*args):
    try:
        r = subprocess.run(["busctl", "--user", "--json=short", *args], capture_output=True, text=True, timeout=5)
        return json.loads(r.stdout) if r.returncode == 0 else None
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return None


def playing():
    """Every player the desktop knows (MPRIS), and Virgil's own radio."""
    out = []
    for n in _bus("list") or []:
        name = n.get("name", "")
        if not name.startswith("org.mpris.MediaPlayer2.") or name.endswith(".playerctld"):
            continue
        get = lambda i, p, name=name: (_bus("get-property", name, "/org/mpris/MediaPlayer2", i, p) or {}).get("data")
        meta = {k: v.get("data") for k, v in (get("org.mpris.MediaPlayer2.Player", "Metadata") or {}).items()}
        out.append({
            "player": get("org.mpris.MediaPlayer2", "Identity") or name[23:],
            "state": (get("org.mpris.MediaPlayer2.Player", "PlaybackStatus") or "unknown").lower(),
            "title": meta.get("xesam:title") or "",
            "by": ", ".join(meta.get("xesam:artist") or []),
        })
    try:
        radio = virgil.call("GET", "/api/catalogue").get("playing") or {}
        if radio.get("playing"):
            out.append({"player": "Virgil's radio", "state": "playing", "title": radio.get("name", ""), "by": ""})
    except (virgil.NotRunning, virgil.Refused):
        pass
    return {"players": out}


def show(command, found):
    """The same, for a person."""
    if command == "settings":
        for s in found["settings"]:
            yield f"{s['name']:<34} {s.get('said', '') if 'error' not in s else 'could not be read'}"
        if not found["settings"]:
            yield "No setting has these words. All of them: tlonix settings"
    elif command == "programs":
        for a in found["menu"]:
            yield f"{a['name']:<28} {a['about']}"
        if not found["menu"]:
            yield "No program in the menu has these words."
        if found["addedWithVirgil"]:
            yield f"Added with Virgil: {', '.join(found['addedWithVirgil'])}"
    elif command == "keys":
        for g in found["groups"]:
            yield g["name"]
            for k in g["keys"]:
                yield f"  {k['key']:<24} {k['does']}"
        if found["asOf"] != "now":
            yield "(as the system was built; Virgil is not running to say what was changed by hand)"
    elif command == "playing":
        for p in found["players"]:
            what = " by ".join(x for x in (p["title"], p["by"]) if x)
            yield f"{p['player']}: {p['state']}{', ' + what if what else ''}"
        if not found["players"]:
            yield "Nothing plays."
