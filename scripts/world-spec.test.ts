import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// docs/worlds/SPEC.md marks each line as Today (with what proves it), Roadmap
// (with its line on the roadmap) or Intent. This keeps the marks honest as far
// as a program can: it does not know whether a sentence is true.
const spec = readFileSync("docs/worlds/SPEC.md", "utf8");
const { roadmap } = JSON.parse(readFileSync("site/data/claims.json", "utf8")) as {
  roadmap: Record<string, { state: string }>;
};
const ROAD = "https://tlonix.com/mission.html#";

const body = spec.slice(spec.indexOf("\n## 1."));
const lines = body
  .split(/\n(?=- |\n)/)
  .filter((part) => part.startsWith("- "))
  .map((part) => part.slice(2).replace(/\s+/g, " ").trim());
const links = (text: string) => [...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]!);

describe("the specification of a World", () => {
  it("has its eight parts, and marks every line", () => {
    expect(body.match(/^## \d\./gm)).toHaveLength(8);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.filter((l) => !/^\*\*(Today|Roadmap|Intent)\.\*\* /.test(l))).toEqual([]);
  });

  it("proves what it calls Today", () => {
    const today = lines.filter((l) => l.startsWith("**Today."));
    expect(today.filter((l) => !links(l).some((to) => !to.startsWith(ROAD)))).toEqual([]);
  });

  it("links what it calls Roadmap to something that is not built", () => {
    const open = (to: string) =>
      to.startsWith(ROAD) &&
      ["planned", "idea"].includes(roadmap[to.slice(ROAD.length)]?.state ?? "");
    const road = lines.filter((l) => l.startsWith("**Roadmap."));
    expect(road.filter((l) => !links(l).length || !links(l).every(open))).toEqual([]);
  });

  it("names only files that are there", () => {
    const files = links(spec).filter((to) => !/^https?:/.test(to));
    expect(files.filter((to) => !existsSync(join("docs/worlds", to)))).toEqual([]);
  });
});
