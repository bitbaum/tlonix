"""The coding helpers on this computer: what each is told, and what runs.

    tlonix agents               which are here, and what each knows of this computer
    tlonix agents add HELPER    shows what it would write in your own files, asks, writes it
    tlonix agents remove HELPER takes the same out again
    tlonix agents running       which are at work, where, since when
"""

import json
import os
import re
import shutil
import subprocess
import sys
import time

TEXT = os.environ.get("TLONIX_AGENTS_TEXT", "/etc/tlonix/AGENTS.md")
SKILL = os.environ.get("TLONIX_AGENTS_SKILL", "/etc/tlonix/skill/tlonix")
ETC = os.environ.get("TLONIX_ETC", "/etc")

# In the order `tlonix code` looks for them (distro/pkgs/cli/tlonix.sh).
# told:  the machine-wide file by which the helper reads the text by itself.
# skill: for the ones without such a file, where a link of the person's own goes.
# tools: the helper's own command that adds or removes the MCP server.
HELPERS = {
    "claude": {
        "name": "Claude Code",
        "told": "claude-code/CLAUDE.md",
        "add": ["claude", "mcp", "add", "--scope", "user", "tlonix", "--", "tlonix", "mcp"],
        "remove": ["claude", "mcp", "remove", "--scope", "user", "tlonix"],
        "config": "~/.claude.json",
    },
    "codex": {
        "name": "Codex",
        "told": "codex/skills/tlonix/SKILL.md",
        "add": ["codex", "mcp", "add", "tlonix", "--", "tlonix", "mcp"],
        "remove": ["codex", "mcp", "remove", "tlonix"],
        "config": "~/.codex/config.toml",
    },
    "agy": {
        "name": "Antigravity",
        "skill": "~/.agents/skills/tlonix",
        "config": "~/.gemini/antigravity-cli/settings.json",
        "by_hand": "Antigravity reads your shared ~/.agents/skills/tlonix skill automatically once linked.",
    },
    "opencode": {
        "name": "opencode",
        "told": "opencode/opencode.json",
        "json": ("~/.config/opencode/opencode.json", {"type": "local", "command": ["tlonix", "mcp"]}),  # under mcp.servers
        "config": "~/.config/opencode/opencode.json",
    },
    "gemini": {
        "name": "Gemini CLI",
        "skill": "~/.gemini/skills/tlonix",
        "add": ["gemini", "mcp", "add", "--scope", "user", "tlonix", "tlonix", "mcp"],
        "remove": ["gemini", "mcp", "remove", "--scope", "user", "tlonix"],
        "config": "~/.gemini/settings.json",
    },
    "goose": {"name": "goose", "skill": "~/.agents/skills/tlonix", "config": "~/.config/goose/config.yaml", "by_hand": "Its tools: goose configure, Add Extension, Command-line Extension, name tlonix, command: tlonix mcp"},
    "aider": {"name": "aider", "by_hand": f"aider has no place for this that would leave your own settings alone. For one session: tlonix code aider -- --read {TEXT}"},
}


def _home(path):
    return os.path.expanduser(path)


def _short(path):
    home = os.path.expanduser("~")
    return "~" + path[len(home) :] if path.startswith(home + "/") else path


def _says(path, what):
    try:
        with open(path, encoding="utf-8") as f:
            return what in f.read()
    except (OSError, UnicodeDecodeError):
        return False


def knows(h):
    """Is the text there for this helper, by the machine's file or the person's link?"""
    if "told" in h:
        path = os.path.join(ETC, h["told"])
        if h["told"].endswith(".json"):
            return _says(path, TEXT)
        return os.path.exists(path)
    return "skill" in h and os.path.exists(os.path.join(_home(h["skill"]), "SKILL.md"))


def has_tools(h):
    path = _home(h.get("config", "/nowhere"))
    if path.endswith(".json"):
        try:
            with open(path, encoding="utf-8") as f:
                c = json.load(f)
            return "tlonix" in (c.get("mcpServers") or {}) or "tlonix" in ((c.get("mcp") or {}).get("servers") or {})
        except (OSError, ValueError, AttributeError):
            return False
    if path.endswith(".toml"):
        return _says(path, "[mcp_servers.tlonix]")
    try:
        with open(path, encoding="utf-8") as f:
            return bool(re.search(r"^\s+cmd:\s*[\"']?tlonix\b", f.read(), re.M))
    except OSError:
        return False


def listing():
    return {"agents": [{"command": c, "name": h["name"], "here": bool(shutil.which(c)), "knowsThisComputer": knows(h), "hasItsTools": has_tools(h)} for c, h in HELPERS.items()]}


