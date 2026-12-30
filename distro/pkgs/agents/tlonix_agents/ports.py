"""What answers on this computer's ports: "port 3000 is already in use", by whom, and since when.

    tlonix ports                what your own programs answer on
    tlonix ports stop PORT      stop the one on it, after a yes

Read from /proc, so only the person's own programs are named. A program that
is there for a moment on a port the system picked for it (32768 and up) is left
out unless it answers other computers, or --all asks for everything.
"""

import os
import re
import signal
import socket
import sys
import time

from . import ask, helpers, virgil

PICKED = 32768  # from here on the system picks ports by itself
LISTENS = "0A"


def _open():
    """{inode: (port, whether other computers can reach it)} of what listens."""
    out = {}
    for name, family, size in (("tcp", socket.AF_INET, 8), ("tcp6", socket.AF_INET6, 32)):
        try:
            with open(f"/proc/net/{name}") as f:
                rows = [line.split() for line in f][1:]
        except OSError:
            continue
        for r in rows:
            if r[3] != LISTENS:
                continue
            host, port = r[1].split(":")
            raw = b"".join(bytes.fromhex(host[i : i + 8])[::-1] for i in range(0, size, 8))
            at = socket.inet_ntop(family, raw)
            out[r[9]] = (int(port, 16), not (at.startswith("127.") or at == "::1" or at.startswith("::ffff:127.")))
    return out


def _named(pid):
    argv = [a for a in helpers._proc(pid, "cmdline").decode("utf-8", "replace").split("\0") if a]
    argv = [re.sub(r"^/nix/store/[^/]+/(?:.*/)?", "", a) for a in argv]  # the name says enough
    # (A helper may read this: what looks like a password does not go along.)
    return ask.without_secrets(" ".join([os.path.basename(argv[0]), *argv[1:]]))[0][:120] if argv else helpers._proc(pid, "comm").decode("utf-8", "replace").strip()


def listing(everything=False):
    listens = _open()
    boot = next((int(line.split()[1]) for line in open("/proc/stat") if line.startswith("btime")), 0)
    tick = os.sysconf("SC_CLK_TCK")
    found = {}
    for pid in sorted(filter(str.isdigit, os.listdir("/proc")), key=int):
        try:
            if os.stat(f"/proc/{pid}").st_uid != os.getuid():
                continue
            fds = [os.readlink(f"/proc/{pid}/fd/{fd}") for fd in os.listdir(f"/proc/{pid}/fd")]
            where = os.readlink(f"/proc/{pid}/cwd")
            since = int(boot + int(helpers._proc(pid, "stat").rpartition(b")")[2].split()[19]) / tick)
        except (OSError, IndexError, ValueError):
            continue  # gone meanwhile, or not ours to look at
        for fd in fds:
            if not fd.startswith("socket:["):
                continue
            port, others = listens.get(fd[8:-1], (0, False))
            if not port or (port >= PICKED and not others and not everything):
                continue
            # A server and its children share one door: the first of them stands for all.
            row = found.setdefault((port, others), {"port": port, "command": _named(pid), "folder": where, "since": since, "othersCanReachIt": others, "pid": int(pid)})
            row["othersCanReachIt"] |= others
    rows = {}
    for (port, _), r in sorted(found.items()):
        if port in rows and rows[port]["pid"] == r["pid"]:
            rows[port]["othersCanReachIt"] |= r["othersCanReachIt"]
        else:
            rows.setdefault(port, r)
    return {"ports": list(rows.values())}


def _where(folder):
    return "your home folder" if folder == os.path.expanduser("~") else helpers._short(folder)


def show(found):
    for r in found["ports"]:
        yield f"  {r['port']:<6} {r['command'][:56]}"
        reach = "; other computers on the network can ask it too, unless the firewall is in the way" if r["othersCanReachIt"] else ""
        yield f"         in {_where(r['folder'])}, since {helpers.when(r['since'])}{reach}"
    if not found["ports"]:
        yield "None of your programs answers on a port now."


def stop(word, yes):
    port = int(word) if word.isdigit() else 0
    r = next((r for r in listing(True)["ports"] if r["port"] == port), None)
    if not r:
        raise virgil.Refused(f"None of your programs answers on port {word}. What does: tlonix ports")
    if not yes:
        print(virgil.plain(f"Port {port}: {r['command']}, in {_where(r['folder'])}, since {helpers.when(r['since'])}"))
        if not sys.stdin.isatty():
            raise virgil.Refused(f"Nothing was stopped. To stop it: tlonix ports stop {port} --yes")
        print("Stop it? [y/N] ", end="", flush=True)
        if sys.stdin.readline().strip().lower() not in ("y", "yes"):
            print("It goes on.")
            return 1
    try:
        os.kill(r["pid"], signal.SIGTERM)  # asked, never forced: it may have something to save
    except ProcessLookupError:
        pass
    for _ in range(50):
        if not any(q["port"] == port and q["pid"] == r["pid"] for q in listing(True)["ports"]):
            print(f"Stopped. Port {port} is free." if not any(q["port"] == port for q in listing(True)["ports"]) else f"Stopped, and something else answers on {port} now: tlonix ports")
            return 0
        time.sleep(0.1)
    raise virgil.Refused(f"It was asked to stop and still runs. By force: kill -9 {r['pid']}")
