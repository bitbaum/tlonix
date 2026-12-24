// This computer in a few plain facts, for the page "This computer": how full,
// how charged, what failed, and when it struggled. Read when the page opens;
// nothing is sent.
import { readdir, readFile, readlink, statfs } from "node:fs/promises";
import { join } from "node:path";
import { battery, run } from "./inspect.mjs";

// The service's own PATH need not hold the system's programs.
const SYSTEM = "/run/current-system";

/** What did not start, by name; null when it cannot be found out. */
const failed = (exec, args) => exec("systemctl", [...args, "--failed", "--no-legend", "--plain"]).then((s) => s.split("\n").map((l) => l.trim().split(/\s+/)[0]).filter(Boolean), () => null);

/** How many versions from before this one the start menu offers: it holds the newest `limit`. */
async function earlier(profiles, system, limit) {
  const all = (await readdir(profiles).catch(() => []))
    .flatMap((f) => /^system-(\d+)-link$/.exec(f)?.[1] ?? [])
    .map(Number)
    .sort((a, b) => b - a)
    .slice(0, limit > 0 ? limit : undefined);
  const now = await readlink(system).catch(() => null);
  for (const [i, n] of all.entries()) if (now && (await readlink(join(profiles, `system-${n}-link`)).catch(() => "")) === now) return all.length - 1 - i;
  return all.length;
}

export async function computer({ exec = run, meminfo = "/proc/meminfo", profiles = "/nix/var/nix/profiles", system = SYSTEM, limit = Number(process.env.TLONIX_GUIDE_VERSIONS) || 0 } = {}) {
  const [mem, disk, bat, version, theirs, own, before, struggles] = await Promise.all([
    readFile(meminfo, "utf8").catch(() => ""),
    statfs("/").catch(() => null),
    battery().catch(() => []),
    readFile(join(system, "nixos-version"), "utf8").then((s) => s.trim().split(".").slice(0, 3).join("."), () => null),
    failed(exec, []),
    failed(exec, ["--user"]),
    earlier(profiles, system, limit),
    // The notes of tlonix-steady, where this computer keeps them.
    exec(join(system, "sw/bin/tlonix-steady"), ["report", "--json"]).then((s) => JSON.parse(s).filter((r) => r.at < Date.now() / 1000 + 300).slice(0, 5)).catch(() => null),
  ]);
  const kb = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(mem)?.[1] || 0) * 1024;
  return {
    memory: { total: kb("MemTotal"), free: kb("MemAvailable") },
    disk: disk ? { total: disk.blocks * disk.bsize, free: disk.bavail * disk.bsize } : null,
    battery: bat[0] ? { percent: bat[0].percent, status: bat[0].status } : null,
    version,
    failed: theirs && own ? [...theirs, ...own].map((u) => u.replace(/\.service$/, "")) : null,
    earlier: before,
    struggles,
  };
}

const gb = (bytes) => `${(bytes / 1e9).toFixed(bytes < 1e10 ? 1 : 0)} GB`;

/** The same facts in words, for a model that is asked about them. The notes about freezes stay out. */
export function healthWords(c) {
  return [
    c.disk && `disk ${gb(c.disk.free)} free of ${gb(c.disk.total)}`,
    c.memory.total && `memory ${gb(c.memory.free)} free of ${gb(c.memory.total)}`,
    c.failed && (c.failed.length ? `did not start: ${c.failed.slice(0, 6).join(", ")}` : "everything started"),
  ]
    .filter(Boolean)
    .join("; ");
}
