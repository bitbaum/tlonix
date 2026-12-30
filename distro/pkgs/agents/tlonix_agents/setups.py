"""Your setup, to take along: `tlonix setup save | show | restore`.

One small file, in words a person can read: the apps added with Virgil, the
look, and the keys that were changed. It goes into a file, or to the account
this computer is linked to, there encrypted with a phrase only the person has.

A setup may come from anybody, so it can only name things: an app by its name
in NixOS, a setting of the look by the name Virgil gives it, a key for an
action that is in Tlonix's own list. Anything else in it, and nothing of it is
used. There is no place in it for a command, a path or an address. What
belongs to one computer alone (its screens, its battery, a local model) is not
carried. Apps go the way every change to the system goes: Virgil builds it and
asks.
"""

import base64
import datetime
import json
import math
import os
import re
import subprocess
import sys
import time

from . import account, look, mcp, virgil

AGE = os.environ.get("TLONIX_AGE") or "age"
MOST = 64 << 10
ABOUT = "A Tlonix setup: apps, look and keys. Use it with: tlonix setup restore FILE"
# What makes the desktop look as it does, and is not one computer's own. The
# shape comes first: it moves the bar that the next three are about.
LOOK = ["deskStyle", "panelSize", "panelPosition", "panelHiding", "theme", "accent", "textSize", "cursorSize", "animationSpeed", "nightLight", "nightLightWarmth", "nightLightSchedule", "world"]
APP = re.compile(r"[a-zA-Z0-9][a-zA-Z0-9._+-]{0,63}")  # (as guide/server/apps.mjs has it)

Trouble = account.Trouble


# ── keys, as Plasma counts them ──────────────────────────────────────────────

HELD = {"Meta": 0x10000000, "Ctrl": 0x04000000, "Alt": 0x08000000, "Shift": 0x02000000}
NAMED = {"Esc": 0, "Tab": 1, "Backtab": 2, "Backspace": 3, "Return": 4, "Enter": 5, "Ins": 6, "Del": 7, "Pause": 8, "Print": 9, "Home": 0x10, "End": 0x11, "Left": 0x12, "Up": 0x13, "Right": 0x14, "Down": 0x15, "PgUp": 0x16, "PgDown": 0x17}
NAMED = {k: 0x01000000 + v for k, v in NAMED.items()} | {f"F{n}": 0x0100002F + n for n in range(1, 36)} | {"Space": 0x20}
ALONE = {"Print", "Pause", *(f"F{n}" for n in range(1, 36))}


def number(key):
    """ "Meta+Shift+T" as Qt's number, or None: also for a key that would take a letter from typing."""
    *held, last = key[:-2].split("+") + ["+"] if key.endswith("++") else key.split("+")
    if any(h not in HELD for h in held) or len(set(held)) != len(held):
        return None
    if last not in ALONE and not {"Meta", "Ctrl", "Alt"} & set(held):
        return None
    code = NAMED.get(last) or (ord(last) if len(last) == 1 and "!" <= last <= "~" and not last.islower() else None)
    return code and sum(HELD[h] for h in held) + code


def name(code):
    last = code & 0x01FFFFFF
    key = next((k for k, v in NAMED.items() if v == last), chr(last) if 0x21 <= last <= 0x7E else "")
    said = "+".join([h for h, v in HELD.items() if code & v] + [key])
    return said if key and number(said) == code else None


def _bus(method, signature, *args):
    r = subprocess.run(["busctl", "--user", "--json=short", "call", "org.kde.kglobalaccel", "/kglobalaccel", "org.kde.KGlobalAccel", method, signature, *args], capture_output=True, text=True, timeout=10)
    if r.returncode:
        raise Trouble("The desktop did not answer about its keys (is this a Plasma session?)")
    return json.loads(r.stdout)["data"][0] if r.stdout.strip() else None


def _known():
    """Every action of Tlonix's one list of keys that has one key of its own: id -> (words, where Plasma keeps it, the key in the list)."""
    try:
        with open(look.KEYS, encoding="utf-8") as f:
            scheme = json.load(f)
    except (OSError, ValueError):
        return {}
    out = {}
    for i, a in scheme.get("actions", {}).items():
        if "…" not in (a.get("key") or "") and (a.get("kwin") or a.get("desktop")):
            out[i] = (a["does"], ["kwin", a["kwin"]] if a.get("kwin") else [f"{a['desktop']}.desktop", "_launch"], a.get("key"))
    for k in scheme.get("kept", []):
        if k.get("is"):
            out[k["is"][-2].removesuffix(".desktop") + "/" + k["is"][-1]] = (k["does"], k["is"][-2:], k["key"])
    return out


