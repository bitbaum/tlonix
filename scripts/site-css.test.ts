import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const site = join(__dirname, "..", "site");
// The music page's css/listen.css is an app's screen of its own and keeps its own edges.
const queries = ["style.css", "css/sky.css"].flatMap((file) =>
  readFileSync(join(site, file), "utf8")
    .split("\n")
    .filter((line) => line.trimStart().startsWith("@media"))
    .flatMap((line) => [...line.matchAll(/\((min|max)-width: ([\d.]+)px\)/g)])
    .map(([, side, px]) => ({ side, px: Number(px) })),
);

// The widths at which the site changes shape. Take one away when its last use goes; add none:
// a new rule uses one of these.
const EDGES = [
  320, 390, 420, 480, 560, 600, 640, 700, 720, 760, 800, 820, 880, 900, 960, 1000, 1100, 1180, 1500,
  1520,
];

describe("the site's width queries", () => {
  it("spell an upper bound just under the edge, so no width falls between two rules or into both", () => {
    const wrong = queries.filter(({ side, px }) =>
      side === "max" ? Math.round((px % 1) * 100) !== 98 : px % 1 !== 0,
    );
    expect(wrong).toEqual([]);
  });

  it("use only the edges there are, and all of them", () => {
    const used = [...new Set(queries.map(({ px }) => Math.ceil(px)))].sort((a, b) => a - b);
    expect(used).toEqual(EDGES);
  });
});
