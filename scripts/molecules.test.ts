import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Molecule = { name: string; what: string };
type Visitor = { name: string; x: number; y: number; r: number };
type Sky = { live: Visitor[]; step(): Visitor[] };

const read = (path: string) => readFileSync(path, "utf8");
const MOLECULES = new Function(
  `${read("site/js/molecules-data.js")}; return MOLECULES;`,
)() as Record<string, Molecule>;
const wallpaper = read("distro/pkgs/sky/package/contents/ui/molecules.js").replace(
  ".pragma library",
  "",
);
const onDesktop = new Function(`${wallpaper}; return MOLECULES;`)() as Record<string, unknown>;

// These go by a name an insider knows, never by what they are.
const QUIET = ["dmt", "meo", "psilocybin", "lsd", "mdma", "2cb", "mescaline", "ketamine"];

describe("the molecules among the stars", () => {
  it("are the same ones on the website and on the desktop", () => {
    expect(Object.keys(onDesktop)).toEqual(Object.values(MOLECULES).map((m) => m.name));
  });

  it("keep quiet about what some of them are", () => {
    for (const key of QUIET) {
      const { name, what } = MOLECULES[key]!;
      expect(name.toLowerCase()).not.toContain(key);
      expect(name.toLowerCase()).not.toContain(what.toLowerCase());
    }
  });

  it("all have a turn, and two never cross", () => {
    let now = 10_000;
    const code = ["sky-spec", "molecules-data", "molecules"]
      .map((f) => read(`site/js/${f}.js`))
      .join("\n");
    const names = ["location", "t", "onPage", "performance", "reduceMotion"];
    const visitors = new Function(...names, `${code}; return moleculeVisitors;`)(
      { pathname: "/", search: "" },
      (s: string) => s,
      () => {},
      { now: () => now },
      false,
    ) as (sky: object) => Sky;
    const sky = visitors({
      zone: () => ({ x0: 800, x1: 1390, y0: 80, y1: 594 }),
      clear: () => 50,
      unit: () => 19,
    });
    const seen = new Set<string>();
    for (let i = 0; i < 20_000; i++) {
      now += 1000;
      const live = sky.step();
      for (const v of live) seen.add(v.name);
      const [a, b] = live;
      if (a && b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.r + b.r);
    }
    expect([...seen].sort()).toEqual(
      Object.values(MOLECULES)
        .map((m) => m.name)
        .sort(),
    );
  });
});