def _held(where, method="shortcutKeys"):
    """The keys an action has: their numbers. One that is several strokes after each other is None."""
    return [s[0][0] if not any(s[0][1:]) else None for s in _bus(method, "as", "4", *where, "", "") or [] if any(s[0])]


def _give(where, codes):
    _bus("setForeignShortcutKeys", "asa(ai)", "4", *where, "", "", str(len(codes)), *(str(n) for c in codes for n in (4, c, 0, 0, 0)))


def keys_now():
    """({id: [keys]} of what the person changed, the words of those that cannot be written down)."""
    changed, odd = {}, []
    for i, (does, where, listed) in _known().items():
        now = _held(where)
        # (What a KWin script registers has no usual key in Plasma's eyes: there the list says it.)
        if now in ([number(listed or "")], _held(where, "defaultShortcutKeys")):
            continue
        said = [c and name(c) for c in now]
        if None in said:
            odd.append(does)
        else:
            changed[i] = said
    return changed, odd


# ── this computer's setup, and any other ─────────────────────────────────────


def here():
    """(the setup of this computer, what had to be left out)."""
    left = []
    try:
        values = virgil.call("POST", "/api/values", {"ids": LOOK})["values"]
        styles = {i: values[i]["value"] for i in LOOK if _plain_value(values.get(i, {}).get("value"))}
    except virgil.NotRunning:
        styles = {}
        left.append("the look, because Virgil is not running (systemctl --user start tlonix-guide)")
    try:
        keys, odd = keys_now()
        left += [f"the key for: {does}" for does in odd]
    except (Trouble, OSError, subprocess.TimeoutExpired):
        keys = {}
        left.append("the keys, because the desktop did not answer")
    apps = [a for a in look._added() if isinstance(a, str) and APP.fullmatch(a)]
    return {"about": ABOUT, "tlonixSetup": 1, "made": time.strftime("%Y-%m-%d"), "apps": sorted(apps), "look": styles, "keys": keys}, left


def text_of(setup):
    return json.dumps(setup, indent=2, ensure_ascii=False) + "\n"


def _plain_value(v):
    return isinstance(v, (bool, int)) or (isinstance(v, float) and math.isfinite(v)) or (isinstance(v, str) and bool(re.fullmatch(r"[A-Za-z0-9 ._+:,#-]{1,80}", v)))


def read(text):
    """A setup from its text. One wrong thing in it, and it is refused whole."""

    def no(why):
        raise Trouble(f"This is not a setup Tlonix can use: {why}. Nothing was changed.")

    if len(text) > MOST:
        no("it is too large")
    try:
        s = json.loads(text)
    except (ValueError, RecursionError):
        no("it is not JSON")
    if not isinstance(s, dict) or s.get("tlonixSetup") != 1:
        no("it does not say \"tlonixSetup\": 1")
    apps, styles, keys = s.get("apps", []), s.get("look", {}), s.get("keys", {})
    for k in s:
        if k not in ("about", "tlonixSetup", "made", "apps", "look", "keys"):
            no(f"it names {k!r}, and a setup holds only apps, look and keys")
    if not re.fullmatch(r"\d{4}-\d\d-\d\d", str(s.get("made", "2026-01-01"))):
        no("its date is not a date")
    if not isinstance(apps, list) or len(apps) > 300 or not isinstance(styles, dict) or not isinstance(keys, dict):
        no("its lists are not lists")
    for a in apps:
        if not isinstance(a, str) or not APP.fullmatch(a) or ".." in a or a.endswith("."):
            no(f"{a!r} is not the name of an app")
    for i, v in styles.items():
        if i not in LOOK or not _plain_value(v):
            no(f"{i!r} is not a setting of the look, or has a value no setting has")
    for i, given in keys.items():
        if not re.fullmatch(r"[\w .()/-]{1,80}", i) or not isinstance(given, list) or len(given) > 4:
            no(f"{i!r} is not something a key is for")
        for key in given:
            if not isinstance(key, str) or not number(key):
                no(f"{key!r} is not a key a person can give to something")
    return {"about": ABOUT, "tlonixSetup": 1, **({"made": s["made"]} if "made" in s else {}), "apps": sorted(set(apps)), "look": styles, "keys": {i: list(dict.fromkeys(given)) for i, given in keys.items()}}


