import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const script = join(__dirname, "carried.sh");
const grokBot = "distro/pkgs/debs/grok-bot.json";
const versions = ["distro/pkgs/claude-code/manifest.json", grokBot, "music/nix/player.json"];

// A folder in the place of GitHub, and a `gh` that writes down what it is asked.
let dir: string;
let copies: number;
const env = () => ({
  ...process.env,
  PATH: `${dir}:${process.env.PATH}`,
  DIR: dir,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
});
const git = (at: string, ...args: string[]) =>
  execFileSync("git", ["-C", at, "-c", "user.name=A", "-c", "user.email=a@localhost", ...args], {
    encoding: "utf8",
    env: env(),
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
const at = (branch: string) => git(join(dir, "hub"), "rev-parse", branch);
const asked = () => readFileSync(join(dir, "asked"), "utf8").trim().split("\n").filter(Boolean);
const lastRun = (run: string) => writeFileSync(join(dir, "run"), run);

function copy(...how: string[]) {
  const to = join(dir, `copy${++copies}`);
  git(dir, "clone", "-q", ...how, `file://${dir}/hub`, to);
  return to;
}
function write(to: string, file: string, text: string) {
  mkdirSync(dirname(join(to, file)), { recursive: true });
  writeFileSync(join(to, file), text);
}
/** Somebody's change, straight on a branch. */
function change(branch: string, ...files: string[]) {
  const to = copy();
  for (const file of files) write(to, file, `${copies}`);
  git(to, "add", ".");
  git(to, "commit", "-q", "-m", "a change");
  git(to, "push", "-q", "origin", `HEAD:refs/heads/${branch}`);
}
function run(to: string, ...args: string[]) {
  const { status, stdout } = spawnSync("bash", [script, ...args], {
    cwd: to,
    encoding: "utf8",
    env: env(),
  });
  return { status, said: stdout };
}
/** The robot, as on GitHub: a copy of main without its past, and a new version. */
function handIn(version: string) {
  const to = copy("--depth", "1");
  write(to, grokBot, version);
  return run(to, "hand-in", `grok-bot ${version}`);
}
const land = () => run(copy("--branch", "carried"), "land");

const start = "workflow run checks.yml --ref carried -f what=distro";

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "carried-"));
  copies = 0;
  writeFileSync(join(dir, "asked"), "");
  lastRun("");
  writeFileSync(
    join(dir, "gh"),
    `#!/bin/sh\nif [ "$1 $2" = "run list" ]; then cat "$DIR/run"; else echo "$*" >>"$DIR/asked"; fi\n`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  git(dir, "init", "-q", "--bare", "-b", "main", "hub");
  change("main", "flake.nix", ...versions);
  git(join(dir, "hub"), "branch", "stable", "main");
});

// Every step is a real copy of a real repository; a busy machine takes its time.
describe("the newest apps on their way to main", { timeout: 60_000 }, () => {
  it("hands them in beside main, which takes the very commit that passed", () => {
    const before = at("main");
    expect(handIn("2").status).toBe(0);
    expect(asked()).toEqual([start]);
    expect(at("main")).toBe(before);
    expect(at("carried^")).toBe(before);
    expect(git(join(dir, "hub"), "diff", "--name-only", "main", "carried")).toBe(grokBot);

    expect(land().status).toBe(0);
    expect(at("main")).toBe(at("carried"));
    expect(at("stable")).toBe(at("carried"));
  });

  it("hands in the same only once, and tries what failed three times", () => {
    handIn("2");
    const handed = at("carried");
    lastRun("7 1 running");
    expect(handIn("2").status).toBe(0);
    expect(asked()).toEqual([start]);

    lastRun("7 2 failure");
    expect(handIn("2").status).toBe(0);
    expect(asked()).toEqual([start, "run rerun 7 --failed"]);

    lastRun("7 3 failure");
    const last = handIn("2");
    expect(last.status).toBe(1);
    expect(last.said).toContain("::error::");
    expect(asked()).toHaveLength(2);
    expect(at("carried")).toBe(handed);

    // Something new is a new try.
    expect(handIn("3").status).toBe(0);
    expect(asked()).toEqual([start, "run rerun 7 --failed", start]);
    expect(at("carried")).not.toBe(handed);
  });

  it("starts the checks that never began", () => {
    handIn("2");
    handIn("2");
    expect(asked()).toEqual([start, start]);
  });

  it("waits for the next look when main has moved on", () => {
    handIn("2");
    change("main", "flake.nix");
    const [main, stable] = [at("main"), at("stable")];
    const late = land();
    expect(late.status).toBe(0);
    expect(late.said).toContain("::warning::");
    expect([at("main"), at("stable")]).toEqual([main, stable]);

    lastRun("7 1 success");
    expect(handIn("2").status).toBe(0);
    expect(at("carried^")).toBe(main);
    expect(land().status).toBe(0);
    expect(at("main")).toBe(at("carried"));
  });

  it("lets nothing through but versions", () => {
    const before = at("main");
    change("carried", "flake.nix", grokBot);
    const { status, said } = land();
    expect(status).toBe(1);
    expect(said).toContain("flake.nix");
    expect(at("main")).toBe(before);
  });
});
