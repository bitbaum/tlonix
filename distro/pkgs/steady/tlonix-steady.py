"""tlonix-steady: the computer's own notes about when it struggled.

A log written the usual way is lost when a frozen computer is switched off by
its button. These notes are written to the disk at once, so the next start can
say what happened in the last minutes. They stay on this computer.

  tlonix-steady record   the service: a line a minute, every ten seconds when
                         the desktop has to wait
  tlonix-steady report   what was noticed, newest first (--json for programs)
"""

import argparse
import contextlib
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import time

HOME = pathlib.Path(os.environ.get("TLONIX_STEADY", "/var/lib/tlonix/steady"))
CGROUPS = pathlib.Path("/sys/fs/cgroup")
EVERY = float(os.environ.get("TLONIX_STEADY_EVERY", "10"))
QUIET = 60  # seconds between two lines when all is well
WAITS = 30.0  # per cent of ten seconds in which the desktop had to wait
KEEP_REPORTS = 50
KEEP_BYTES = 1_000_000


def read(path):
    try:
        return pathlib.Path(path).read_text()
    except OSError:
        return ""


def pressure(path, kind="some"):
    found = re.search(rf"^{kind} avg10=([\d.]+)", read(path), re.M)
    return float(found[1]) if found else 0.0


def desktop_waits():
    """How long the desktop itself (not the programs in it) had to wait."""
    slices = CGROUPS.glob("user.slice/user-*.slice/user@*.service/session.slice")
    worst = {"cpu": 0.0, "memory": 0.0, "io": 0.0}
    for one in slices:
        for what in worst:
            worst[what] = max(worst[what], pressure(one / f"{what}.pressure"))
    return worst


def units():
    """Every service and app: processor time used so far, and memory now."""
    found = {}
    for top in ("system.slice", "user.slice"):
        for folder, _, _ in os.walk(CGROUPS / top):
            name = os.path.basename(folder)
            if not name.endswith((".service", ".scope")) or name.startswith("user@"):
                continue
            used = re.search(r"^usage_usec (\d+)", read(f"{folder}/cpu.stat"), re.M)
            memory = read(f"{folder}/memory.current").strip()
            found[folder] = (name, int(used[1]) if used else 0, int(memory or 0))
    return found


