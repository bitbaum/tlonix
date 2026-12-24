// This computer in a few plain facts, for the page "This computer": how full,
// how charged, what failed, and when it struggled. Read when the page opens;
// nothing is sent.
import { readdir, readFile, statfs } from "node:fs/promises";
import { battery, run } from "./inspect.mjs";

const lines = (s) => s.split("\n").filter((l) => l.trim()).length;
const count = (exec, args) => exec("systemctl", [...args, "--failed", "--no-legend", "--plain"]).then(lines, () => 0);

export async function computer({ exec = run, meminfo = "/proc/meminfo", profiles = "/nix/var/nix/profiles" } = {}) {
  const [mem, disk, bat, version, failed, failedOwn, earlier, struggles] = await Promise.all([
    readFile(meminfo, "utf8").catch(() => ""),
    statfs("/").catch(() => null),
    battery().catch(() => []),
    exec("nixos-version", []).then((s) => s.trim().split(" ")[0], () => null),
    count(exec, []),
    count(exec, ["--user"]),
    readdir(profiles).then((l) => l.filter((f) => /^system-\d+-link$/.test(f)).length, () => 0),
    // The notes of tlonix-steady, where this computer keeps them.
    exec("tlonix-steady", ["report", "--json"]).then((s) => JSON.parse(s).slice(0, 5), () => null),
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
