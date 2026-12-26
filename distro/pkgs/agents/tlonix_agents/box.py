"""A coding helper in a box: `tlonix code --box`.

It sees the project it works in, the programs of the system, and nothing else of
the person's: not the other folders, the keys, the browser, the keyring or the
desktop. What it asks a program to do happens in the box as well.

Its home folder is one of the box's own, kept from one time to the next, so it
signs in there once. The person's own settings of the helper are not lent to
it: a line written there would be run outside the box the next time.

Not closed: the network. It needs it to think, so it can send what is in the
project. And what it writes in the project is run by whoever runs the project.
"""

import os
import shutil
import subprocess
import sys

from . import doors, helpers, virgil

# Of the surroundings, what goes along: how the terminal is, and what the helper itself is told with.
ALONG = {"TERM", "COLORTERM", "TERM_PROGRAM", "TERM_PROGRAM_VERSION", "LANG", "LANGUAGE", "TZ", "TZDIR", "LOCALE_ARCHIVE", "USER", "LOGNAME", "EDITOR", "PAGER", "NIX_PATH", "NO_COLOR", "PATH"}
STARTS = {"claude": ("ANTHROPIC_", "CLAUDE_CODE_"), "codex": ("OPENAI_", "CODEX_"), "opencode": ("OPENCODE_",), "gemini": ("GEMINI_",), "aider": ("AIDER_",)}


class No(virgil.Refused):
    pass


def home_of_the_box():
    state = os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state")
    return os.path.join(state, "tlonix", "box")


def _git(folder, *args):
    r = subprocess.run(["git", "-C", folder, *args], capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def names():
    """The surroundings that stay outside, by name. Asked before a project's own tools add theirs, which go along."""
    return sorted(k for k in os.environ if k not in ALONG and not k.startswith("LC_"))


def command(folder, helper, args, outside=(), opened=None):
    """What starts it: bwrap and everything it is told."""
    home, folder = os.path.realpath(os.path.expanduser("~")), os.path.realpath(folder)
    if folder == "/" or home == folder or home.startswith(folder + "/"):
        raise No("This folder holds everything of yours, so a box around it would keep nothing out. Go into a project first.")
    inside = os.path.relpath(folder, home).split(os.sep)
    if inside[0] in (".ssh", ".gnupg", ".config", ".local", ".mozilla"):
        raise No(f"{helpers._short(folder)} holds settings or keys, not a project.")
    program = shutil.which(helper)
    if not program:
        raise No(f"{helper} is not installed.")
    program = os.path.realpath(program)
    if not program.startswith("/nix/store/"):
        raise No(f"{helper} is in {helpers._short(os.path.dirname(program))}, which the box does not see. Get it as a program of the system: tlonix virgil install {helper}")
    own = home_of_the_box()
    os.makedirs(own, mode=0o700, exist_ok=True)
    os.chmod(own, 0o700)

    box = [
        "bwrap", "--die-with-parent", "--unshare-user", "--unshare-pid", "--unshare-ipc", "--unshare-uts", "--unshare-cgroup-try", "--hostname", "box",
        "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--tmpfs", "/run", "--tmpfs", "/var",
        "--ro-bind", "/nix", "/nix", "--ro-bind", "/etc", "/etc",
    ]  # fmt: skip
    for path in ("/bin", "/usr", "/lib", "/lib64", "/sys/devices/system/cpu", "/run/current-system", "/run/nscd", "/run/systemd/resolve"):
        box += ["--ro-bind-try", path, path]
    # Not by the usual entrance to Nix: for a person Nix trusts it leads out of the box (doors.py).
    if os.path.isdir("/nix/var/nix/daemon-socket"):
        box += ["--tmpfs", "/nix/var/nix/daemon-socket"]
    box += ["--bind", own, home, "--bind", folder, folder]
    # A worktree's git is somewhere else.
    git = _git(folder, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if git and not (git + "/").startswith(folder + "/"):
        box += ["--bind", git, git]
    # What git runs by itself, outside, the next time the person comes by. (direnv asks again when .envrc has changed.)
    if git:
        os.makedirs(f"{git}/hooks", exist_ok=True)
        for path in (f"{git}/hooks", f"{git}/config"):
            box += ["--ro-bind", os.path.realpath(path), path]
    mine = STARTS.get(helper, ())
    for name in outside:
        if name in os.environ and not name.startswith(mine or ("\0",)):
            box += ["--unsetenv", name]
    box += ["--setenv", "HOME", home, "--setenv", "SHELL", "/bin/sh", "--setenv", "TLONIX_BOX", "locked", "--setenv", "XDG_RUNTIME_DIR", "/tmp"]
    if opened:
        box += ["--ro-bind", opened.at, opened.INSIDE]
        for name, value in opened.env.items():
            box += ["--setenv", name, value]
    # So that what it commits is still the person's.
    for key, name in (("user.name", "NAME"), ("user.email", "EMAIL")):
        if value := _git(folder, "config", key):
            box += ["--setenv", f"GIT_AUTHOR_{name}", value, "--setenv", f"GIT_COMMITTER_{name}", value]
    try:
        with open("/proc/sys/dev/tty/legacy_tiocsti") as f:
            typed = f.read().strip() != "0"
    except OSError:
        typed = True
    if typed:  # (an older kernel lets a program type into the terminal it was started from)
        box += ["--new-session"]
    return [*box, "--chdir", folder, "--", program, *args]


def main(folder, helper, *args):
    outside = os.environ.pop("TLONIX_BOX_OUTSIDE", "").split()
    first = not os.path.isdir(home_of_the_box())
    opened = doors.Doors(key="")  # (it signs in to GitHub by itself, if at all)
    try:
        line = command(folder, helper, args, outside, opened)
    except BaseException:
        opened.close()
        raise
    print(f"{helper} is in a box: it sees {helpers._short(os.path.realpath(folder))} and no other folder of yours. The network stays open.", file=sys.stderr)
    if first:
        print("The box has a home of its own, so it asks you to sign in there once.", file=sys.stderr)
    try:
        return opened.around(line)
    except FileNotFoundError:
        raise No("The box cannot be made here: bwrap is missing.") from None
