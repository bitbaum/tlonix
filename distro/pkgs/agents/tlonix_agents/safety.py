"""How much of this computer coding helpers may reach: `tlonix safety`.

    open       everything the person can
    protected  their files and sign-ins, not where passwords and keys are kept
    locked     only the folders they name

For the helpers `tlonix code` starts and for work sent from Loki. It
does not change what Virgil may do. The choice is the person's own, kept in one
file, and counts for what starts next: no rebuild.

What a level says of itself (LEVELS) is shown wherever it can be chosen. Each
sentence under "means" has a test (distro/tests/agents.py, class Safety, and login.nix, which runs it in a whole computer); a
sentence without one does not belong there.
"""

import grp
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

from . import box, doors, helpers, loki, virgil

FIRST = "open"
LEVELS = [
    {
        "id": "open",
        "name": "Open",
        "means": ["They reach everything you do."],
        "stillPossible": ["A mistake, or a text that tricks them, can touch anything of yours: files, passwords, accounts."],
    },
    {
        "id": "protected",
        "name": "Protected",
        "means": [
            "They see your files and work as before, signed in as before.",
            "They do not see where browsers, KDE's wallet, SSH and other known programs keep passwords and keys.",
            "They use your GitHub sign-in without seeing its key.",
            "They cannot use Docker, your desktop or administrator rights.",
        ],
        "stillPossible": [
            "They can read, change and delete your other files, and see passwords you wrote into them.",
            "They can use, and copy, their own AI sign-ins, and do on GitHub what your sign-in allows.",
            "They can leave something in a file that runs when you use it later.",
            "They can send out what they see: the network stays open.",
        ],
    },
    {
        "id": "locked",
        "name": "Locked",
        "means": [
            "They see only the folder they work in; work from Loki, only the folders you name.",
            "They cannot use Docker, your desktop or administrator rights.",
            "They sign in once more, in a space of their own.",
        ],
        "stillPossible": [
            "They can change and delete what is in those folders, and leave something there that runs when you use it later.",
            "They can send it out: the network stays open.",
        ],
    },
]
FOLLOWS = "Work from Loki follows at once, or as soon as what is at work there pauses."
APPLIES = ["Helpers started with tlonix code", "Work sent from Loki"]
IDS = [v["id"] for v in LEVELS]

# Where known programs keep what opens other doors. Folders, then files.
SECRET = """
.ssh .gnupg .password-store .pki .cert .aws .azure .kube .docker .oci .mozilla .librewolf .zen .thunderbird .var/app
.config/gh .config/gcloud .config/rclone .config/sops .config/op .config/1Password .config/Bitwarden .config/keepassxc
.config/BraveSoftware .config/google-chrome .config/chromium .config/microsoft-edge .config/vivaldi .config/opera .config/Signal
.local/share/keyrings .local/share/kwalletd .local/share/gnupg .local/share/tlonix-guide .local/state/tlonix .local/state/tlonix-guide
""".split()  # fmt: skip
SECRET_FILES = ".netrc .git-credentials .config/git/credentials .npmrc .pypirc .pgpass .bash_history .zsh_history .local/share/fish/fish_history".split()
# What the person's own programs run or obey by themselves: to read, not to change.
RUNS = """
.bashrc .bash_profile .bash_login .bash_logout .profile .zshrc .zshenv .zprofile .zlogin .xprofile .config/fish .config/nushell .gitconfig .config/git
.config/autostart .config/systemd .config/environment.d .config/plasma-workspace .config/tlonix .config/tlonixrc .local/bin .local/share/applications .local/share/systemd
""".split()  # fmt: skip
FOR_LOKI = [".config/loki", ".loki"]
SESSION = ("DBUS_SESSION_BUS_ADDRESS", "DISPLAY", "WAYLAND_DISPLAY", "XAUTHORITY", "SSH_AUTH_SOCK", "SSH_AGENT_PID", "GPG_AGENT_INFO", "ZELLIJ", "ZELLIJ_SESSION_NAME", "TMUX")


class No(virgil.Refused):
    pass


def _file():
    return os.path.join(os.environ.get("XDG_CONFIG_HOME") or os.path.expanduser("~/.config"), "tlonix", "coding-safety.json")


def _kept():
    try:
        with open(_file(), encoding="utf-8") as f:
            d = json.load(f)
    except FileNotFoundError:
        return {"level": FIRST}
    except (OSError, ValueError):
        d = None
    if not isinstance(d, dict) or d.get("level") not in IDS or not isinstance(d.get("folders", []), list):
        # Never quietly less than was asked for.
        raise No(f"{helpers._short(_file())} cannot be understood, so no helper is started. Choose again: tlonix safety set protected")
    return d


