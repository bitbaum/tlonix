"""`tlonix backup`, tested as the disaster: a computer is lost, and a second,
empty one has only the drive and the phrase. And as everything that goes wrong
before that: a drive pulled out in the middle, a full one, two computers on
one drive, a restore over newer files, the phrase where it must not be.

    CLI=<the tlonix package> RESTIC=<a folder with restic> python3 distro/tests/backup.py

restic is the real one. Folders stand in for the computers and for the drive:
"plugged in" and "mounted" are a table that findmnt, lsblk and udisksctl (small
stand-ins) read, and an unmounted drive's folder is really not where it was.
"""

import json
import os
import pty
import re
import select
import shutil
import signal
import stat
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

TLONIX = os.environ["CLI"] + "/bin/tlonix"
RESTIC = os.environ["RESTIC"] + "/bin/restic"
W = Path(tempfile.mkdtemp(prefix="backup."))
PAGE = re.compile(r"\x1b\[\?1049h.*?\x1b\[\?1049l", re.S)

failed = 0


def check(what, good, more=""):
    global failed
    print(("ok    " if good else "FAIL  ") + what, flush=True)
    if not good:
        failed += 1
        print("      | " + str(more).strip().replace("\n", "\n      | "), flush=True)


# ── the drive, and the programs that know of it ─────────────────────────────
TABLE = W / "drives.json"
DISKS = W / "by-uuid"
SHELF = W / "shelf"  # where a drive's folder is while it is not mounted
MEDIA = W / "media"
LOG = W / "calls"
for d in (DISKS, SHELF, MEDIA, W / "bin", W / "flags"):
    d.mkdir()
TABLE.write_text("{}")


def drives():
    return json.loads(TABLE.read_text())


def new_drive(uuid, label):
    (SHELF / uuid).mkdir()
    TABLE.write_text(json.dumps(drives() | {uuid: label}))


def move(a, b):
    """(The folder drives are mounted in belongs to the system, as in /run/media:
    nobody makes a folder there where a drive has been.)"""
    MEDIA.chmod(0o755)
    a.rename(b)
    MEDIA.chmod(0o555)


def plug(uuid, mounted=True):
    (DISKS / uuid).write_text("")
    if mounted:
        move(SHELF / uuid, MEDIA / drives()[uuid])


def pull(uuid):
    """Out of its socket, whatever is being done with it."""
    (DISKS / uuid).unlink(missing_ok=True)
    if (MEDIA / drives()[uuid]).exists():
        move(MEDIA / drives()[uuid], SHELF / uuid)


def on_drive(uuid):
    here = MEDIA / drives()[uuid]
    return here if here.exists() else SHELF / uuid


def program(name, text):
    f = W / "bin" / name
    f.write_text(text)
    f.chmod(0o755)


HEAD = f"""#!{sys.executable}
import json, os, sys, pathlib as p
W = p.Path({str(W)!r}); a = sys.argv[1:]
table = json.loads((W / "drives.json").read_text())
plugged = {{u: l for u, l in table.items() if (W / "by-uuid" / u).exists()}}
def mounted(u): return (W / "media" / table[u]).exists()
"""
program("findmnt", HEAD + """
if "-T" in a: print(json.dumps({"filesystems": [{"target": "/"}]})); sys.exit()
u = a[a.index("-S") + 1].removeprefix("UUID=")
if u not in plugged or not mounted(u): sys.exit(1)
print(json.dumps({"filesystems": [{"target": str(W / "media" / table[u])}]}))
""")
program("lsblk", HEAD + """
disk = lambda **k: {"name": "x", "path": "/dev/x", "uuid": None, "label": None, "fstype": None, "mountpoints": [None], "size": 64 * 10**9, "model": None} | k
own = disk(model="Inside", children=[
    disk(uuid="0000-root", label="nixos", fstype="ext4", mountpoints=["/nix/store", "/"]),
    disk(uuid="0000-spare", label="spare", fstype="ext4", mountpoints=["/mnt/spare"])])
print(json.dumps({"blockdevices": [own] + [disk(model="Stick ", children=[
    disk(path="/dev/" + u, uuid=u, label=l, fstype="exfat", mountpoints=[str(W / "media" / l) if mounted(u) else None])]) for u, l in plugged.items()]}))
""")
program("udisksctl", HEAD + """
u = p.Path(a[a.index("-b") + 1]).name
(W / "calls").open("a").write("udisksctl " + a[0] + "\\n")
(W / "media").chmod(0o755)
if a[0] == "mount": (W / "shelf" / u).rename(W / "media" / table[u])
else: (W / "media" / table[u]).rename(W / "shelf" / u)
(W / "media").chmod(0o555)
""")
program("secret-tool", HEAD + """
(W / "calls").open("a").write("secret-tool " + " ".join(a) + "\\n")
f = p.Path(os.environ["HOME"]).parent / "keyring.json"
if (W / "flags/keyring-closed").exists(): sys.exit(1)
kept = json.loads(f.read_text()) if f.exists() else {}
if a[0] == "store": kept[a[-1]] = sys.stdin.read()
elif a[0] == "clear": kept.pop(a[-1], None)
elif a[-1] in kept: print(kept[a[-1]], end="")
else: sys.exit(1)
f.write_text(json.dumps(kept))
""")
program("systemctl", f"#!/bin/sh\necho \"systemctl $*\" >>{LOG}\n")
program("busctl", f"#!/bin/sh\nprintf '%s|' \"$@\" >>{W}/notices; echo >>{W}/notices\n")
# restic itself, with what it was started with written down, and two troubles
# that cannot be had with folders: a slow drive and a full one.
program("restic", f"""#!/bin/sh
echo "restic $*" >>{LOG}
env >>{W}/environments
if [ "$3" = backup ]; then
  if [ -e {W}/flags/full ]; then
    echo '{{"message_type":"error","error":{{"message":"write: no space left on device"}}}}' >&2
    exit 1
  fi
  if [ -e {W}/flags/vanished ]; then
    {RESTIC} "$@"
    echo '{{"message_type":"error","error":{{"message":"open: no such file"}},"item":"'"$HOME"'/gone-meanwhile"}}' >&2
    exit 3
  fi
  if [ -e {W}/flags/slow ]; then exec {RESTIC} --limit-upload 3000 "$@"; fi
  if [ -e {W}/flags/elsewhere ]; then {RESTIC} "$@"; rm {DISKS}/AAAA-1111; exit 0; fi
fi
if [ "$3" = restore ] && [ -e {W}/flags/slow ]; then exec {RESTIC} --limit-download 3000 "$@"; fi
exec {RESTIC} "$@"
""")


