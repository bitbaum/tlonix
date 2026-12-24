import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(__dirname, "scope.sh");

function parts(...files: string[]) {
  const out = execFileSync("bash", [script, "paths"], {
    input: files.join("\n"),
    encoding: "utf8",
  });
  return out
    .trim()
    .split("\n")
    .filter((l) => l.endsWith("=true"))
    .map((l) => l.split("=")[0]);
}

describe("what a change needs checked", () => {
  it("runs only what the files touch", () => {
    expect(parts("site/log.html", "docs/install.md")).toEqual(["site", "deploy"]);
    expect(parts("guide/server/main.mjs")).toEqual(["distro", "guide"]);
    expect(parts("distro/tests/desktop.nix")).toEqual(["distro"]);
    // The site prints the system's options, so its tests read that file.
    expect(parts("distro/modules/tlonix.nix")).toEqual(["site", "distro", "image"]);
    expect(parts("distro/modules/other.nix")).toEqual(["distro", "image"]);
    expect(parts("site/js/music-mix.js")).toEqual(["site", "distro", "deploy"]);
    expect(parts("site/js/other.js", "lib/package.json.ts")).toEqual(["site", "deploy"]);
    expect(parts("try/page.html")).toEqual(["try"]);
    expect(parts("pnpm-lock.yaml")).toEqual(["site", "deploy", "audit"]);
  });
  it("runs everything when the checks themselves change", () => {
    expect(parts("flake.lock")).toEqual(["site", "distro", "guide", "image", "audit"]);
    expect(parts(".github/workflows/checks.yml")).toEqual([
      "site",
      "distro",
      "guide",
      "image",
      "audit",
    ]);
  });
});

/** GitHub's answers, by what is asked for. */
function tested(answers: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "scope-"));
  const cases = Object.entries(answers)
    .map(([ask, answer]) => `  *'${ask}'*) echo '${answer}';;`)
    .join("\n");
  writeFileSync(
    join(dir, "gh"),
    `#!/usr/bin/env bash\ncase "$2" in\n${cases}\n  *) exit 1;;\nesac\n`,
  );
  chmodSync(join(dir, "gh"), 0o755);
  return execFileSync("bash", [script, "tested", "o/r", "merge"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
  }).trim();
}

describe("whether a merge was tested as its pull request", () => {
  const whole = {
    "git/commits/merge": "tree1",
    "commits/merge/pulls": "head",
    "git/commits/head": "tree1",
    "runs?head_sha=head": "7",
    "runs/7/jobs": "1",
  };
  it("skips the long parts only for the very same tree and a whole run", () => {
    expect(tested(whole)).toBe("tested=true");
    expect(tested({ ...whole, "git/commits/head": "tree2" })).toBe("tested=false");
    // A draft's run is green, but its `complete` was skipped.
    expect(tested({ ...whole, "runs/7/jobs": "0" })).toBe("tested=false");
    expect(tested({ ...whole, "commits/merge/pulls": "" })).toBe("tested=false");
  });
  it("runs everything when GitHub does not answer", () => {
    expect(tested({})).toBe("tested=false");
  });
});