def weak():
    """What on this very computer goes round a level, or keeps it from starting; in words."""
    said = []
    if not shutil.which("bwrap"):
        said.append("The program that makes the box (bwrap) is missing: Protected and Locked do not start here.")
    else:
        r = subprocess.run(["bwrap", "--unshare-user", "--ro-bind", "/", "/", "true"], capture_output=True, check=False)
        if r.returncode:
            said.append("This system does not allow the box: Protected and Locked do not start here.")
    return said


def notes():
    """Rights that Open leaves in a helper's hands, on this computer."""
    said = []
    if any(g.gr_name == "docker" for g in map(_group, os.getgroups()) if g):
        said.append("You may use Docker, and through Docker any program of yours can take over the computer. Protected and Locked close that way.")
    if shutil.which("nix"):
        try:
            r = subprocess.run(["nix", "--extra-experimental-features", "nix-command", "store", "info", "--json"], capture_output=True, text=True, timeout=10, check=False)
            if json.loads(r.stdout or "{}").get("trusted"):
                said.append("Nix trusts your account fully, and through that any program of yours can take over the computer. Protected and Locked close that way.")
        except (OSError, ValueError, subprocess.TimeoutExpired):
            pass
    return said


def _group(gid):
    try:
        return grp.getgrgid(gid)
    except KeyError:
        return None


def state():
    d = _kept()
    late = loki.behind(d)
    told = [f"Loki's agent still works at {_named(late['level'])}. It follows as soon as the work in it pauses."] if late else []
    return {"level": d["level"], "folders": d.get("folders", []), "since": d.get("since"), "levels": LEVELS, "applies_to": APPLIES, "not": "It does not change what Virgil may do.", "loki": late, "weak": weak(), "notes": told + notes()}


def _named(level):
    return next((v["name"] for v in LEVELS if v["id"] == level), level)


def level():
    return _kept()["level"]


def folder(given):
    """A folder of the person's home, as it is kept: from the home folder on."""
    home = os.path.realpath(os.path.expanduser("~"))
    path = os.path.realpath(os.path.join(home, os.path.expanduser(given)))
    inside = os.path.relpath(path, home)
    if inside == "." or inside.startswith(".."):
        raise No(f"{given}: name a folder inside your home folder.")
    if inside.split(os.sep)[0].startswith("."):
        raise No(f"{given} holds settings or keys, not projects.")
    if not os.path.isdir(path):
        raise No(f"There is no folder {given}.")
    return inside


def choose(level, folders=()):
    if os.environ.get("TLONIX_BOX"):
        raise No("Not from inside the box: the person chooses this, outside.")
    if level not in IDS:
        raise No(f"The levels are: {', '.join(IDS)}")
    try:
        before = _kept()
    except No:
        before = {}
    kept = [folder(f) for f in folders] or before.get("folders", [])
    if level != "open" and (cannot := weak()):
        raise No(f"{cannot[0]} Nothing was changed.")
    os.makedirs(os.path.dirname(_file()), exist_ok=True)
    fd, new = tempfile.mkstemp(dir=os.path.dirname(_file()))
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump({"level": level, "folders": kept, "since": int(time.time())}, f)
    os.replace(new, _file())
    return state() | {"running": sum(not loki.ours(r["pid"]) for r in helpers.running())}


def _common():
    """The system's programs, and none of what else is outside: no Docker, no desktop, no way back in through Nix."""
    b = [
        "bwrap", "--die-with-parent", "--unshare-user", "--unshare-ipc", "--unshare-uts", "--unshare-cgroup-try",
        "--dev", "/dev", "--tmpfs", "/tmp", "--tmpfs", "/run", "--tmpfs", "/var",
        "--ro-bind", "/nix", "/nix", "--ro-bind", "/etc", "/etc",
    ]  # fmt: skip
    if os.path.isdir("/nix/var/nix/daemon-socket"):
        b += ["--tmpfs", "/nix/var/nix/daemon-socket"]
    for path in ("/bin", "/usr", "/lib", "/lib64", "/sys", "/run/current-system", "/run/nscd", "/run/systemd/resolve"):
        b += ["--ro-bind-try", path, path]
    return b


