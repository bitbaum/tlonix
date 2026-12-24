// This computer in a few plain facts, for the page "This computer": how full,
// how charged, what failed, and when it struggled. Read when the page opens;
// nothing is sent.
import { readdir, readFile, statfs } from "node:fs/promises";
import { join } from "node:path";
import { battery, run } from "./inspect.mjs";

// The service's own PATH need not hold the system's programs.
const SYSTEM = "/run/current-system";

const lines = (s) => s.split("\n").filter((l) => l.trim()).length;
const count = (exec, args) => exec("systemctl", [...args, "--failed", "--no-legend", "--plain"]).then(lines, () => 0);

export async function computer({ exec = run, meminfo = "/proc/meminfo", profiles = "/nix/var/nix/profiles", system = SYSTEM } = {}) {
  const [mem, disk, bat, version, failed, failedOwn, earlier, struggles] = await Promise.all([
    readFile(meminfo, "utf8").catch(() => ""),
    statfs("/").catch(() => null),
    battery().catch(() => []),
    readFile(join(system, "nixos-version"), "utf8").then((s) => s.trim().split(".").slice(0, 3).join("."), () => null),
    count(exec, []),
    count(exec, ["--user"]),
    readdir(profiles).then((l) => l.filter((f) => /^system-\d+-link$/.test(f)).length, () => 0),
    // The notes of tlonix-steady, where this computer keeps them.
    exec(join(system, "sw/bin/tlonix-steady"), ["report", "--json"]).then((s) => JSON.parse(s).slice(0, 5), () => null),
  ]);
  const kb = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(mem)?.[1] || 0) * 1024;
  return {
    memory: { total: kb("MemTotal"), free: kb("MemAvailable") },
    disk: disk ? { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize } : null,
    battery: bat[0] ? { percent: bat[0].percent, status: bat[0].status } : null,
    version,
    failed: failed + failedOwn,
    /** Versions of the whole system this computer can start into, this one included. */
    versions: earlier,
    struggles,
  };
}