def bare(computer):
    """Nothing in its home folder (but what restic keeps in the cache)."""
    return not [f for f in computer.home.iterdir() if f.name != ".cache"]


def flag(name, on=True):
    f = W / "flags" / name
    f.write_text("") if on else f.unlink()


def calls():
    text = LOG.read_text() if LOG.exists() else ""
    LOG.write_text("")
    return text


# ── the computers ───────────────────────────────────────────────────────────
class Computer:
    def __init__(self, name, person):
        self.home = W / name / "home" / person
        self.home.mkdir(parents=True)
        self.flake = W / name / "nixos"
        self.flake.mkdir()
        (self.flake / "flake.nix").write_text("{ } # " + name)
        self.env = {
            "PATH": f"{W}/bin:" + os.environ["PATH"],
            "HOME": str(self.home),
            "TERM": "xterm",
            "LANG": "C.UTF-8",
            "TMPDIR": str(W),
            "TLONIX_DISKS": str(DISKS),
            "TLONIX_FLAKE_DIR": str(self.flake),
            "TLONIX_CLI_CONF": "/nonexistent",
        }
        self.conf = self.home / ".config/tlonix/backup.json"
        self.state = self.home / ".local/state/tlonix/backup.json"

    def run(self, *args, say="", cwd=None):
        r = subprocess.run([TLONIX, "backup", *args], env=self.env, input=say, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, cwd=cwd or self.home, timeout=300)
        return r.returncode, r.stdout

    def talk(self, args, answers):
        """In a terminal. answers: (what it asks, what is typed); a function is
        given the screen so far. Ends with what was not asked, if anything."""
        pid, fd = pty.fork()
        if pid == 0:
            os.chdir(self.home)
            os.execve(TLONIX, [TLONIX, "backup", *args], self.env)
        screen, seen, answers, until = "", 0, list(answers), time.time() + 240
        while time.time() < until:
            if select.select([fd], [], [], 0.2)[0]:
                try:
                    got = os.read(fd, 65536)
                except OSError:
                    break
                if not got:
                    break
                screen += got.decode(errors="replace").replace("\r\n", "\n")
            if answers and (m := re.search(answers[0][0], screen[seen:])):
                seen += m.end()
                say = answers.pop(0)[1]
                say = say(screen) if callable(say) else say
                if say == "\x03":
                    # Not in the instant between bash's question and its
                    # reading, where bash keeps it for after the answer.
                    time.sleep(0.5)
                os.write(fd, say.encode() if say == "\x03" else (say + "\n").encode())
        else:
            os.kill(pid, signal.SIGKILL)
            screen += "\n(it did not end)"
        code = os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1])
        if answers:
            screen += f"\n(never asked: {answers[0][0]})"
        return code, screen

    def age(self, days):
        s = json.loads(self.state.read_text())
        s["good"] = subprocess.check_output(["date", "-Is", "-d", f"-{days} days"], text=True).strip()
        self.state.write_text(json.dumps(s))


phrase_on = lambda screen: " ".join(re.findall(r"^    \d  ([a-z]+)$", screen, re.M))


