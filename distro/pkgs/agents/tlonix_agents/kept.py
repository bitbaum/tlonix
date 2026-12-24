"""A folder as it was before a coding helper worked in it, and back again.

    keep(folder)          called by `tlonix code` before the helper starts
    tlonix code --undo    shows what changed since, asks, and puts it back

It is kept in a git repository of its own under ~/.local/state/tlonix/before,
which only this person can read. The project's own git, if it has one, is not
touched: not its index, its stash or its branches. Files git ignores (.env)
are kept too; what can be made again (node_modules, build output) and very
large files are not, and that is said.
"""

import hashlib
import os
import subprocess
import sys
import time

SKIP = {".git", ".hg", ".svn", ".jj", "node_modules", ".direnv", ".venv", "__pycache__", ".next", ".nuxt", ".turbo", ".cache", ".parcel-cache", ".gradle", ".mypy_cache", ".pytest_cache", ".ruff_cache", ".tox", ".zig-cache"}
# Made by a build in most projects and written by hand in some: left out only where the project's git ignores them.
MAYBE = {"target", "dist", "build", "out", "result", "coverage", "venv", "vendor", "zig-cache", "zig-out"}
BIG = 20 << 20
MOST_FILES, MOST_BYTES = 40_000, 1 << 30
KEEP = 20


class No(Exception):
    """Why this folder is not kept, or not put back, in words for the person."""


def _store(folder):
    state = os.environ.get("XDG_STATE_HOME") or os.path.expanduser("~/.local/state")
    name = os.path.basename(folder) or "root"
    return os.path.join(state, "tlonix", "before", f"{name}-{hashlib.sha256(folder.encode()).hexdigest()[:12]}.git")


def top(folder):
    """The project a folder belongs to: where its .git is, else the folder itself."""
    at = folder = os.path.realpath(folder)
    while True:
        if os.path.exists(os.path.join(at, ".git")):
            return at
        up = os.path.dirname(at)
        if up == at or at == os.path.expanduser("~"):
            return folder
        at = up


class Folder:
    def __init__(self, folder):
        self.folder = top(folder)
        home = os.path.realpath(os.path.expanduser("~"))
        if self.folder == home or home.startswith(self.folder.rstrip("/") + "/"):
            raise No(f"{self.folder} holds more than one project, so it is not kept.")
        self.git_dir = _store(self.folder)

    def git(self, *args, given=None, text=True):
        env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        env |= {"GIT_CONFIG_GLOBAL": "/dev/null", "GIT_CONFIG_SYSTEM": "/dev/null", "GIT_TERMINAL_PROMPT": "0", "LC_ALL": "C.UTF-8", "GIT_LITERAL_PATHSPECS": "1"}
        env |= {f"GIT_{who}_{what}": v for who in ("AUTHOR", "COMMITTER") for what, v in (("NAME", "tlonix"), ("EMAIL", "tlonix@localhost"))}
        r = subprocess.run(["git", f"--git-dir={self.git_dir}", f"--work-tree={self.folder}", *args], input=given, capture_output=True, cwd=self.folder, env=env)
        if r.returncode:
            raise No(f"git could not do it: {r.stderr.decode('utf-8', 'replace').strip().splitlines()[-1:] or r.returncode}")
        return r.stdout.decode("utf-8", "surrogateescape") if text else r.stdout

    def _make(self):
        if os.path.isdir(self.git_dir):
            return
        before = os.path.dirname(self.git_dir)
        os.makedirs(before, mode=0o700, exist_ok=True)
        os.chmod(before, 0o700)
        self.git("init", "-q")
        for k, v in {"core.autocrlf": "false", "core.fileMode": "true", "core.symlinks": "true", "gc.auto": "0", "core.excludesFile": "/dev/null", "core.hooksPath": "/dev/null", "core.quotePath": "false"}.items():
            self.git("config", k, v)
        # Files as they are, byte for byte: a project's .gitattributes may name
        # programs to run or line ends to change, and this one is asked first.
        os.makedirs(os.path.join(self.git_dir, "info"), exist_ok=True)
        with open(os.path.join(self.git_dir, "info", "attributes"), "w", encoding="utf-8") as f:
            f.write("* -text !eol -filter -ident !working-tree-encoding -diff\n")

    def _made(self, path):
        """Is this folder what a build left, and not what somebody wrote?"""
        name = os.path.basename(path)
        if name in SKIP:
            return True
        if name not in MAYBE or not os.path.exists(os.path.join(self.folder, ".git")):
            return False
        r = subprocess.run(["git", "-C", self.folder, "-c", "core.fsmonitor=false", "check-ignore", "-q", "--", path], capture_output=True)
        return r.returncode == 0

    def files(self):
        """What is kept, and what is left out and why."""
        kept, left, size = [], [], 0
        for at, folders, names in os.walk(self.folder):
            rel = os.path.relpath(at, self.folder)
            here = "" if rel == "." else rel + "/"
            into = []
            for d in sorted(folders):
                path = os.path.join(at, d)
                if d in SKIP:
                    continue
                if os.path.islink(path):
                    if not self._made(path):  # (Nix's `result`)
                        kept.append(here + d)
                elif os.path.exists(os.path.join(path, ".git")):
                    left.append(here + d + "/, a project of its own")
                elif not self._made(path):
                    into.append(d)
            folders[:] = into
            for n in names:
                path = os.path.join(at, n)
                if n in SKIP or (os.path.islink(path) and self._made(path)):
                    continue
                try:
                    st = os.lstat(path)
                except OSError:
                    continue
                if not (os.path.islink(path) or os.path.isfile(path)):
                    continue  # a socket, a pipe
                if not os.path.islink(path) and (st.st_size > BIG or not os.access(path, os.R_OK)):
                    left.append(here + n)
                    continue
                size += st.st_size
                kept.append(here + n)
                if len(kept) > MOST_FILES or size > MOST_BYTES:
                    raise No("This folder is too large to keep a copy of, so tlonix code --undo will not work for it.")
        return kept, left

    def record(self):
        """The folder now, as a tree. Nothing in the folder is written."""
        self._make()
        kept, left = self.files()
        want = {f.encode("utf-8", "surrogateescape") for f in kept}
        had = {f for f in self.git("ls-files", "-z", text=False).split(b"\0") if f}
        gone = b"".join(f + b"\0" for f in sorted(had - want))
        if gone:
            self.git("update-index", "--force-remove", "-z", "--stdin", given=gone)
        if want:
            self.git("update-index", "--add", "--replace", "-z", "--stdin", given=b"".join(f + b"\0" for f in sorted(want)))
        return self.git("write-tree").strip(), left

    def states(self):
        """What was kept, the newest first: (name, tree, seconds, why)."""
        if not os.path.isdir(self.git_dir):
            return []
        out = self.git("for-each-ref", "--sort=-refname", "--format=%(refname)%09%(tree)%09%(committerdate:unix)%09%(subject)", "refs/before")
        return [(n, t, int(s), w) for n, t, s, w in (l.split("\t", 3) for l in out.splitlines())]

    def keep(self, why):
        """Keep the folder as it is now. The same state twice is kept once."""
        tree, left = self.record()
        states = self.states()
        if not states or states[0][1] != tree:
            commit = self.git("commit-tree", tree, "-m", why).strip()
            self.git("update-ref", f"refs/before/{time.time_ns():020d}", commit)
            old = states[KEEP - 1 :]
            for name, *_ in old:
                self.git("update-ref", "-d", name)
            if old and len(states) % 5 == 0:
                self.git("gc", "-q", "--prune=now")
        return tree, left

    def changes(self, tree, now):
        """What is different now: [(A|M|D|T, path)]; A is new since."""
        out = self.git("diff-tree", "-r", "-z", "--no-renames", "--name-status", tree, now).split("\0")
        return list(zip(out[0::2], out[1::2], strict=False))

    def put_back(self, tree, changes):
        back = [p for s, p in changes if s != "A"]
        for _, p in (c for c in changes if c[0] in "AT"):
            path = os.path.join(self.folder, p)
            if os.path.lexists(path):
                os.unlink(path)
            up = os.path.dirname(path)
            while up != self.folder and os.path.isdir(up) and not os.listdir(up):
                os.rmdir(up)
                up = os.path.dirname(up)
        if back:
            self.git("restore", f"--source={tree}", "--staged", "--worktree", "--pathspec-from-file=-", "--pathspec-file-nul", given="\0".join(back).encode("utf-8", "surrogateescape"))


