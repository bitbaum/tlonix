import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

type Point = [number, number];
type Molecule = {
  name: string;
  what: string;
  atoms: Record<string, Point>;
  bonds: [string, string, number?][];
};
type Spot = { x: number; y: number; angle: number };
type Guest = Spot & { name: string; unit: number; shape: Shape; a: number };
type Shape = { xy: Point[]; bonds: [number, number, number][] };
type Visit = { live: Guest[]; step(): void; moved(): void };

const read = (path: string) => readFileSync(path, "utf8");
const MOLECULES = new Function(
  `${read("site/js/molecules-data.js")}; return MOLECULES;`,
)() as Record<string, Molecule>;

const far = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const side = (p: Point, q: Point, r: Point) =>
  (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
const cross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;

describe("the molecules among the stars", () => {
  it("each go by a quiet name of their own, never by what they are", () => {
    const names = Object.values(MOLECULES).map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    for (const [key, { name, what }] of Object.entries(MOLECULES)) {
      expect(name.toLowerCase()).not.toContain(key);
      expect(name.toLowerCase()).not.toContain(what.toLowerCase());
    }
  });

  it.each(Object.entries(MOLECULES))("%s can be read: nothing crowded, nothing crossed", (_, m) => {
    const at = Object.values(m.atoms);
    for (let i = 0; i < at.length; i++)
      for (let j = 0; j < i; j++) expect(far(at[i]!, at[j]!)).toBeGreaterThan(0.5);
    for (const [k, [a, b]] of m.bonds.entries())
      for (const [c, d] of m.bonds.slice(0, k))
        if (new Set([a, b, c, d]).size === 4)
          expect(cross(m.atoms[a]!, m.atoms[b]!, m.atoms[c]!, m.atoms[d]!)).toBe(false);
  });

  it("keep their shape, one at a time, clear of everything, and all have a turn", () => {
    let now = 10_000;
    let turned = 0;
    const figures: Point[] = Array.from({ length: 12 }, (_, i) => [100 + i * 50, 330]);
    const code = ["sky-spec", "molecules-data", "molecules"]
      .map((f) => read(`site/js/${f}.js`))
      .join("\n");
    const { moleculeGuest, molPoints } = new Function(
      "location",
      "performance",
      "reduceMotion",
      `${code}; return { moleculeGuest, molPoints };`,
    )({ pathname: "/", search: "" }, { now: () => now }, false) as {
      moleculeGuest: (sky: object) => Visit;
      molPoints: (shape: Shape, at: Guest) => Point[];
    };
    const room = (points: Point[]) => {
      let least = Infinity;
      for (const p of points) for (const f of figures) least = Math.min(least, far(p, f));
      return least;
    };
    const sky = moleculeGuest({
      frame: () => ({ x0: 0, x1: 1400, y0: 80, y1: 900, unit: 30 }),
      free: (points: Point[], least = 16) => {
        const free = room(points);
        return free < least ? -1 : free;
      },
      pin: (x: number, y: number) => ({ x, y }),
      find: (p: Point & { x: number; y: number }) => ({ x: p.x + turned, y: p.y, angle: 0 }),
    });
    const seen = new Set<string>();
    let most = 0;
    let nearest = Infinity;
    let bent = 0;
    for (let i = 0; i < 240; i++) {
      now += 240_000;
      turned = (i % 30) / 10;
      sky.step();
      sky.moved();
      most = Math.max(most, sky.live.length);
      const [v] = sky.live;
      if (!v) continue;
      seen.add(v.name);
      const at = molPoints(v.shape, v);
      nearest = Math.min(nearest, room(at));
      for (const [a, b] of v.shape.bonds)
        bent = Math.max(
          bent,
          Math.abs(far(at[a]!, at[b]!) - far(v.shape.xy[a]!, v.shape.xy[b]!) * v.unit),
        );
    }
    expect(most).toBe(1);
    expect(nearest).toBeGreaterThan(5);
    expect(bent).toBeLessThan(1e-6);
    expect([...seen].sort()).toEqual(
      Object.values(MOLECULES)
        .map((m) => m.name)
        .sort(),
    );
  });
});