def set_up(computer, drive="1", wrong_first=False, more=()):
    """The whole conversation. Returns its code, the screen and the phrase."""
    got = {}

    def word(screen):
        got["phrase"] = phrase_on(screen)
        return got["phrase"].split()[int(re.findall(r"Word (\d): ", screen)[-1]) - 1]

    asked = [(r"Which drive\?.*?: ", drive), *more, (r"Enter goes on\. ", "")]
    if wrong_first:
        asked.append((r"Word \d: ", "wrong"))
    asked += [(r"Word \d: ", word)] * 3 + [(r"Back up now\? \[y/N\] ", "y")]
    code, screen = computer.talk(["setup"], asked)
    return code, screen, got.get("phrase", "")


def tree(root, leave=()):
    """Every file under root: what it is, how it may be used, what is in it."""
    out = {}
    for d, folders, files in os.walk(root):
        for name in folders + files:
            f = Path(d) / name
            rel = str(f.relative_to(root))
            if any(rel == x or rel.startswith(x + "/") for x in leave):
                continue
            s = f.lstat()
            if f.is_symlink():
                out[rel] = ("link", os.readlink(f))
            elif f.is_dir():
                out[rel] = ("folder", stat.S_IMODE(s.st_mode))
            else:
                out[rel] = ("file", stat.S_IMODE(s.st_mode), int(s.st_mtime), f.read_bytes())
    return out


one = Computer("one", "alice")
two = Computer("two", "bob")
STICK, OTHER = "AAAA-1111", "BBBB-2222"
new_drive(STICK, "My Stick")

# ── before it is set up ─────────────────────────────────────────────────────
code, out = one.run()
check("not set up: it says so, and how", code == 0 and "tlonix backup setup" in out, out)
check("status --json, not set up", json.loads(one.run("status", "--json")[1]) == {"setUp": False})
code, out = one.run("--by-itself")
check("not set up: the timer does nothing at all", code == 0 and out == "" and calls() == "" and not one.state.exists(), out)
code, out = one.run("list")
check("not set up: list says so", code == 1 and "tlonix backup setup" in out, out)
code, out = one.run("setup")
check("setup needs a person", code == 1 and "in a terminal" in out, out)
code, out = one.talk(["setup"], [])
check("no drive: it says so", code == 1 and "no drive is plugged in" in out, out)

# ── a home ──────────────────────────────────────────────────────────────────
h = one.home
files = {
    "letter.txt": "dear reader, a word that must not be readable on the drive: marmalade\n",
    "Bilder/Ein schöner Tag.txt": "Ä\n",
    "odd/a [1] $HOME *.txt": "odd\n",
    "odd/-n": "dash\n",
    ".config/kdeglobals": "[General]\nmine=yes\n",
    ".ssh/id_ed25519": "a key\n",
    "code/app/main.rs": "fn main() {}\n",
    "code/app/node_modules/left/pad.js": "left out\n",
    "code/app/target/CACHEDIR.TAG": "Signature: 8a477f597d28d172789f06886806bc55\n",
    "code/app/target/debug/app": "left out\n",
    ".cache/thing": "left out\n",
    ".local/share/Trash/files/old": "left out\n",
    ".local/share/Steam/steamapps/common/game/big": "left out\n",
    ".local/share/Steam/steamapps/compatdata/1/save": "a saved game\n",
    ".local/share/containers/storage/x": "left out\n",
}
for name, text in files.items():
    (h / name).parent.mkdir(parents=True, exist_ok=True)
    (h / name).write_text(text)
(h / ".ssh").chmod(0o700)
(h / ".ssh/id_ed25519").chmod(0o600)
(h / "code/app/run").write_text("#!/bin/sh\n")
(h / "code/app/run").chmod(0o755)
(h / "link").symlink_to("letter.txt")
(h / "empty").mkdir()
os.link(h / "letter.txt", h / "the same letter.txt")
(h / "twin").write_text("twins\n")
os.link(h / "twin", h / "other twin")
(h / "read-only").mkdir()
(h / "read-only/module.go").write_text("package x\n")
(h / "read-only").chmod(0o555)
os.utime(h / "letter.txt", (1.6e9, 1.6e9))
(h / "photo.raw").write_bytes(os.urandom(3_000_000))

# ── setting it up ───────────────────────────────────────────────────────────
plug(STICK)
code, out = one.talk(["setup"], [(r"Which drive\?.*?: ", "1"), (r"Enter goes on\. ", ""), (r"Word \d: ", "\x03")])
check("stopped before the paper was tried: nothing is set up", code != 0 and not one.conf.exists() and not list(on_drive(STICK).glob("*/*")), out)
check("this computer's own disk is not offered", "spare" not in out and "nixos" not in out and "1  My Stick" in out, out)
code, out = one.talk(["setup", "spare"], [])
check("nor taken by name", code == 1 and "not a drive a backup can go to" in out, out)