def _from_file(path):
    try:
        with open(path, encoding="utf-8") as f:
            return read(f.read(MOST + 1))
    except (OSError, UnicodeDecodeError) as e:
        raise Trouble(f"{path} could not be read ({getattr(e, 'strerror', None) or 'it is not text'})") from None


# ── the account ──────────────────────────────────────────────────────────────


def _age(args, given):
    """age asks for the phrase itself, at the terminal: it never passes through here."""
    try:
        r = subprocess.run([AGE, *args], input=given, stdout=subprocess.PIPE)
    except OSError as e:
        raise Trouble("The program that encrypts (age) is not here.") from e
    return r.stdout if r.returncode == 0 else None


def _from_account():
    status, out = account.with_key("GET", "/api/computers/setup")
    rows = out.get("setups")
    if status != 200 or not isinstance(rows, list):
        raise Trouble("tlonix.com did not give the setups. Try again later.")
    if not rows:
        raise Trouble("No setup is kept on your account yet. (tlonix setup save)")
    if not sys.stdin.isatty():
        raise Trouble("The setup is encrypted, and its phrase is asked for at a terminal.")
    try:
        found = [(datetime.datetime.fromisoformat(r["createdAt"]).astimezone(), base64.b64decode(r["ciphertext"], validate=True)) for r in rows]
    except (KeyError, TypeError, ValueError, OverflowError):
        raise Trouble("What tlonix.com gave is not a setup.") from None
    # (Beside the setup, not in it: `show --account` may go into a file.)
    print("On your account, the newest first:", file=sys.stderr)
    for n, (kept, _) in enumerate(found, 1):
        print(f"  {n}  kept {kept:%Y-%m-%d %H:%M}", file=sys.stderr)
    which = "1"
    if len(found) > 1:
        print("Which one? [1] ", end="", file=sys.stderr, flush=True)
        which = sys.stdin.readline().strip() or "1"
    if which not in [str(n) for n in range(1, len(found) + 1)]:
        raise Trouble("There is none with that number. Nothing was changed.")
    sealed = found[int(which) - 1][1]
    print("The phrase you gave it opens it.", file=sys.stderr)
    text = _age(["-d"], sealed)
    if text is None:
        raise Trouble("It was not opened. Nothing was changed.")
    return read(text.decode("utf-8", "replace"))


# ── the commands ─────────────────────────────────────────────────────────────


def save(path=None):
    if not path:
        try:
            account.linked()
        except Trouble:
            raise Trouble("Say where: tlonix setup save FILE. (Or link this computer first, to keep it on your account: tlonix account link)") from None
    setup, left = here()
    text = text_of(setup)
    print(text, end="")
    for what in left:
        print(f"Left out: {what}")
    if not (setup["apps"] or setup["look"] or setup["keys"]):
        raise Trouble("There is nothing to save.")
    read(text)  # (what is saved can be restored, or this says why not)
    if path:
        if os.path.lexists(path) and not account.confirm(f"{path} is there already. Write over it?", "Nothing was written."):
            return 1
        try:
            account.put(path, text, 0o666)
        except OSError as e:
            raise Trouble(f"{path} could not be written ({e.strerror})") from None
        print(f"Written to {path}. On another computer: tlonix setup restore FILE")
        return 0
    print("\nThat is all of it. It is encrypted here, with a phrase only you know: tlonix.com")
    print("cannot read it, and without the phrase nobody can open it again, not even we.")
    if not account.confirm("Keep it on your account?", "Nothing was sent."):
        return 1
    sealed = _age(["-p"], text.encode())
    if not sealed:
        raise Trouble("It was not encrypted, so nothing was sent.")
    status, out = account.with_key("PUT", "/api/computers/setup", {"scheme": "age-scrypt-v1", "ciphertext": base64.b64encode(sealed).decode()})
    if status != 200:
        raise Trouble(f"tlonix.com did not take it ({out.get('error') or status}).")
    print("Kept. On another computer that you linked: tlonix setup restore")
    return 0


def show(path=None, of_account=False):
    if path or of_account:
        setup = _from_file(path) if path else _from_account()
        print(text_of(setup), end="")
        return 0
    setup, left = here()
    print(text_of(setup), end="")
    for what in left:
        print(f"Left out: {what}")
    return 0


def _said(s, v):
    if s.get("type") == "toggle":
        return "on" if v else "off"
    for o in s.get("options") or []:
        if o["value"] == v:
            return o["label"]
    return f"{v} {s['unit']}" if s.get("unit") else str(v)


def _keys_said(keys):
    return " or ".join(keys) or "no key"


