"""Beside Loki's agent, outside its box: what the agent cannot do for itself.

    a new level     The agent runs from login to logout, so a level the person
                    chose would wait as long. It is restarted: at once when
                    nothing works in it, else as soon as that pauses. (It
                    brings its sessions back with their conversations.)
    the way back    A project is kept as it is before a session starts in it
                    and whenever that pauses,
                    where no helper in a box can reach (kept.py). The agent
                    stands still for that moment, so the copy comes first.

Runs as the service tlonix-loki-beside, for as long as the agent does.
"""

import contextlib
import itertools
import json
import os
import subprocess
import sys
import threading
import time

from . import helpers, kept, virgil

UNIT = "loki-agent.service"
QUIET = 30  # seconds without work: the agent itself looks every ten, and wants two looks of three
STILL = 20  # the longest the agent may stand still


def _ctl(*args):
    try:
        return subprocess.run(["systemctl", "--user", *args], capture_output=True, text=True, timeout=30, check=False).stdout
    except (OSError, subprocess.TimeoutExpired):
        return ""


def _file():
    return os.path.join(os.environ.get("XDG_RUNTIME_DIR") or "/nonexistent", "tlonix-loki-level.json")


def started(level, folders):
    """The agent starts now, at this level (safety.start). No box shows this file."""
    with contextlib.suppress(OSError), open(_file(), "w", encoding="utf-8") as f:
        json.dump({"level": level, "folders": folders if level == "locked" else []}, f)


def agent():
    """The level the agent works at, {level, folders}; None when it does not run."""
    if "ActiveState=active" not in _ctl("show", UNIT, "-p", "ActiveState"):
        return None
    try:
        with open(_file(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"level": "open", "folders": []}  # (started before there were levels)


def behind(chosen):
    """What the agent still works at when that is not what the person chose, else None."""
    now = agent()
    want = {"level": chosen["level"], "folders": chosen.get("folders", []) if chosen["level"] == "locked" else []}
    return now if now and now != want else None


def tabs():
    """The sessions open in the agent, as it writes them down."""
    try:
        with open(os.path.expanduser("~/.loki/open-tabs.json"), encoding="utf-8") as f:
            rows = json.load(f)
        return [t for t in rows if isinstance(t, dict) and isinstance(t.get("dir"), str) and isinstance(t.get("tab"), str)]
    except (OSError, ValueError, TypeError):
        return []


def ours(pid):
    """Does this program belong to the agent?"""
    try:
        with open(f"/proc/{pid}/cgroup", encoding="utf-8") as f:
            return f"/{UNIT}" in f.read()
    except OSError:
        return False


def at_work():
    """Sessions in the middle of something; one that has just started counts."""
    fresh = [r for r in helpers.running() if ours(r["pid"]) and time.time() - r["since"] < QUIET]
    return bool(fresh) or any(t.get("working") is True for t in tabs())


@contextlib.contextmanager
def standing_still():
    """The agent and its sessions wait, for a moment and never for good."""
    thaw = threading.Timer(STILL, _ctl, ("thaw", UNIT))
    try:
        _ctl("freeze", UNIT)
        thaw.start()
        yield
    finally:
        thaw.cancel()
        _ctl("thaw", UNIT)


def keep(folder, when="before"):
    """The project as it is now; the log says so, or why not."""
    try:
        with standing_still() if when == "before" else contextlib.nullcontext():
            kept.Folder(folder).keep(f"{when} work from Loki")
        _say(f"kept a project {when} the work")
    except (kept.No, OSError, ValueError) as e:
        _say(f"not kept: {e}")


def _say(line):
    print(line, file=sys.stderr, flush=True)


def sessions():
    """Each session of a helper, and whether it works."""
    return {(t["tab"], t["dir"]): t.get("working") is True for t in tabs() if t.get("agent") not in ("shell", "home")}


def keep_new(known):
    """Keeps a project when a session is new in it, and when one pauses: so the way back is the last task, not the whole day."""
    now = sessions()
    for at, working in now.items():
        if os.path.isdir(at[1]):
            if at not in known:
                keep(at[1])
            elif known[at] and not working:
                keep(at[1], "after")
    return now


def beside(chosen):
    """`chosen` reads what the person chose. Ends with the service."""
    known = keep_new({})  # (sessions the agent has brought back count as new)
    busy = time.monotonic() if at_work() else 0
    for turn in itertools.count():
        time.sleep(0.5)
        known = keep_new(known)
        if turn % 4:
            continue
        try:
            late = behind(chosen())
        except virgil.Refused:  # (nobody can read the choice: nothing new is started, and nothing ended)
            continue
        if not late:
            continue
        if at_work():
            busy = time.monotonic()
        elif time.monotonic() - busy > QUIET or not any(ours(r["pid"]) for r in helpers.running()):
            _say("the agent starts again, at the level that was chosen")
            _ctl("--no-block", "restart", UNIT)  # (and this with it)
            time.sleep(60)