calls()
code, out, phrase = set_up(one, wrong_first=True)
outside = PAGE.sub("", out)
check("set up, and backed up", code == 0 and "Backed up: " in out and one.conf.exists(), out)
check("the phrase is eight words", len(phrase.split()) == 8, phrase)
check("a wrong word is asked for again", "That is not word" in out, out)
check("what is asked back is not on the screen", re.search(r"Enter goes on\. \n?\x1b\[H\x1b\[2J", out) is not None, repr(out[-1500:]))
check("the phrase is on a page of its own, and gone from the terminal", phrase and not any(re.search(rf"^    \d  {w}$", outside, re.M) for w in phrase.split()) and phrase not in outside, outside)
said = calls()
check("the timer starts", "systemctl --user start tlonix-backup.timer" in said, said)
check("the phrase is in no argument", phrase not in said and phrase.split()[0] + " " + phrase.split()[1] not in said, said)
check("nor in the environment of a program", phrase not in (W / "environments").read_text())
check("nor in a file of ours", phrase not in one.conf.read_text() + one.state.read_text())
check("our own file is for this person only", stat.S_IMODE(one.conf.stat().st_mode) == 0o600)
check("the keyring has it", phrase in (h.parent / "keyring.json").read_text())
there = b"".join(f.read_bytes() for f in on_drive(STICK).rglob("*") if f.is_file())
names = "\n".join(str(f) for f in on_drive(STICK).rglob("*"))
check("nothing on the drive can be read: no word, no name, no person", b"marmalade" not in there and b"kdeglobals" not in there and b"alice" not in there and "alice" not in names, names)
keys = [json.loads(f.read_text()) for f in on_drive(STICK).glob("*/*/keys/*")]
check("nor whose it is, or which computer's", [(k["username"], k["hostname"]) for k in keys] == [("tlonix", "tlonix")], keys)
check("the drive says how to open it, without Tlonix too", "restic -r" in (on_drive(STICK) / "Tlonix backup/Read me.txt").read_text())

# ── what is in it, and one file back ────────────────────────────────────────
code, out = one.run("list")
check("list", code == 0 and len(re.findall(r"^[0-9a-f]{8}  \d{4}-", out, re.M)) == 1, out)
first = out[:8]
for name in ("code/app/node_modules/left/pad.js", "code/app/target/debug/app", ".cache/thing", ".local/share/Trash/files/old", ".local/share/Steam/steamapps/common/game/big", ".local/share/containers/storage/x"):
    code, out = one.run("list", name)
    check(f"left out: {name}", code == 1 and "no backup has" in out, out)

time.sleep(1)
(h / "letter.txt").unlink()
(h / "letter.txt").write_text("a newer letter\n")
(h / "odd/a [1] $HOME *.txt").unlink()
(h / "secret").write_text("no")
(h / "secret").chmod(0)
(h / "deleted later").write_text("still wanted\n")
code, out = one.run()
check("a second one", code == 0 and "Backed up" in out, out)
check("a file that may not be read is named", str(h / "secret") in out, out)
check("status names it too", "secret" in one.run("status")[1] and json.loads(one.run("status", "--json")[1])["notRead"] == [str(h / "secret")])
(h / "secret").chmod(0o600)
(h / "secret").unlink()
(h / "locked").mkdir()
for i in range(1200):
    (h / "locked" / f"{i:0100}").touch(mode=0)
code, out = one.run()
check("very many that may not be read: named, and it is a backup all the same", code == 0 and "and 1190 more" in out, out)
shutil.rmtree(h / "locked")

code, out = one.run("restore", "odd/a [1] $HOME *.txt")
check("a deleted file comes back, from the newest that has it", code == 0 and (h / "odd/a [1] $HOME *.txt").read_text() == "odd\n", out)
code, out = one.run("restore", "letter.txt", "--from", first)
beside = [f for f in h.iterdir() if re.match(r"letter \(.*\)\.txt", f.name)]
check("a file that is there is not written over", code == 0 and (h / "letter.txt").read_text() == "a newer letter\n", out)
check("the old one stands beside it, with its date", len(beside) == 1 and "marmalade" in beside[0].read_text() and int(beside[0].stat().st_mtime) == 1600000000, out)
code, out = one.run("restore", "letter.txt", "--from", first)
check("twice is no trouble", code == 0 and len([f for f in h.iterdir() if f.name.startswith("letter (")]) == 2, out)
check("its versions", len(re.findall("changed", one.run("list", "letter.txt")[1])) == 2, one.run("list", "letter.txt")[1])
code, out = one.run("restore", "--", "-n", cwd=h / "odd")
check("a name that looks like an option", code == 0 and len(list((h / "odd").glob("-n (*"))) == 1, out)
code, out = one.run("restore", "code", "--to", str(W / "one/elsewhere"))
check("a folder, to another place", code == 0 and (W / "one/elsewhere/code/app/main.rs").exists() and os.access(W / "one/elsewhere/code/app/run", os.X_OK), out)
(h / "link").unlink()
code, out = one.run("restore", "link")
check("a link comes back as a link", code == 0 and os.readlink(h / "link") == "letter.txt", out)
code, out = one.run("restore", "/etc/passwd")
check("only out of the home folder", code == 1 and "not in your home folder" in out, out)
code, out = one.run("restore", "letter.txt", "--from", "2001-01-01")
check("a day before all of them", code == 1 and "no backup from then" in out, out)
code, out = one.run("restore", "read-only")
again = next(iter(h.glob("read-only (*")), h / "none")
check("a folder that was made read-only comes back, and as it was", code == 0 and (again / "module.go").exists() and stat.S_IMODE(again.stat().st_mode) == 0o555, out)
if again.exists():
    again.chmod(0o755)
    shutil.rmtree(again)
