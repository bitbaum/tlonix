# What a desktop costs at rest, for the tests that boot a machine (desktop.nix;
# weight.nix can take it too): how busy the processors are over a while, the
# memory in use, and what the programs that draw the screen take of both.
# Read into a test script with builtins.readFile; nothing here is judged.


def weigh(machine, title, seconds=60, programs=("plasmashell", "kwin_wayland")):
    def stat():
        return [int(x) for x in machine.succeed("head -1 /proc/stat").split()[1:9]]

    def pid(name):
        return machine.succeed(f"pgrep -o -x {name} || true").strip()

    def ticks(p):
        # utime + stime, in hundredths of a second
        return int(machine.succeed(f"awk '{{print $14+$15}}' /proc/{p}/stat"))

    pids = {name: pid(name) for name in programs}
    pids = {name: p for name, p in pids.items() if p}
    before, own = stat(), {name: ticks(p) for name, p in pids.items()}
    machine.sleep(seconds)
    after = stat()
    delta = [b - a for a, b in zip(before, after)]
    busy = 100 * (sum(delta) - delta[3] - delta[4]) / max(1, sum(delta))
    cores = int(machine.succeed("nproc").strip())
    used = machine.succeed(
        "awk '/^MemTotal/ {t=$2} /^MemAvailable/ {a=$2} END {printf \"%d\", (t-a)/1024}' /proc/meminfo"
    ).strip()
    lines = [
        f"== {title} ==",
        f"processors busy over {seconds} s at rest: {busy:.1f} % of all {cores}",
        f"memory in use (total less available): {used} MB",
    ]
    for name, p in pids.items():
        share = (ticks(p) - own[name]) / seconds
        rss = int(machine.succeed(f"awk '/^VmRSS/ {{print $2}}' /proc/{p}/status")) // 1024
        lines.append(f"  {name}: {share:.1f} % of one core, {rss} MB")
    text = "\n".join(lines) + "\n"
    print(text)
    return text