def busiest(before, after, seconds):
    rows = []
    for folder, (name, used, memory) in after.items():
        cores = (used - before[folder][1]) / 1e6 / seconds if folder in before else 0
        rows.append({"name": name, "cores": round(cores, 1), "mb": memory // 2**20})
    by_cpu = sorted(rows, key=lambda r: -r["cores"])[:4]
    by_memory = sorted(rows, key=lambda r: -r["mb"])[:3]
    return by_cpu + [r for r in by_memory if r not in by_cpu]


def memory_free():
    found = re.search(r"^MemAvailable:\s+(\d+)", read("/proc/meminfo"), re.M)
    return int(found[1]) // 1024 if found else 0


def to_disk(path, text, mode):
    # A whole file appears whole or not at all, also when the power goes.
    into = path if mode == "a" else path.with_suffix(".new")
    with open(into, mode) as file:
        file.write(text)
        file.flush()
        os.fsync(file.fileno())
    if into != path:
        into.replace(path)


def lines_of(boot):
    lines = []
    for path in (HOME / "notes.1", HOME / "notes"):
        for line in read(path).splitlines():
            try:
                one = json.loads(line)
            except ValueError:
                continue  # the line being written when the power went
            if one.get("boot") == boot:
                lines.append(one)
    return lines


def last_spell(lines):
    """The slow lines at the very end. After a calm one (a minute without
    waiting) nothing earlier can have stopped the computer."""
    calm = [n for n, one in enumerate(lines) if not one["slow"]]
    return lines[calm[-1] + 1:] if calm else lines


def judge(slow):
    """The likeliest cause, only as far as the notes carry it."""
    if not slow:
        return "unknown", []
    worst = {what: sum(one["waits"][what] for one in slow) for what in ("cpu", "memory", "io")}
    # A computer short of memory reads from its disk all the time, so memory
    # is named first when it is a real part of the waiting.
    if worst["memory"] > 0.3 * max(worst.values()):
        cause = "memory"
    else:
        cause = "processor" if worst["cpu"] >= worst["io"] else "disk"
    field = "mb" if cause == "memory" else "cores"
    total = {}
    for one in slow:
        for unit in one["top"]:
            total[unit["name"]] = max(total.get(unit["name"], 0), unit[field])
    names = sorted((n for n in total if total[n] > 0), key=lambda n: -total[n])
    return cause, names[:3]


def write_report(kind, at, slow, **more):
    cause, names = judge(slow)
    folder = HOME / "reports"
    folder.mkdir(exist_ok=True)
    report = {"kind": kind, "at": at, "cause": cause, "busiest": names, **more}
    to_disk(folder / f"{at}-{kind}.json", json.dumps(report) + "\n", "w")
    for old in sorted(folder.glob("*.json"))[:-KEEP_REPORTS]:
        old.unlink()


def button_pressed(boot, last):
    """Whether someone pressed the power button in the last minutes."""
    try:
        said = subprocess.run(
            ["journalctl", "-b", boot.replace("-", ""), "-t", "systemd-logind", "-o", "short-unix", "--no-pager", "-n", "200"],
            capture_output=True, text=True, timeout=30,
        ).stdout
    except (OSError, subprocess.TimeoutExpired):
        return False
    pressed = [float(l.split()[0]) for l in said.splitlines() if "Power key pressed" in l]
    return any(at > last - 180 for at in pressed)


def closings():
    """Follows systemd-oomd, which closes a program without a word to anyone.
    Gives a function: the units it closed since it was last asked."""
    try:
        log = subprocess.Popen(
            ["journalctl", "-f", "-n", "0", "-o", "cat", "-u", "systemd-oomd"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
    except OSError:
        return lambda: []
    os.set_blocking(log.stdout.fileno(), False)
    rest = b""

    def since():
        nonlocal rest
        with contextlib.suppress(OSError):
            rest += log.stdout.read() or b""
        *lines, rest = rest.split(b"\n")
        found = [re.match(r"Marked (\S+) for killing", line.decode(errors="replace")) for line in lines]
        return [os.path.basename(one[1]) for one in found if one]
    return since


def write_down(line):
    notes = HOME / "notes"
    # A full disk costs this line, not all that come after it.
    with contextlib.suppress(OSError):
        if notes.exists() and notes.stat().st_size > KEEP_BYTES:
            notes.replace(HOME / "notes.1")
        # A line the power button cut short has no end: this one starts anew.
        whole = read(notes)[-1:] in ("", "\n")
        to_disk(notes, ("" if whole else "\n") + json.dumps(line) + "\n", "a")


def look_back(boot):
    """At the start: did the last session end without a goodbye?"""
    before = read(HOME / "running").strip()
    if not before or before == boot:
        return
    lines = lines_of(before)
    last = lines[-1]["at"] if lines else int(time.time())
    write_report("stopped", last, last_spell(lines),
                 back=int(time.time()), button=button_pressed(before, last))


def record():
    HOME.mkdir(parents=True, exist_ok=True)
    boot = read("/proc/sys/kernel/random/boot_id").strip()
    look_back(boot)
    to_disk(HOME / "running", boot, "w")

    def goodbye(*_):
        (HOME / "running").unlink(missing_ok=True)
        sys.exit(0)

    signal.signal(signal.SIGTERM, goodbye)
    before, when, written = units(), time.monotonic(), 0.0
    spell, since, until = [], 0.0, 0.0
    closed = closings()
    while True:
        time.sleep(EVERY)
        # This clock stands still while the computer sleeps, and nobody sets it.
        now, waits = time.monotonic(), desktop_waits()
        slow = max(waits.values()) >= WAITS
        if slow or now - written >= QUIET:
            after = units()
            line = {"boot": boot, "at": int(time.time()), "slow": slow, "waits": waits,
                    "free_mb": memory_free(), "top": busiest(before, after, now - when)}
            before, when, written = after, now, now
            write_down(line)
            if slow:
                since, until = (since if spell else now), now
                spell.append(line)
        for unit in closed():
            with contextlib.suppress(OSError):
                write_report("closed", int(time.time()), [], cause="memory", busiest=[unit])
        if spell and not slow:
            # A minute of waiting is worth telling; a hiccup is not.
            if until - since >= 60:
                with contextlib.suppress(OSError):
                    write_report("slow", spell[-1]["at"], spell, seconds=round(until - since))
            spell = []


CAUSES = {
    "processor": "the processor was overloaded",
    "memory": "memory ran short",
    "disk": "the disk could not keep up",
    "unknown": "the notes show no overload before it",
}


def reports():
    """Newest first. One that was never finished is not a report."""
    for name in sorted(os.listdir(HOME / "reports"), reverse=True):
        if name.endswith(".json"):
            try:
                yield json.loads(read(HOME / "reports" / name))
            except ValueError:
                continue


def say(report):
    at = time.strftime("%d %b, %H:%M", time.localtime(report["at"]))
    if report["kind"] == "closed":
        return f"{at}  Memory ran short, so a program was closed: {report['busiest'][0]}."
    if report["kind"] == "stopped":
        what = "The computer stopped without shutting down"
        what += ", after the power button was pressed" if report.get("button") else ""
    else:
        what = f"The desktop had to wait for {max(1, round(report['seconds'] / 60))} min"
    busy = f" Busiest: {', '.join(report['busiest'])}." if report["busiest"] else ""
    return f"{at}  {what}: {CAUSES[report['cause']]}.{busy}"


def main():
    parser = argparse.ArgumentParser(prog="tlonix-steady", description="When this computer struggled, and why.")
    parser.add_argument("do", choices=["record", "report"], nargs="?", default="report")
    parser.add_argument("--json", action="store_true")
    asked = parser.parse_args()
    if asked.do == "record":
        return record()
    try:
        noticed = list(reports())
    except FileNotFoundError:
        noticed = []
    except PermissionError:
        sys.exit("Only an administrator of this computer can read these notes.")
    if asked.json:
        print(json.dumps(noticed))
    else:
        print("\n".join(map(say, noticed)) or "Nothing noticed: no freeze, and no stop without a shutdown.")


if __name__ == "__main__":
    main()