code, out = one.run("restore", str(one.flake))
check("the computer's description: it asks where to", code == 1 and "--to FOLDER" in out, out)
code, out = one.run("restore", str(one.flake), "--to", str(W / "one/description"))
check("and puts it there", code == 0 and (W / "one/description/nixos/flake.nix").read_text() == "{ } # one", out)
check("nothing is left lying about", not list((W / "one").glob("*/.tlonix-restore-*")) and not list(h.glob(".tlonix-restore-*")), list(h.iterdir()))
for f in [*h.glob("letter (*"), *(h / "odd").glob("-n (*")]:
    f.unlink()

# ── a file that is gone by the time it is read ──────────────────────────────
flag("vanished")
code, out = one.run()
flag("vanished", False)
check("a file deleted meanwhile is no news", code == 0 and "Not in it" not in out, out)

# ── the drive is pulled out in the middle ───────────────────────────────────
(h / "film").write_bytes(os.urandom(60_000_000))
before = len(re.findall(r"^[0-9a-f]{8}  ", one.run("list")[1], re.M))
flag("slow")


def pull_when_it_writes():
    size = lambda: sum(f.stat().st_size for f in on_drive(STICK).rglob("*") if f.is_file())
    start = size()
    for _ in range(600):
        time.sleep(0.1)
        try:
            if size() > start + 5_000_000:
                break
        except OSError:
            pass
    pull(STICK)


puller = threading.Thread(target=pull_when_it_writes)
puller.start()
code, out = one.run()
puller.join()
flag("slow", False)
check("pulled out: it is not called a backup", code == 1 and "not backed up: the drive went away" in out, out)
check("and nothing was written where the drive had been", not (MEDIA / "My Stick").exists())
MEDIA.chmod(0o755)
(MEDIA / "My Stick").mkdir()
code, out = one.run()
check("a folder of the same name is not the drive", code == 1 and "is not here" in out and not list((MEDIA / "My Stick").iterdir()), out)
(MEDIA / "My Stick").rmdir()
plug(STICK)
code, out = one.run("list")
check("the earlier ones are all there", len(re.findall(r"^[0-9a-f]{8}  ", out, re.M)) == before, out)
calls()
code, out = one.run()
said = calls()
check("the next one looks it over, and goes through", code == 0 and re.search(r"restic .* check\n(.*\n)*restic .* backup ", said) is not None, out + said)
code, out = one.run("check")
check("everything on the drive reads back", code == 0 and "whole" in out, out)

# ── a drive that is gone, and its folder stays ──────────────────────────────
flag("elsewhere")
code, out = one.run()
flag("elsewhere", False)
check("restic was content, but the drive had gone: not called a backup", code == 1 and "the drive went away" in out, out)
(DISKS / STICK).write_text("")

# ── something else is at work on it: that is no damage ──────────────────────
repo = next(on_drive(STICK).glob("*/*/config")).parent
(W / "busy").write_bytes(os.urandom(30_000_000))
other = subprocess.Popen([RESTIC, "-r", str(repo), "--password-file", "/dev/stdin", "--limit-upload", "1500", "-q", "--host", "somebody", "backup", str(W / "busy")], stdin=subprocess.PIPE, stderr=subprocess.DEVNULL, env=one.env)
other.stdin.write(phrase.encode())
other.stdin.close()
for _ in range(100):
    if list((repo / "locks").iterdir()):
        break
    time.sleep(0.1)
code, out = one.run()
code2, out2 = one.run("check")
result = json.loads(one.state.read_text())["result"]
other.send_signal(signal.SIGINT)
other.wait()
check("another one at work: said, and not called damage", code == 1 and code2 == 1 and "at work" in out and "at work" in out2 and result == "busy", out + out2)
one.state.write_text(json.dumps(json.loads(one.state.read_text()) | {"result": "ok", "tidying": True}))
calls()
code, out = one.run()
said = calls()
check("making room broke off: looked over the next time, once", code == 0 and " check\n" in said and "tidying" not in one.state.read_text(), out + said)

# ── a full drive ────────────────────────────────────────────────────────────
flag("full")
calls()
code, out = one.run()
said = calls()
flag("full", False)
check("full: older ones make room, it tries again, and says so", code == 1 and 'the drive "My Stick" is full' in out and "--max-repack-size 0" in said and said.count(" backup --json") == 2, out + said)
check("status says it", "is full" in one.run("status")[1])
code, out = one.run()
check("and the next is well again", code == 0, out)

