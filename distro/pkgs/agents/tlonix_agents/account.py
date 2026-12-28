"""This computer on your tlonix.com account, if you want that: `tlonix account`.

    link      a code to type on the website; no password is ever typed here
    status    whether it is linked, and what it said last
    report    says now what it says every hour, and shows it first
    steer     whether your page there may ask a few things of this computer (remote.py)
    unlink    gives the key back

The one part of `tlonix` for a person that opens a connection, and to one
address. It never does before the person linked the computer. The key it gets
can do four things (say how the computer is, keep an encrypted setup, fetch
them, and, if you allow it, ask what you want of the computer) and cannot sign in as the person. It lies in a file only they can read,
and is never an argument of a program or part of a message.
"""

import base64
import datetime
import http.client
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.parse

from . import virgil

HOME = "https://tlonix.com"
# (A stand-in for the tests, on this machine only: no other address is taken.)
AT = os.environ.get("TLONIX_ACCOUNT_URL", "")
if not re.fullmatch(r"http://127\.0\.0\.1:\d+", AT):
    AT = HOME
MOST = 4 << 20
WORDS = {
    "version": "the version of Tlonix",
    "update": "how its updates are going: current, ready, waiting, failed or off",
    "updatedAt": "since when it runs the system it runs",
}
PAUSE = float(os.environ.get("TLONIX_ACCOUNT_PAUSE", "3")) if AT != HOME else 3


class Trouble(Exception):
    """Something the person is told, in words."""


class Unlinked(Trouble):
    """The website no longer knows this computer's key."""


def ask(method, path, body=None, key=None, timeout=20):
    """One question to the website: (status, answer). A redirect is not followed, so the key goes nowhere else."""
    to = urllib.parse.urlsplit(AT)
    c = (http.client.HTTPSConnection if to.scheme == "https" else http.client.HTTPConnection)(to.netloc, timeout=timeout)
    head = {"accept": "application/json", "user-agent": "tlonix"}
    if body is not None:
        head["content-type"] = "application/json"
    if key:
        head["authorization"] = f"Bearer {key}"
    try:
        c.request(method, path, None if body is None else json.dumps(body), head)
        r = c.getresponse()
        text = r.read(MOST + 1)
    except (OSError, http.client.HTTPException) as e:
        raise Trouble("tlonix.com did not answer. Is this computer online?") from e
    finally:
        c.close()
    try:
        out = json.loads(text) if len(text) <= MOST else None
    except ValueError:
        out = None
    if key and r.status == 401 and isinstance(out, dict) and out.get("error") == "not_linked":
        raise Unlinked("tlonix.com does not know this computer any more: it was unlinked there, or the account is gone.")
    if r.status == 404 and not key:
        raise Trouble("Accounts are not open on tlonix.com at the moment.")
    if r.status == 429:
        raise Trouble("That was too often. Wait a while and try again.")
    return r.status, out if isinstance(out, dict) else {}


# ── what is kept here ────────────────────────────────────────────────────────