def _confirm(yes):
    if yes:
        return True
    if not sys.stdin.isatty():
        print("Nothing was changed. --yes does it without asking.", file=sys.stderr)
        return False
    try:
        ok = input("Do it? [y/N] ").strip().lower() in ("y", "yes")
    except (EOFError, KeyboardInterrupt):
        ok = False
    if not ok:
        print("Nothing was changed.", file=sys.stderr)
    return ok


def _run(command):
    try:
        return subprocess.run(command, stdin=subprocess.DEVNULL, timeout=60).returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def _json_change(spec, add):
    """(path, new text), or (path, None) when the file is one a program should not or may not rewrite."""
    path, value = spec
    path = _home(path)
    now = {}
    if os.path.exists(path.removesuffix(".json") + ".jsonc"):
        return path + "c", None
    try:
        with open(path, encoding="utf-8") as f:
            now = json.load(f)
        if not isinstance(now, dict) or not isinstance(now.get("mcp", {}), dict) or not isinstance(now.get("mcp", {}).get("servers", {}), dict):
            return path, None
        if not os.access(os.path.dirname(os.path.realpath(path)), os.W_OK):
            return path, None  # a link to a file made elsewhere, as Home Manager makes them
    except FileNotFoundError:
        pass
    except (OSError, ValueError):
        return path, None  # comments in it, or not ours to understand
    mcp = dict(now.get("mcp", {}))
    mcp["servers"] = {k: v for k, v in mcp.get("servers", {}).items() if k != "tlonix"} | ({"tlonix": value} if add else {})
    if not mcp["servers"]:
        del mcp["servers"]
    now = {**now, "mcp": mcp}
    if not mcp:
        del now["mcp"]
    return path, json.dumps(now, indent=2, ensure_ascii=False) + "\n"


def change(command, add, yes=False):
    h = HELPERS.get(command)
    if not h:
        print(f"I know these: {', '.join(HELPERS)}", file=sys.stderr)
        return 1
    if add and not shutil.which(command):
        print(f"{h['name']} is not on this computer (see: tlonix agents)", file=sys.stderr)
        return 1
    plan, todo = [], []
    if "skill" in h:
        link = _home(h["skill"])
        ours = os.path.islink(link) and os.readlink(link) == SKILL
        if add and not os.path.lexists(link):
            plan.append(f"link {_short(link)} to {SKILL}, which says how this computer works")
            todo.append(lambda: (os.makedirs(os.path.dirname(link), exist_ok=True), os.symlink(SKILL, link)))
        elif not add and ours:
            plan.append(f"remove the link {_short(link)}")
            todo.append(lambda: os.unlink(link))
    if "add" in h and has_tools(h) != add:
        run = h["add"] if add else h["remove"]
        plan.append(f"run: {' '.join(run)}\n    (it writes in {h['config']})")
        todo.append(lambda: _run(run) or sys.exit(f"{h['name']} did not do it. Try it yourself: {' '.join(run)}"))
    if "json" in h and has_tools(h) != add:
        path, text = _json_change(h["json"], add)
        lines = json.dumps({"mcp": {"servers": {"tlonix": h["json"][1]}}})
        if text is None:
            print(f"{_short(path)} is not a file I can change safely (it has comments, or is made by another program), so it is yours to change. {'Put in' if add else 'Take out'}:\n    {lines}")
        else:
            plan.append(f"{'put into' if add else 'take out of'} {_short(path)}:\n    {lines}")

            def write():
                os.makedirs(os.path.dirname(path), exist_ok=True)
                real = os.path.realpath(path)
                with open(real + ".tlonix-new", "w", encoding="utf-8") as f:
                    f.write(text)
                if os.path.exists(real):
                    shutil.copymode(real, real + ".tlonix-new")
                os.replace(real + ".tlonix-new", real)

            todo.append(write)
    if add and "by_hand" in h:
        print(h["by_hand"])
    if not plan:
        print("There is nothing else to do." if add else "There is nothing of ours to take out.")
        return 0
    if add:
        print(f"With this {h['name']} can read how this computer is and propose changes, which wait for your yes in Virgil.")
        print("What it reads becomes part of what it sends to its own model.")
    print("It would:")
    for p in plan:
        print(f"  - {p}")
    if not _confirm(yes):
        return 1
    for do in todo:
        do()
    print(f"Done. {'Take it out: tlonix agents remove' if add else 'Put it back: tlonix agents add'} {command}")
    return 0


# ── what runs ────────────────────────────────────────────────────────────────


def _proc(pid, name, mode="rb"):
    try:
        with open(f"/proc/{pid}/{name}", mode) as f:
            return f.read()
    except OSError:
        return b""