# ── by itself ───────────────────────────────────────────────────────────────
calls()
code, out = one.run("--by-itself")
check("once a day is enough", code == 0 and calls() == "", out)
one.age(2)
pull(STICK)
code, out = one.run("--by-itself")
check("without the drive: no program is started, nothing is said", code == 0 and out == "" and calls() == "" and not (W / "notices").exists(), out)
one.age(20)
one.run("--by-itself")
one.run("--by-itself")
notices = (W / "notices").read_text()
check("after two weeks it is said, once", notices.count("days old") == 1 and "My Stick" in notices, notices)
plug(STICK, mounted=False)
code, out = one.run("--by-itself")
said = calls()
check("plugged in and not open: opened, backed up, closed", code == 0 and "Backed up" in out and "udisksctl mount" in said and said.rstrip().endswith("udisksctl unmount") and not (MEDIA / "My Stick").exists(), out + said)
check("and it says that the drive can go", "You can pull" in (W / "notices").read_text())
one.age(2)
flag("keyring-closed")
code, out = one.run("--by-itself")
check("a closed keyring: said, and the drive closed again", code == 0 and "keyring" in out and not (MEDIA / "My Stick").exists(), out)
code, out = one.run(say=phrase + "\n")
flag("keyring-closed", False)
check("by hand, with the phrase", code == 0 and "You can pull the drive out" in out, out)
plugged = one.run("status")[1]
check("status", "My Stick (here)" in plugged and "Since" not in plugged, plugged)
with open(str(one.state) + ".lock", "w") as lock:
    import fcntl

    fcntl.flock(lock, fcntl.LOCK_EX)
    code, out = one.run()
    check("two at a time: the second leaves it be", code == 1 and "at work already" in out, out)

# ── the drive was wiped ─────────────────────────────────────────────────────
kept = SHELF / STICK / "Tlonix backup"
kept.rename(W / "taken away")
code, out = one.run()
check("the backup is gone from the drive: said, and nothing is made there", code == 1 and "not on the drive" in out and not list((SHELF / STICK).iterdir()), out)
(W / "taken away").rename(kept)

# ── the disaster ────────────────────────────────────────────────────────────
# Computer one is lost. Two is new; its person has another name, the drive is
# in their hand and the phrase on a paper.
want = tree(h, leave=[".cache", ".local/share/Trash", ".local/share/containers", ".local/share/Steam/steamapps/common", ".local/state/tlonix", ".config/tlonix", "code/app/node_modules", "code/app/target/debug"])
want.pop("odd", None), want.pop(".local/share/Steam/steamapps", None)
wrong = " ".join(reversed(phrase.split()))
code, out = two.run("restore", "--all", "--yes", say=wrong + "\n")
check("the wrong phrase opens nothing", code == 1 and "does not open" in out and not list(two.home.iterdir()), out)
code, out = two.run("restore", "--all", "--yes", say=phrase.replace(phrase.split()[2], "zzzz", 1) + "\n")
check("a misspelt word is named", code == 1 and "Word 3 is not one of the words" in out, out)
code, out = two.run("restore", "--all", *phrase.split())
check("a phrase on the command line is refused", code == 1 and "one file or folder at a time" in out, out)
code, out = two.run("restore", "--all", say=phrase + "\n")
check("nothing comes back without a yes", code == 1 and bare(two), out)
code, out = two.run("restore", "--all", "--yes", say=phrase + "\n")
got = tree(two.home, leave=[".cache", ".local/state/tlonix"])
differ = {k for k in want.keys() | got.keys() if want.get(k) != got.get(k)} - {"odd", ".local/share/Steam/steamapps", ".local/state", ".config/tlonix", "code/app/target"}
check("with the drive and the phrase: the home folder is back, every file, right and date", code == 0 and not differ and len(got) > 20, out + "\ndiffers: " + str(sorted(differ)[:20]))
check("two names of one file are one file", os.path.samefile(two.home / "twin", two.home / "other twin"))
check("the old computer's description is spoken of", f"tlonix backup restore {one.flake} --to FOLDER" in out, out)
code, out = two.run("restore", str(one.flake), "--to", str(W / "two/description"), say=phrase + "\n")
check("and can be had", code == 0 and (W / "two/description/nixos/flake.nix").exists(), out)
check("nothing is left lying about there", not list(two.home.glob(".tlonix-restore-*")))
check("the new computer does not take itself for the old one", not two.conf.exists())
code, out = two.run("restore", "--all", "--to", str(W / "two/apart"), "--yes", say=phrase + "\n")
check("all of it, to a folder of its own", code == 0 and (W / "two/apart/letter.txt").exists(), out)
r = subprocess.run([RESTIC, "-r", str(next(kept.glob("*/config")).parent), "restore", "latest", "--target", str(W / "plain"), "--password-file", "/dev/stdin", "-q"], input=phrase, text=True, capture_output=True, env=one.env)
check("and with restic alone, as the drive's own page says", r.returncode == 0 and (W / f"plain{h}/letter.txt").exists() and (W / f"plain{one.flake}/flake.nix").exists(), r.stderr)

# ── over a home that has files of its own ───────────────────────────────────
three = Computer("three", "carol")
outside = W / "three/outside"
outside.mkdir()
(outside / "theirs").write_text("outside\n")
(outside / "local/share").mkdir(parents=True)