def _file():
    return os.path.join(os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state"), "tlonix", "account.json")


def kept():
    """What this computer knows of its link, or None."""
    try:
        with open(_file(), encoding="utf-8") as f:
            if os.fstat(f.fileno()).st_mode & 0o077:  # (copied back from somewhere, perhaps)
                os.fchmod(f.fileno(), 0o600)
            k = json.load(f)
    except (OSError, ValueError):
        return None
    return k if isinstance(k, dict) and re.fullmatch(r"tlx_[\w-]{43}", str(k.get("key"))) else None


def put(path, text, mode):
    """A file whole or not at all: on a full disk the one that was there stays, and no half of the new one."""
    path = os.path.realpath(path)
    new = f"{path}.{os.getpid()}"
    with open(os.open(new, os.O_WRONLY | os.O_CREAT | os.O_EXCL, mode), "w", encoding="utf-8") as f:
        try:
            f.write(text)
            f.flush()
            os.replace(new, path)
        except OSError:
            os.unlink(new)
            raise


def _keep(k):
    os.makedirs(os.path.dirname(_file()), exist_ok=True)
    put(_file(), json.dumps(k, indent=2), 0o600)


def _steer_file():
    """There while the page may ask something: the service starts only then."""
    return os.path.join(os.path.dirname(_file()), "steer")


def steering(k, allowed):
    """Writes down what the page may ask of this computer."""
    try:
        _keep({**k, "steer": allowed})
        if allowed:
            put(_steer_file(), "", 0o600)
        elif os.path.exists(_steer_file()):
            os.unlink(_steer_file())
    except OSError as e:
        raise Trouble(f"That could not be written down ({e.strerror}), so it is as it was.") from None


def cli():
    return os.environ.get("TLONIX_CLI") or "tlonix"


def _forget():
    try:
        os.unlink(_steer_file())
    except OSError:
        pass
    try:
        os.unlink(_file())
    except FileNotFoundError:
        pass
    except OSError as e:
        raise Trouble(f"The key could not be deleted here ({e.strerror}). Delete the file yourself: {_file()}") from None


def linked():
    k = kept()
    if not k:
        raise Trouble("This computer is not linked to an account. (tlonix account link; nothing needs one)")
    return k


def with_key(method, path, body=None, timeout=20):
    """A question with this computer's key. One the website took back is thrown away here too."""
    try:
        return ask(method, path, body, linked()["key"], timeout)
    except Unlinked:
        _forget()
        raise


# ── what it says ─────────────────────────────────────────────────────────────


def report():
    """What this computer would say now. `tlonix` itself knows (tlonix.sh, report_json)."""
    r = subprocess.run([cli(), "__report"], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    try:
        said = json.loads(r.stdout)
        return {k: said[k] for k in WORDS}
    except (ValueError, KeyError, TypeError):
        raise Trouble("This computer could not say how it is (tlonix status)") from None


def _show(said):
    for k, about in WORDS.items():
        print(f"  {k + ':':<11} {json.dumps(said[k]):<24} {about}")


def _send(k, said):
    status, out = with_key("POST", "/api/computers/report", said)
    if status != 200:
        raise Trouble(f"tlonix.com did not take it ({out.get('error') or status}).")
    try:
        _keep({**k, "said": said, "saidAt": int(time.time())})
    except OSError as e:
        raise Trouble(f"It was sent, but could not be noted here ({e.strerror}: {_file()}).") from None


def confirm(question, no="Nothing was changed."):
    """Only a person at a terminal can say yes to these; there is no --yes."""
    if not sys.stdin.isatty():
        raise Trouble("This asks a question first, so it needs a terminal. " + no)
    try:
        ok = input(f"{question} [y/N] ").strip().lower() in ("y", "yes")
    except (EOFError, KeyboardInterrupt):
        print()
        ok = False
    if not ok:
        print(no)
    return ok


def _day(seconds):
    return datetime.datetime.fromtimestamp(seconds).strftime("%Y-%m-%d %H:%M")


# ── the commands ─────────────────────────────────────────────────────────────


def address(code):
    """The page with the code and a name to start from. Behind the "#" both stay in the browser and
    are in no request. (It offers Loki's switch only where Loki's part is on the computer.)"""
    has = "?loki=1" if shutil.which("tlonix-loki") else ""
    return f"{AT}/link{has}#{code}:{urllib.parse.quote(os.uname().nodename[:40], safe='')}"


def picture(to, kind):
    """The address as a picture a phone can scan, drawn here; "" without the program for it."""
    try:
        r = subprocess.run(["qrencode", "-t", kind, "-m", "2", "-o", "-"], input=to, capture_output=True, text=True, timeout=10, check=False)
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return r.stdout if r.returncode == 0 else ""


def show_page(code):
    """That page in the person's browser: whether one was opened. They say yes there, signed in."""
    to = shutil.which("xdg-open")
    if not to or not (os.environ.get("WAYLAND_DISPLAY") or os.environ.get("DISPLAY")):
        return False
    try:
        subprocess.Popen([to, address(code)], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    except OSError:
        return False
    return True


def _loki():
    """They switched Loki on as they said yes. tlonix.com cannot say yes to Loki for them: Loki opens
    and asks by itself, and keeps a key of its own."""
    cli = shutil.which("tlonix-loki")
    if not cli:
        print("Loki's part is not on this computer yet. Ask Virgil: connect this computer to my Loki.")
        return
    print("\nNow Loki asks the same in your browser, for its agents to work here.", flush=True)
    try:
        subprocess.run([cli, "sign-in", "--window"], stdin=subprocess.DEVNULL, check=False)
    except OSError as e:
        print(f"Loki was not reached ({e.strerror}). Ask Virgil: connect this computer to my Loki.")


def link(window=False):
    """window: started by Virgil. The question is then the one on the page, which says the same."""
    k = kept()
    if k:
        print(virgil.plain(f"This computer is linked already, as \"{k.get('name')}\". (tlonix account unlink)"))
        return 0
    said = report()
    print("Linking shows this computer on your page at tlonix.com, and lets you keep your")
    print("setup there (tlonix setup save). Tlonix works the same without it.\n")
    print("Once an hour while you are logged in, it would tell your account exactly this:\n")
    _show(said)
    print("\nand nothing else. Its name there is the one you give it on the website.\n")
    if not window and not confirm("Link it?", "Nothing was linked, and nothing was sent."):
        return 1
    status, out = ask("POST", "/api/computers/link", {})
    code, secret, minutes = out.get("code"), out.get("secret"), out.get("minutes")
    if status != 200 or not re.fullmatch(r"[0-9A-Z]{4}-[0-9A-Z]{4}", str(code)) or not isinstance(secret, str) or not isinstance(minutes, int):
        raise Trouble("tlonix.com gave no code. Try again later.")
    if show_page(code):
        print(f"\nYour browser opens with this code filled in:\n\n    {code}\n\nSay yes there. On another device: sign in, open {AT}/link and type it.")
    elif window:
        raise Trouble("There is no browser to open here.")
    else:
        print("\nOn any device, sign in and open")
        print(f"\n    {AT}/link\n\nand type this code there:\n\n    {code}\n")
    if window:
        svg = picture(address(code), "SVG")
        if svg:
            print("Picture: data:image/svg+xml;base64," + base64.b64encode(svg.encode()).decode())
    elif drawn := picture(address(code), "UTF8"):
        print(f"Or scan this with your phone and say yes there:\n\n{drawn}")
    print(f"It is good for {minutes} minutes. Do not give it to anybody. Waiting ... (Ctrl+C stops)", flush=True)
    end = time.monotonic() + minutes * 60
    while time.monotonic() < end:
        time.sleep(PAUSE)
        try:
            status, out = ask("POST", "/api/computers/link/claim", {"secret": secret})
        except Trouble:  # (the connection may come back while the code is good)
            continue
        if status == 410:
            break
        if out.get("state") != "linked":
            continue
        k = {"name": virgil.plain(out.get("name", "")), "key": out.get("key"), "linkedAt": int(time.time()), "agreed": list(WORDS)}
        if not re.fullmatch(r"tlx_[\w-]{43}", str(k["key"])):
            raise Trouble("tlonix.com gave no key. Nothing was linked here; unlink it on your page.")
        try:
            _keep(k)
        except OSError as e:
            try:
                ask("DELETE", "/api/computers/self", key=k["key"])
                then = "so the computer was unlinked again."
            except Trouble:
                then = "so press Unlink beside it on your page (tlonix.com/me)."
            raise Trouble(f"The key could not be kept ({e.strerror}: {_file()}), {then}") from None
        print(f"\nLinked, as \"{k['name']}\". If that is not the name you gave it: tlonix account unlink")
        try:
            _send(k, said)
        except Unlinked:
            raise
        except Trouble as e:
            print(f"{e} It tries again within the hour.")
        if out.get("loki") is True:
            _loki()
        return 0
    raise Trouble("Nobody typed the code in time, so nothing was linked. (tlonix account link gives a new one)")


def status(as_json=False):
    k = kept()
    if as_json:
        print(json.dumps({"linked": bool(k), **({n: k.get(n) for n in ("name", "linkedAt", "said", "saidAt")} if k else {})}, ensure_ascii=False))
        return 0
    if not k:
        print("Not linked to an account. Nothing is sent, and nothing needs one. (tlonix account link)")
        return 0
    print(virgil.plain(f"Linked to tlonix.com as \"{k.get('name')}\", since {_day(k.get('linkedAt', 0))}"))
    if k.get("said"):
        print(f"It said this last, {_day(k.get('saidAt', 0))}:")
        _show({n: k["said"].get(n) for n in WORDS})
    else:
        print("It has not said anything yet.")
    print("Its key is in a file only you can read. Take it back: tlonix account unlink")
    return 0


def say(hourly=False):
    """By hand: shown, then sent. By the timer: sent, if it is what the person said yes to."""
    k = kept()
    if hourly:
        if not k or not set(WORDS) <= set(k.get("agreed") or []):
            return 0
        try:
            _send(k, report())
        except Trouble as e:  # (no network is not a fault; the next hour tries again)
            print(e)
        return 0
    said = report()
    if not k:
        print("This computer is not linked, so nothing is sent. Linked, it would say:")
        _show(said)
        return 0
    print(virgil.plain(f"To your account at tlonix.com, for \"{k.get('name')}\":"))
    _show(said)
    if not set(WORDS) <= set(k.get("agreed") or []):
        if not confirm("This is more than you said yes to when you linked it. Send it, now and every hour?", "Nothing was sent."):
            return 1
        k["agreed"] = list(WORDS)
    _send(k, said)
    print("Sent.")
    return 0


def unlink():
    k = kept()
    if not k:
        print("This computer is not linked to an account.")
        return 0
    try:
        status_, _ = with_key("DELETE", "/api/computers/self")
        done = status_ == 200
    except Unlinked:
        done = True
    except Trouble:
        done = False
    _forget()
    if done:
        print("Unlinked. The key is gone, here and there; nothing is sent any more.")
        return 0
    print("The key is deleted here, so nothing is sent any more. tlonix.com did not answer:")
    print("press Unlink beside this computer on your page there too (tlonix.com/me).")
    return 1


def main(own, words):
    what = words[0] if words else "status"
    if what in ("steer", "listen") and not own:
        from . import remote  # (it needs this file)

        return remote.steer(words[1:]) if what == "steer" else remote.listen()
    flags = set(own)
    if len(words) > 1 or flags - {"--json", "--hourly", "--window"} or what not in ("link", "status", "report", "unlink"):
        print("tlonix account [link | status | report | steer | unlink]", file=sys.stderr)
        return 2
    if what == "status":
        return status("--json" in flags)
    if what == "report":
        return say("--hourly" in flags)
    return link("--window" in flags) if what == "link" else unlink()
