import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// GitHub's default shell has no pipefail: of "nix build … | xargs cat" it sees
// only the last command, and a failed check is green. That hid a broken
// `tlonix try` for two days.

const FOLDER = join(__dirname, "..", ".github", "workflows");

/** The steps of a workflow that pipe one command into another without pipefail. */
function unsafe(text: string): string[] {
  if (/^defaults:\n {2}run:\n {4}shell: (bash|pwsh)$/m.test(text)) return [];
  const lines = text.split("\n");
  const found: string[] = [];
  lines.forEach((line, at) => {
    const [, indent, first] = /^(\s*)(?:- )?run: (.*)$/.exec(line) ?? [];
    if (indent === undefined || first === undefined) return;
    const inside = [first];
    for (const next of lines.slice(at + 1)) {
      if (next.trim() && next.search(/\S/) <= indent.length) break;
      inside.push(next);
    }
    const script = inside.filter((l) => !/^\s*#/.test(l) && !/^[|>][-+]?$/.test(l)).join("\n");
    if (/[^|]\|(?!\|)/.test(script) && !script.includes("pipefail"))
      found.push(inside.join(" ").trim().slice(0, 80));
  });
  return found;
}

describe("a failed check is never green", () => {
  it("knows the mistake when it sees it", () => {
    expect(unsafe("      - run: nix build .#x | xargs cat")).toHaveLength(1);
    expect(
      unsafe("        run: |\n          nix build .#x | xargs cat\n      - name: next"),
    ).toHaveLength(1);
    expect(unsafe("        run: |\n          set -euo pipefail\n          a | b")).toEqual([]);
    expect(unsafe("        run: |\n          a || b")).toEqual([]);
  });

  // try.yml runs on Windows, in PowerShell.
  for (const file of readdirSync(FOLDER).filter((f) => f.endsWith(".yml") && f !== "try.yml")) {
    it(file, () => expect(unsafe(readFileSync(join(FOLDER, file), "utf8"))).toEqual([]));
  }
});
