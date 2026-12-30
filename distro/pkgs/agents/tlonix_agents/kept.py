"""A folder as it was before a coding helper worked in it, and back again.

    keep(folder)          called by `tlonix code` before the helper starts, and
                          before work from Loki (loki.py)
    tlonix code --undo    shows what changed since, asks, and puts it back

It is kept in a git repository of its own under ~/.local/state/tlonix/before,
which only this person can read. The project's own git, if it has one, is not
touched: not its index, its stash or its branches. Files git ignores (.env)
are kept too; what can be made again (node_modules, build output) and very
large files are not. What was left out is written down with each state, so
going back never takes such a file for a new one and deletes it.
"""

import hashlib
import json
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
    home = os.path.realpath(os.path.expanduser("~"))
    # (A home folder that is itself in git, for its settings, is not the project of what lies in it.)
    while at not in (home, "/"):
        if os.path.exists(os.path.join(at, ".git")):
            return at
        at = os.path.dirname(at)
    return folder


def _name(path):
    """A file's name for a terminal."""
    return path if path.isprintable() else repr(path)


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
            raise No("git could not do it: " + (r.stderr.decode("utf-8", "replace").strip() or f"it ended with {r.returncode}").splitlines()[-1])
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
        """What is kept; and what is left out: {path: why, or "" where a build made it}."""
        kept, out, size = [], {}, 0
        store = os.path.dirname(self.git_dir)
        for at, folders, names in os.walk(self.folder):
            rel = os.path.relpath(at, self.folder)
            here = "" if rel == "." else rel + "/"
            into = []
            for d in sorted(folders):
                path = os.path.join(at, d)
                if d in SKIP or path == store:
                    continue
                if os.path.islink(path):
                    if self._made(path):  # (Nix's `result`)
                        out[here + d] = ""
                    else:
                        kept.append(here + d)
                elif os.path.exists(os.path.join(path, ".git")):
                    out[here + d] = "a project of its own"
                elif not os.access(path, os.R_OK | os.X_OK):
                    out[here + d] = "not yours to read"
                elif self._made(path):
                    out[here + d] = ""
                else:
                    into.append(d)
            folders[:] = into
            for n in names:
                path = os.path.join(at, n)
                if n in SKIP:
                    continue
                if os.path.islink(path) and self._made(path):
                    out[here + n] = ""
                    continue
                try:
                    st = os.lstat(path)
                except OSError:
                    continue
                if not (os.path.islink(path) or os.path.isfile(path)):
                    continue  # a socket, a pipe
                if not os.path.islink(path) and (st.st_size > BIG or not os.access(path, os.R_OK)):
                    out[here + n] = "too large" if st.st_size > BIG else "not yours to read"
                    continue
                size += st.st_size
                kept.append(here + n)
                if len(kept) > MOST_FILES or size > MOST_BYTES:
                    raise No("This folder is too large to keep a copy of, so tlonix code --undo will not work for it.")
        return kept, out

    def record(self):
        """The folder now, as a tree. Nothing in the folder is written."""
        self._make()
        kept, out = self.files()
        want = {f.encode("utf-8", "surrogateescape") for f in kept}
        had = {f for f in self.git("ls-files", "-z", text=False).split(b"\0") if f}
        gone = b"".join(f + b"\0" for f in sorted(had - want))
        if gone:
            self.git("update-index", "--force-remove", "-z", "--stdin", given=gone)
        if want:
            self.git("update-index", "--add", "--replace", "-z", "--stdin", given=b"".join(f + b"\0" for f in sorted(want)))
        return self.git("write-tree").strip(), out

    def states(self):
        """What was kept, the newest first: (name, tree, seconds, why)."""
        if not os.path.isdir(self.git_dir):
            return []
        out = self.git("for-each-ref", "--sort=-refname", "--format=%(refname)%09%(tree)%09%(committerdate:unix)%09%(subject)", "refs/before")
        return [(n, t, int(s), w) for n, t, s, w in (l.split("\t", 3) for l in out.splitlines())]

    def left_out(self, name):
        """What a state did not keep, as it was written down with it."""
        return json.loads(self.git("show", "-s", "--format=%b", name) or "[]")

    def keep(self, why):
        """Keep the folder as it is now. The same state twice is kept once."""
        tree, out = self.record()
        states = self.states()
        if not states or states[0][1] != tree or self.left_out(states[0][0]) != sorted(out):
            commit = self.git("commit-tree", tree, "-m", why, "-m", json.dumps(sorted(out))).strip()
            self.git("update-ref", f"refs/before/{time.time_ns():020d}", commit)
            for name, *_ in states[KEEP - 1 :]:
                self.git("update-ref", "-d", name)
            self._tidy()
        return tree, out

    def _tidy(self):
        """Once a day, beside the helper and not before it: what no state needs goes from the disk."""
        stamp = os.path.join(self.git_dir, "tidied")
        try:
            due = time.time() - os.stat(stamp).st_mtime > 86400
        except OSError:
            due = False  # new
        if due or not os.path.exists(stamp):
            open(stamp, "w").close()
        if due:
            nobody = subprocess.DEVNULL
            subprocess.Popen(["git", f"--git-dir={self.git_dir}", "gc", "-q", "--prune=1.hour.ago"], stdin=nobody, stdout=nobody, stderr=nobody, start_new_session=True, preexec_fn=lambda: os.nice(15))

    def changes(self, tree, now):
        """What is different now: [(A|M|D|T, path)]; A is new since."""
        out = self.git("diff-tree", "-r", "-z", "--no-renames", "--name-status", tree, now).split("\0")
        return list(zip(out[0::2], out[1::2], strict=False))

    def closed(self, changes):
        """Those of the changes whose folder this person may not write in."""
        for _, p in changes:
            at = os.path.dirname(os.path.join(self.folder, p))
            while not os.path.isdir(at):
                at = os.path.dirname(at)
            if not os.access(at, os.W_OK | os.X_OK):
                yield p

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
        _, out = f.keep("before the helper")
        left = [f"{_name(p)}, {why}" for p, why in out.items() if why]
        note = f" (not in it: {'; '.join(left[:3])}{'; and more' if len(left) > 3 else ''})" if left else ""
        print(f"This folder is kept as it is now{note}. Back to it: tlonix code --undo", file=sys.stderr)
    except No as e:
        print(str(e), file=sys.stderr)
    except (OSError, ValueError) as e:
        print(f"This folder could not be kept ({e}).", file=sys.stderr)