def settle(computer):
    c = computer.home
    (c / ".config").mkdir()
    (c / ".config/kdeglobals").write_text("[General]\nmine=no\n")
    (c / "letter.txt").symlink_to(outside / "theirs")
    (c / "code").write_text("a file where there was a folder\n")
    (c / "film").mkdir()
    (c / "film/new.txt").write_text("new\n")
    (c / "own.txt").write_text("own\n")
    (c / "Bilder").mkdir(mode=0o700)
    (c / ".local").symlink_to(outside / "local")


settle(three)
mine = tree(three.home)
code, out = three.run("restore", "--all", "--yes", say=phrase + "\n")
now = tree(three.home)
check("what is here stays, unless it is said otherwise", code == 0 and all(now.get(k) == v for k, v in mine.items() if v[0] != "folder") and "stayed" in out, out)
check("nor does a folder open to others", stat.S_IMODE((three.home / "Bilder").stat().st_mode) == 0o700 and (three.home / "Bilder/Ein schöner Tag.txt").exists())
check("through a link nothing is written", (outside / "theirs").read_text() == "outside\n" and not list((outside / "local/share").iterdir()))
check("what was missing came", (three.home / "photo.raw").stat().st_size == 3_000_000)
check("a folder where there is a file stands beside it", any(f.name.startswith("code (") and (f / "app/main.rs").exists() for f in three.home.iterdir()), list(three.home.iterdir()))

four = Computer("four", "dora")
settle(four)
(four.home / ".config/kdeglobals").chmod(0o600)
code, out = four.talk(["restore", "--all"], [(r"\n\n> ", phrase), (r"Bring it back\? \[y/N\] ", "y"), (r"Which\?.*?: ", "2")])
aside = list(four.home.glob("Before the restore*"))
check("the backup's, when that is chosen", code == 0 and "mine=yes" in (four.home / ".config/kdeglobals").read_text() and (four.home / "code/app/main.rs").exists() and (four.home / "film").is_file(), out)
check("and what was here is kept", len(aside) == 1 and "mine=no" in (aside[0] / ".config/kdeglobals").read_text() and (aside[0] / "code").is_file() and (aside[0] / "film/new.txt").exists() and (aside[0] / "letter.txt").is_symlink(), out)
check("what the backup does not have is not touched", (four.home / "own.txt").read_text() == "own\n" and (outside / "theirs").read_text() == "outside\n")
check("the phrase that was typed is gone from the terminal", phrase not in PAGE.sub("", out), out)

# ── it could not all be put in place, and is tried again later ──────────────
seven = Computer("seven", "gina")
(seven.home / "odd").mkdir(mode=0o555)
code, out = seven.run("restore", "--all", "--yes", say=phrase + "\n")
check("a folder that takes nothing: said, and where all of it is", code == 1 and ".tlonix-restore-" in out, out)
with (seven.home / "photo.raw").open("r+b") as f:
    f.write(b"worked on since")
(seven.home / "twin").chmod(0o600)
(seven.home / "odd").chmod(0o755)
code, out = seven.run("restore", "--all", "--yes", say=phrase + "\n")
check("the same command again: what was worked on since stays", code == 0 and (seven.home / "photo.raw").read_bytes().startswith(b"worked on since") and stat.S_IMODE((seven.home / "twin").stat().st_mode) == 0o600 and (seven.home / "odd/-n").exists(), out)

# ── the drive is failing, and the computer is gone ──────────────────────────
# Pieces of the film cannot be read back. The rest must come all the same.
packs = {f: f.read_bytes() for f in kept.glob("*/data/*/*") if f.stat().st_size > 10_000_000}
eight = Computer("eight", "hana")
for f, whole in packs.items():
    f.chmod(0o600)
    f.write_bytes(whole[:5_000_000] + bytes(1000) + whole[5_001_000:])
code, out = eight.run("restore", "--all", "--yes", say=phrase + "\n")
half = list(eight.home.glob("Not whole (*"))
check("a drive that fails: all the rest comes back, and it does not say that all is well", code == 1 and "did not give these back whole:\n  film" in out and (eight.home / "photo.raw").read_bytes() == (h / "photo.raw").read_bytes() and (eight.home / "code/app/main.rs").exists(), out)
check("what is not whole does not stand in its place", not (eight.home / "film").exists() and len(half) == 1 and (half[0] / "film").exists(), out)
code, out = eight.run("restore", "film", say=phrase + "\n")
check("the same for one file", code == 1 and "did not come over" in out and not (eight.home / "film").exists(), out)
for f, whole in packs.items():
    f.write_bytes(whole)

# ── the drive is pulled out while it comes back ─────────────────────────────
five = Computer("five", "eve")
(five.home / "own.txt").write_text("own\n")
move(SHELF / STICK, MEDIA / "My Stick")
flag("slow")


def pull_when_it_reads():
    for _ in range(600):
        time.sleep(0.1)
        if any(f.is_file() for s in five.home.glob(".tlonix-restore-*") for f in s.rglob("*")):
            break
    time.sleep(1)
    pull(STICK)