def _program(path):
    """claude, for /nix/store/…/.claude-wrapped and …/bin/claude.js"""
    return re.sub(r"\.(js|mjs|py)$", "", re.sub(r"^\.(.*)-wrapped_*$", r"\1", os.path.basename(path)))


def _helper_of(argv):
    """Which helper a command line is: itself, or what node or a shell runs. Not `less claude`."""
    runs = _program(argv[0])
    if re.fullmatch(r"node|bun|deno|python[\d.]*|bash|sh", runs):
        runs = next((_program(a) for a in argv[1:] if not a.startswith("-")), "")
    return runs if runs in HELPERS else None


def _level(pid, env):
    """Its level (safety.py): it says so, and is in a box, where users are not counted as ours are."""
    try:
        boxed = os.readlink(f"/proc/{pid}/ns/user") != os.readlink("/proc/self/ns/user")
    except OSError:
        return "open"
    return env["TLONIX_BOX"] if boxed and env.get("TLONIX_BOX") in ("protected", "locked") else "open"


def _doing(pid, began):
    """Whether Claude Code works or waits for its person, and since when: it keeps that in a file of its own.

    ("", 0) for every other helper, for one in a box (its file is not here), and
    for a word this does not know: then nothing is said of it.
    """
    kept = os.path.join(os.environ.get("CLAUDE_CONFIG_DIR") or os.path.expanduser("~/.claude"), "sessions", f"{pid}.json")
    try:
        with open(kept, encoding="utf-8") as f:
            says = json.load(f)
        if str(says["procStart"]) != began:  # (another program had this number before)
            return "", 0
        does = {"busy": "works", "shell": "works", "idle": "waits", "waiting": "waits"}.get(says["status"], "")
        return does, int(says["statusUpdatedAt"]) // 1000 if does else 0
    except (OSError, ValueError, KeyError, TypeError):
        return "", 0


def running():
    """The helpers at a terminal of this person's: each once, whatever it started itself."""
    boot = next((int(l.split()[1]) for l in open("/proc/stat") if l.startswith("btime")), 0)
    tick = os.sysconf("SC_CLK_TCK")
    found, parents = {}, {}
    for pid in filter(str.isdigit, os.listdir("/proc")):
        try:
            if os.stat(f"/proc/{pid}").st_uid != os.getuid():
                continue
        except OSError:
            continue
        stat = _proc(pid, "stat").rpartition(b")")[2].split()
        if len(stat) < 20:
            continue
        parents[int(pid)] = int(stat[1])
        argv = _proc(pid, "cmdline").decode("utf-8", "replace").split("\0")
        helper = _helper_of(argv)
        if not helper or stat[4] == b"0":  # (no terminal: Virgil's own, an editor's)
            continue
        env = dict(e.split("=", 1) for e in _proc(pid, "environ").decode("utf-8", "replace").split("\0") if "=" in e)
        try:
            where = os.readlink(f"/proc/{pid}/cwd")
        except OSError:
            continue
        does, then = _doing(pid, stat[19].decode()) if helper == "claude" else ("", 0)
        found[int(pid)] = {"agent": helper, "does": does, "then": then, "folder": where, "since": int(boot + int(stat[19]) / tick), "session": env.get("ZELLIJ_SESSION_NAME", ""), "pid": int(pid), "level": _level(pid, env)}

    def inside(pid):
        while pid := parents.get(pid):
            if pid in found:
                return True
        return False

    return sorted((v for p, v in found.items() if not inside(p)), key=lambda r: r["since"])


def when(seconds):
    at = time.localtime(seconds)
    return time.strftime("%H:%M" if time.strftime("%F", at) == time.strftime("%F") else "%Y-%m-%d %H:%M", at)


def back(folder, helper=""):
    """For `tlonix code`: a helper already at work in this folder, in another session. True when gone there."""
    here = os.environ.get("ZELLIJ_SESSION_NAME", "")
    rows = [r for r in running() if r["folder"] == os.path.realpath(folder) and r["session"] and r["session"] != here and helper in ("", r["agent"])]
    if not rows or not sys.stdin.isatty() or not sys.stderr.isatty() or not shutil.which("zellij"):
        return False
    r = rows[-1]
    print(f"{HELPERS[r['agent']]['name']} is already at work here, since {when(r['since'])}, in the session {r['session']}.", file=sys.stderr)
    sys.stderr.write("Go to it? [Y/n] ")
    sys.stderr.flush()
    try:
        if sys.stdin.readline().strip().lower() not in ("", "y", "yes"):
            return False
    except KeyboardInterrupt:
        sys.exit(130)
    go = ["zellij", "action", "switch-session", r["session"]] if os.environ.get("ZELLIJ") else ["zellij", "attach", r["session"]]
    return subprocess.run(go).returncode == 0