def differences(setup):
    """What the setup would change here: (apps to add, look, keys, what is not on this computer)."""
    not_here = []
    have = look._added()
    apps = [a for a in setup["apps"] if a not in have]
    styles = []
    if setup["look"]:
        known = {s["id"]: s for s in virgil.call("GET", "/api/catalogue")["settings"]}
        now = virgil.call("POST", "/api/values", {"ids": list(setup["look"])})["values"]
        for i in sorted(setup["look"], key=LOOK.index):
            v, was = setup["look"][i], now.get(i, {})
            if i not in known or "value" not in was:
                not_here.append(known.get(i, {}).get("name", i))
            elif was["value"] != v:
                styles.append((i, known[i]["name"], was.get("said") or _said(known[i], was["value"]), _said(known[i], v), v))
    keys = []
    if setup["keys"]:
        known = _known()
        for i, given in setup["keys"].items():
            if i not in known:
                not_here.append(f"a key for {i}")
                continue
            does, where, _ = known[i]
            now, want = _held(where), [number(k) for k in given]
            if now != want:
                keys.append((where, does, now, want, _keys_said([c and name(c) or "another key" for c in now]), _keys_said(given)))
    return apps, styles, keys, not_here


def restore(path=None):
    setup = _from_file(path) if path else _from_account()
    apps, styles, keys, not_here = differences(setup)
    for what in not_here:
        print(f"Not on this computer, so left as it is: {what}")
    if not (apps or styles or keys):
        print("This computer is like that setup already.")
        return 0
    if styles and virgil.call("GET", "/api/pending").get("items"):
        raise Trouble("Something is being tried in Virgil's window. Keep it or undo it there first, then do this again.")
    print("The setup, beside this computer:")
    if apps:
        print("  Apps it has and this computer does not:")
        print("    " + ", ".join(apps))
    for title, rows in (("Look", [(n, a, b) for _, n, a, b, _ in styles]), ("Keys", [(d, a, b) for _, d, _, _, a, b in keys])):
        if rows:
            print(f"  {title}:")
            for what, was, will in rows:
                print(virgil.plain(f"    {what}: {was} -> {will}"))
    print("Nothing is taken away: apps that are only here stay.")
    soon = " and ".join(w for w, any_ in (("the look", styles), ("the keys", keys)) if any_)
    says = [f"{soon[0].upper() + soon[1:]} change{'s' if soon == 'the look' else ''} now."] if soon else []
    says += ["Virgil builds the apps and asks you again, in his window."] if apps else []
    print(" ".join(says))
    if not account.confirm("Do it?"):
        return 1
    fine = True
    if styles:
        fine &= _wear(setup["look"], styles)
    if keys:
        fine &= _rebind(keys)
    if apps:
        fine &= _propose(apps)
    return 0 if fine else 1


def _wear(wanted, styles):
    changes = [(i, n, v) for i, n, _, _, v in styles]
    if any(i == "deskStyle" for i, _, _ in changes):
        # Another shape sets the bar anew, so what the setup says of the bar is said again after it.
        changes += [(i, i, wanted[i]) for i in LOOK[1:4] if i in wanted and i not in [c[0] for c in changes]]
        changes.sort(key=lambda c: LOOK.index(c[0]))
    failed = 0
    for i, n, v in changes:
        try:
            virgil.call("POST", "/api/preview", {"id": i, "value": v})
        except virgil.Refused as e:
            failed += 1
            print(virgil.plain(f"{n} stays as it is: {e}"))
    if failed < len(changes):
        virgil.call("POST", "/api/keep", {})
        print("The look is changed. Virgil lists it under Recently, with Undo.")
    return not failed


def _rebind(keys):
    taken = []
    try:
        # All are let go first, so that two that swap their keys do not stand in each other's way.
        for where, *_ in keys:
            _give(where, [])
        for where, does, before, want, *_ in keys:
            _give(where, want)
            if _held(where) != want:
                taken.append((where, does, [c for c in before if c]))
        for where, does, before in taken:
            _give(where, before)
            # (Its old key may be another's by now, if the setup gave it away.)
            then = "it stays as it was" if _held(where) == before else "it lost the one it had to something else in the setup (System Settings, Shortcuts gives it another)"
            print(virgil.plain(f"{does}: something else has that key here, so {then}."))
    except (Trouble, OSError, subprocess.TimeoutExpired):
        for undo in (lambda before: [], lambda before: [c for c in before if c]):
            for where, _, before, *_ in keys:
                try:
                    _give(where, undo(before))
                except (Trouble, OSError, subprocess.TimeoutExpired):
                    pass
        raise Trouble("The desktop stopped answering about its keys. What it still took was put back; look at them with Meta+K.") from None
    if len(taken) < len(keys):
        print("The keys are changed. (Meta+K shows them; System Settings, Shortcuts changes them)")
    return not taken