puller = threading.Thread(target=pull_when_it_reads)
puller.start()
code, out = five.run("restore", "--all", "--yes", say=phrase + "\n")
puller.join()
flag("slow", False)
check("pulled out while it comes back: the home folder is as it was", code == 1 and [f.name for f in five.home.iterdir() if not f.name.startswith((".tlonix-restore", ".cache"))] == ["own.txt"], out)
plug(STICK)
code, out = five.run("restore", "--all", "--yes", say=phrase + "\n")
check("and the same command goes on, to the end", code == 0 and not list(five.home.glob(".tlonix-restore-*")), out)
# (restic leaves a file of the right size and date with holes in it.)
check("a file that came over in part is made whole", (five.home / "film").read_bytes() == (h / "film").read_bytes())

# ── two computers on one drive ──────────────────────────────────────────────
code, out, phrase2 = set_up(two, more=[(r"Which\?.*?: ", "2")])
check("a second computer, beside the first", code == 0 and phrase2 and phrase2 != phrase and len(list((MEDIA / "My Stick/Tlonix backup").glob("*/config"))) == 2, out)
seen = len(re.findall(r"^[0-9a-f]{8}  ", two.run("list")[1], re.M))
check("each sees its own", seen == 1 and len(re.findall(r"^[0-9a-f]{8}  ", one.run("list")[1], re.M)) > 1)
code, out = five.run("restore", "letter.txt", "--to", str(W / "five/out"), say=phrase2 + "\n")
check("the phrase finds the one it opens", code == 0, out)

code, out = five.talk(["setup"], [(r"Which drive\?.*?: ", "1"), (r"Which\?.*?: ", "1"), (r"\n\n> ", phrase), (r"Back up now\? \[y/N\] ", "y")])
check("a new computer goes on with the old one's backup", code == 0 and len(list((MEDIA / "My Stick/Tlonix backup").glob("*/config"))) == 2, out)
listed = five.run("list")[1]
check("and the two are told apart", "this computer" in listed and json.loads(one.conf.read_text())["me"] in listed, listed)
(five.home / "letter.txt").unlink()
(five.home / "letter.txt").write_text("five's\n")
five.run()
code, out = one.run("restore", "letter.txt", "--to", str(W / "one/again"))
check("each gets its own newest", code == 0 and (W / "one/again/letter.txt").read_text() == "a newer letter\n", out)
code, out = two.run("restore", "--all", "--to", str(W / "two/which"), "--yes", say="")
check("a computer that is set up takes its own", code == 0, out)
code, out = two.run("restore", "photo.raw", "--other", "--to", str(W / "two/other"), say=phrase + "\n")
check("or another one's, with that one's phrase", code == 0 and (W / "two/other/photo.raw").read_bytes() == (h / "photo.raw").read_bytes(), out)
six = Computer("six", "fred")
code, out = six.run("restore", "--all", "--yes", say=phrase + "\n")
check("a new one is asked which, and does not guess", code == 1 and "More than one computer" in out and bare(six), out)

# Tidying one leaves the other's alone.
ones = len([l for l in one.run("list")[1].splitlines() if "this computer" in l])
s = json.loads(five.state.read_text())
five.state.write_text(json.dumps(s | {"tidied": 0}))
calls()
code, out = five.run()
said = calls()
check("once a week older ones make room", code == 0 and " forget " in said and "--read-data-subset" in said, out + said)
left = [l for l in one.run("list")[1].splitlines() if "this computer" in l]
check("and another computer's are left alone", len(left) == ones, left)

# ── the rest ────────────────────────────────────────────────────────────────
code, out = one.run("phrase", *phrase.split())
check("the phrase is not taken from the command line", code == 1 and "never written on the command line" in out, out)
code, out = one.run("phrase")
check("nor shown into a pipe", code == 1 and phrase.split()[0] not in out, out)
code, out = one.talk(["phrase"], [(r"Enter closes this page\. ", "")])
check("it is shown again in a terminal, and gone afterwards", code == 0 and phrase_on(out) == phrase and not phrase_on(PAGE.sub("", out)), out)
code, out = one.run("off")
check("off asks first", code == 1 and one.conf.exists(), out)
code, out = one.run("off", "--yes")
check("off: forgotten here, still on the drive", code == 0 and not one.conf.exists() and phrase not in (h.parent / "keyring.json").read_text() and len(list((MEDIA / "My Stick/Tlonix backup").glob("*/config"))) == 2, out)
code, out = one.run("nonsense")
check("an unknown word", code == 1 and "unknown 'nonsense'" in out, out)
check("nothing of a run stays in the temporary folder", not [f for f in W.glob("tmp.*")], list(W.glob("tmp.*")))

for d in W.rglob("*"):
    if d.is_dir() and not d.is_symlink():
        d.chmod(0o755)
shutil.rmtree(W)
print(f"{failed} failed" if failed else "all of it holds")
sys.exit(1 if failed else 0)