SAID = {"A": "new", "M": "changed", "D": "gone", "T": "changed"}


def _under(path, places):
    return any(path == p or path.startswith(p + "/") for p in places)


def undo(folder, yes=False):
    try:
        f = Folder(folder)
        if not f.states():
            raise No("Nothing is kept for this folder. It is kept each time before tlonix code starts a helper in it, and before work from Loki.")
        now, out = f.record()
        # The newest state that is not what is here already: so a second undo takes back the first.
        for name, tree, at, why in f.states():
            then = f.left_out(name)
            changed = f.changes(tree, now) if tree != now else []
            # What was there and not kept only looks new now. It stays.
            changes = [c for c in changed if c[0] != "A" or not _under(c[1], then)]
            if changes:
                break
        else:
            raise No("Nothing that was kept has changed here since.")
        print(f"{f.folder}\nback to {time.strftime('%Y-%m-%d %H:%M', time.localtime(at))} ({why}). Since then:")
        # (Kept then, and now too large or a build's: it is there, and as it is now it cannot be kept.)
        lost = {p for s, p in changes if s == "D" and _under(p, out) and os.path.lexists(os.path.join(f.folder, p))}
        for s, p in sorted(changes, key=lambda c: c[1] not in lost)[:40]:
            print(f"  {'changed' if p in lost else SAID.get(s, s):<8} {_name(p)}" + (" (as it is now is not kept, so this cannot be taken back)" if p in lost else ""))
        if len(changes) > 40:
            print(f"  and {len(changes) - 40} more")
        stay = [p for s, p in changed if s == "A" and _under(p, then)]
        if stay:
            print(f"Not kept then, so left as {'they are' if len(stay) > 1 else 'it is'}: {', '.join(map(_name, stay[:3]))}{f' and {len(stay) - 3} more' if len(stay) > 3 else ''}")
        n = sum(s == "A" for s, _ in changes)
        print("What changed or went is put back" + (f", and the {n} new file{'s are' if n > 1 else ' is'} deleted." if n else "."))
        closed = list(f.closed(changes))
        if closed:
            raise No(f"Nothing was changed: you may not write where {_name(closed[0])} is{f', and {len(closed) - 1} more' if len(closed) > 1 else ''}.")
        if not yes:
            if not sys.stdin.isatty():
                raise No("Nothing was changed. --yes does it without asking.")
            if input("Do it? [y/N] ").strip().lower() not in ("y", "yes"):
                raise No("Nothing was changed.")
        if f.keep("before the undo")[0] != now:
            raise No("The folder changed while you looked (is a helper still at work?). Nothing was put back; start again.")
        try:
            f.put_back(tree, changes)
        except (No, OSError) as e:
            raise No(f"It stopped in the middle: {e}\ntlonix code --undo now takes back what was done.") from e
        print("Done. tlonix code --undo again takes this back.")
        return 0
    except (No, OSError, EOFError, KeyboardInterrupt) as e:
        print(str(e) or "\nNothing was changed.", file=sys.stderr)
        return 1