def protected(argv, where, opened, pids=True):
    home = os.path.realpath(os.path.expanduser("~"))
    # Its own view of what runs; Loki's agent sees the names of the others, to say which sessions still live, and no more.
    b = [*_common(), *(["--unshare-pid", "--proc", "/proc"] if pids else ["--dev-bind", "/proc", "/proc"]), "--bind", home, home]
    at = lambda p: os.path.realpath(os.path.join(home, p))  # noqa: E731
    # (A folder it must not change has to be there to be held.)
    os.makedirs(os.path.dirname(_file()), exist_ok=True)
    for p in RUNS:
        if os.path.exists(at(p)) and at(p).startswith(home + "/"):
            b += ["--ro-bind", at(p), at(p)]
    for p in SECRET:
        if os.path.isdir(at(p)):
            b += ["--tmpfs", at(p)]
    for p in SECRET_FILES:
        if os.path.isfile(at(p)):
            b += ["--ro-bind", "/dev/null", at(p)]
    return [*b, *_told(opened, "protected"), "--chdir", where if where == home or where.startswith(home + "/") else home, "--", *argv]


def _told(opened, level):
    b = ["--ro-bind", opened.at, opened.INSIDE]
    for name in SESSION:
        b += ["--unsetenv", name]
    for k, v in (opened.env | {"TLONIX_BOX": level, "XDG_RUNTIME_DIR": "/tmp"}).items():
        b += ["--setenv", k, v]
    return b


def locked_loki(argv, folders, opened):
    if not folders:
        raise No("Locked needs to know which folders work from Loki may use: tlonix safety set locked Projects")
    home, own = os.path.realpath(os.path.expanduser("~")), box.home_of_the_box()
    os.makedirs(own, mode=0o700, exist_ok=True)
    b = [*_common(), "--unshare-pid", "--proc", "/proc", "--bind", own, home]
    for p in (*FOR_LOKI, *folders):
        b += ["--bind-try", f"{home}/{p}", f"{home}/{p}"]
    for p in (".config/git", ".gitconfig", ".config/agent-projects.conf", ".local/bin", ".local/share/claude/versions", ".nix-profile", ".local/state/nix"):
        b += ["--ro-bind-try", f"{home}/{p}", f"{home}/{p}"]
    return [*b, *_told(opened, "locked"), "--chdir", home, "--", *argv]


def start(what, *argv):
    """`tlonix code` and Loki's agent start through here."""
    d = _kept()
    level = d["level"]
    if what == "loki":
        loki.started(level, d.get("folders", []))
    if level == "open":
        os.execvp(argv[0], argv)
    if cannot := weak():
        raise No(cannot[0])
    where = os.path.realpath(os.getcwd())
    # The very program that was asked for: in the box the same name could find another one.
    program = shutil.which(argv[0])
    if not program:
        raise No(f"{argv[0]} is not installed.")
    real = os.path.realpath(program)
    argv = [real if real.startswith("/nix/store/") else program, *argv[1:]]
    # In Locked a helper signs in by itself, to GitHub as well.
    opened = doors.Doors(key="" if level == "locked" else None)
    try:
        line = protected(argv, where, opened, pids=what != "loki") if level == "protected" else locked_loki(argv, d.get("folders", []), opened)
    except BaseException:
        opened.close()
        raise
    return opened.around(line)


def show(s):
    for v in s["levels"]:
        yield f"{'●' if v['id'] == s['level'] else '○'} {v['name']}"
        for line in v["means"]:
            yield f"    {line}"
        yield "    Still possible:"
        for line in v["stillPossible"]:
            yield f"    - {line}"
        yield ""
    if s["folders"]:
        yield f"Folders for work from Loki when Locked: {', '.join('~/' + f for f in s['folders'])}"
    for line in s["weak"] + s["notes"]:
        yield f"On this computer: {line}"
    yield f"This is for: {'; '.join(s['applies_to'])}. {s['not']}"
    yield "Change it: tlonix safety set open | protected | locked"


def main(as_json, words):
    try:
        if words[:1] == ["set"] and len(words) >= 2:
            s = choose(words[1], words[2:])
            said = [f"Coding helpers: {_named(s['level'])}, for those that start from now on."]
            if s["level"] == "locked" and not s["folders"]:
                said.append("Work from Loki does not start until you name the folders it may use: tlonix safety set locked Projects")
            if s["running"]:
                said.append(f"{s['running']} at work already: as before, until {'it ends' if s['running'] == 1 else 'they end'}.")
            if s["loki"]:
                said.append(FOLLOWS)
            s["words"] = said
        elif not words:
            s = state()
            said = show(s)
        else:
            print("tlonix safety [set open | protected | locked [FOLDER…]] [--json]", file=sys.stderr)
            return 1
    except No as e:
        if as_json:
            print(json.dumps({"error": str(e)}, ensure_ascii=False))
            return 1
        raise
    print(json.dumps(s, ensure_ascii=False) if as_json else "\n".join(virgil.plain(line) for line in said))
    return 0