def _look_up(apps, facts):
    """What NixOS knows of each name: free, closed, or none. Asked of this computer's own package set.

    One it would refuse to build (broken, or known to be unsafe) is none: it would stop all the others.
    """
    names = " ".join(f'"{a}"' for a in apps)  # (APP lets nothing through that could end the quotes)
    find = f"""p: builtins.listToAttrs (map (n: {{ name = n; value =
      let r = builtins.tryEval (let v = p.lib.attrByPath (p.lib.splitString "." n) null p; in
        if !(p.lib.isDerivation v) then "none" else if v.meta.unfree or false then "closed" else builtins.seq v.drvPath "free");
      in if r.success then r.value else "none"; }}) [ {names} ])"""
    ref = f"{facts['flake']}#nixosConfigurations.{facts['configuration']}.pkgs"
    try:
        r = subprocess.run(["nix", "eval", "--json", ref, "--apply", find], capture_output=True, text=True, timeout=300, stdin=subprocess.DEVNULL)
        return json.loads(r.stdout)
    except (OSError, ValueError, subprocess.TimeoutExpired):
        raise Trouble("The apps could not be looked up in this computer's package set, so none was proposed. (tlonix virgil install NAME asks for one)") from None


def _propose(apps):
    facts = look.facts()
    if not facts.get("systemSettings") or not facts.get("configuration"):
        print("Virgil has no file for apps in this system's description, so he cannot add them")
        print("(tlonix.guide.systemSettings). Put them where your other packages are.")
        return False
    found = _look_up(apps, facts)
    free = [a for a in apps if found.get(a) == "free"]
    closed = [a for a in apps if found.get(a) == "closed"]
    gone = [a for a in apps if a not in free and a not in closed]
    if gone:
        print(f"This computer's NixOS does not have, or would not build: {', '.join(gone)}")
    path = os.path.join(facts["flake"], facts["systemSettings"])
    first = None
    if free:
        try:
            with open(path, encoding="utf-8") as f:
                before = f.read()
        except FileNotFoundError:
            before = None
        except OSError as e:
            raise Trouble(f"{path} could not be read ({e.strerror}), so no app was proposed.") from None
        try:
            if before:
                try:
                    now = json.loads(before)
                    now["packages"] = sorted({*now.get("packages", []), *free})
                except (ValueError, TypeError, AttributeError):
                    raise Trouble(f"{path} is not as Virgil writes it, so no app was proposed. Mend that file first.") from None
                after = json.dumps(now, indent=2, ensure_ascii=False) + "\n"
                few = ", ".join(free[:5]) if sum(map(len, free[:5])) < 120 else free[0]
                more = len(free) - len(few.split(", "))
                say = f"Add {len(free)} app{'s' if len(free) > 1 else ''} from your setup: {few}{f' and {more} more' if more else ''}."
                mcp.propose({"kind": "edit", "summary": say, "files": [{"file": facts["systemSettings"], "edits": [{"old_text": before, "new_text": after}]}]})
            else:  # nothing was ever added here: his first app makes the file
                first = free.pop(0)
                mcp.propose({"kind": "install", "value": first})
        except (mcp.Failed, virgil.Refused) as e:
            print(virgil.plain(f"The apps were not proposed: {e}"))
            return False
        if first:
            print(f"Virgil is building {first} and will ask you: Meta+Space.")
            if free:
                print("It is the first app he adds here. After your yes to it, do this again: the others come as one.")
        else:
            print("Virgil is building them, as one change, and will ask you: Meta+Space.")
    if closed:
        print("Not free software, so each needs a yes of its own, one after the other:")
        for a in closed:
            print(f"  tlonix virgil install {a}")
    return not gone


def main(own, words):
    what = words[0] if words else "show"
    flags = set(own)
    if len(words) > 2 or what not in ("save", "show", "restore") or flags - {"--account"} or (flags and (what != "show" or len(words) > 1)):
        print("tlonix setup [save [FILE] | show [FILE | --account] | restore [FILE]]", file=sys.stderr)
        return 2
    if what == "show":
        return show(words[1] if len(words) > 1 else None, "--account" in flags)
    return (save if what == "save" else restore)(words[1] if len(words) > 1 else None)