def before(folder):
    """For `tlonix code`: keep the folder, and say so in one line. Never in the way."""
    if os.environ.get("TLONIX_CODE_KEEP") == "0":
        return
    try:
        f = Folder(folder)
        _, left = f.keep("before the helper")
        note = f" (not in it: {'; '.join(left[:3])}{' and more' if len(left) > 3 else ''})" if left else ""
        print(f"This folder is kept as it is now{note}. Back to it: tlonix code --undo", file=sys.stderr)
    except No as e:
        print(str(e), file=sys.stderr)
    except (OSError, ValueError) as e:
        print(f"This folder could not be kept ({e}).", file=sys.stderr)


SAID = {"A": "new", "M": "changed", "D": "gone", "T": "changed"}


def undo(folder, yes=False):
    try:
        f = Folder(folder)
        if not f.states():
            raise No("Nothing is kept for this folder. tlonix code keeps it each time before a helper starts.")
        now, _ = f.record()
        # The newest state that is not what is here already: so a second undo takes back the first.
        state = next((s for s in f.states() if s[1] != now), None)
        if not state:
            raise No("Nothing has changed here since it was kept.")
        _, tree, at, why = state
        changes = f.changes(tree, now)
        print(f"{f.folder}\nback to {time.strftime('%Y-%m-%d %H:%M', time.localtime(at))} ({why}). Since then:")
        for s, p in changes[:40]:
            print(f"  {SAID.get(s, s):<8} {p!r}" if not p.isprintable() else f"  {SAID.get(s, s):<8} {p}")
        if len(changes) > 40:
            print(f"  and {len(changes) - 40} more")
        n = sum(s == "A" for s, _ in changes)
        print("What changed or went is put back" + (f", and the {n} new file{'s are' if n > 1 else ' is'} deleted." if n else "."))
        if not yes:
            if not sys.stdin.isatty():
                raise No("Nothing was changed. --yes does it without asking.")
            if input("Do it? [y/N] ").strip().lower() not in ("y", "yes"):
                raise No("Nothing was changed.")
        f.keep("before the undo")
        f.put_back(tree, changes)
        print("Done. tlonix code --undo again takes this back.")
        return 0
    except (No, EOFError, KeyboardInterrupt) as e:
        print(str(e) or "\nNothing was changed.", file=sys.stderr)
        return 1
