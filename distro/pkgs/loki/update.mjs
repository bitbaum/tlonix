#!/usr/bin/env node
// Moves the Loki agent Tlonix carries to a commit of Loki (default: its
// newest). A release tag is loki-desktop-v<version>; the earlier tags were
// fleet-runner-v<version>. Needs git and nix; writes source.json beside
// this file.
//
//   node distro/pkgs/loki/update.mjs [commit|loki-desktop-v<version>]
//   nix build .#loki-agent -L        # then: does it build and start?
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const file = new URL("source.json", import.meta.url);
const { sparseCheckout } = JSON.parse(readFileSync(file, "utf8"));
const dir = mkdtempSync(join(tmpdir(), "loki-source-"));
const git = (...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();

try {
  // Only the folders the agent is made of, as Nix will fetch them.
  git("init", "--quiet");
  git("remote", "add", "origin", "https://github.com/bitbaum/loki");
  git("sparse-checkout", "set", "--cone", ...sparseCheckout);
  const asked = process.argv[2] ?? "main";
  // A version alone means that release's tag.
  const ref = /^\d+\.\d+\.\d+$/.test(asked) ? `loki-desktop-v${asked}` : asked;
  git("fetch", "--quiet", "--depth=1", "--filter=blob:none", "origin", ref);
  git("checkout", "--quiet", "FETCH_HEAD");
  const rev = git("rev-parse", "HEAD");
  rmSync(join(dir, ".git"), { recursive: true });

  // The versions and checksums of its packages are the ones in Loki's own lock.
  const lock = readFileSync(join(dir, "pnpm-lock.yaml"), "utf8");
  const find = (what, pattern) => {
    const found = lock.match(new RegExp(pattern, "m"));
    if (!found) throw new Error(`pnpm-lock.yaml names no ${what}`);
    return found[1];
  };
  const direct = (name) =>
    find(name, `^      '?${name}'?:\\n        specifier: .*\\n        version: ([^\\s(]+)`);
  const entry = (name, version) => [
    name,
    {
      version,
      hash: find(`${name}@${version}`, `^  '?${name}@${version}'?:\\n    resolution: \\{integrity: ([^},]+)`),
    },
  ];
  const pty = direct("node-pty");
  const esbuild = direct("esbuild");
  const packages = Object.fromEntries([
    entry("@bitbaum/ai-kit", direct("@bitbaum/ai-kit")),
    entry("date-fns", direct("date-fns")),
    entry("zod", direct("zod")),
    entry("node-pty", pty),
    entry("node-addon-api", find("node-addon-api", `^  node-pty@${pty}:\\n    dependencies:\\n      node-addon-api: (\\S+)`)),
    entry("esbuild", esbuild),
    entry("@esbuild/linux-x64", esbuild),
    entry("@esbuild/linux-arm64", esbuild),
  ]);

  const { version } = JSON.parse(readFileSync(join(dir, "desktop/package.json"), "utf8"));
  const hash = execFileSync("nix", ["--extra-experimental-features", "nix-command", "hash", "path", dir], {
    encoding: "utf8",
  }).trim();
  const prefetch = JSON.parse(
    execFileSync(
      "nix",
      [
        "--extra-experimental-features",
        "nix-command flakes",
        "flake",
        "prefetch",
        "--json",
        `github:bitbaum/loki/${rev}`,
      ],
      { encoding: "utf8" },
    ),
  );
  const desktopHash = prefetch.hash;
  writeFileSync(
    file,
    `${JSON.stringify({ version, rev, hash, desktopHash, sparseCheckout, packages }, null, 2)}\n`,
  );
  console.log(`Loki agent ${version} at ${rev}`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
