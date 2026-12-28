import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript, shared with the desktop
import * as V from "../distro/worlds/lib/visitors.js";

// Who passes by a World: distro/worlds/lib/visitors.js, drawn on the site and on the desktop.
type Who = { kind: string; z?: number; eye?: number; back?: string };
const { worlds } = JSON.parse(readFileSync("site/worlds/registry.json", "utf8")) as {
  worlds: {
    id: string;
    visitors: Who[];
    composition: Record<string, { fov: number; horizon: number }>;
  }[];
};
const frames = [
  { w: 1920, h: 1080, way: "landscape" },
  { w: 390, h: 844, way: "portrait" },
];
const chance = [0.02, 0.35, 0.6, 0.98];
const visits = worlds.flatMap(({ id, visitors, composition }) =>
  visitors.flatMap((who) =>
    frames.flatMap(({ w, h, way }) =>
      chance.map((r) => {
        const view = { w, h, ...composition[way]! };
        return { id, who, view, v: V.visit(who, view, () => r) };
      }),
    ),
  ),
);

describe("whoever passes by a World", () => {
  it("comes in from outside the frame and is gone at the end", () => {
    for (const { id, who, view, v } of visits)
      for (const t of [0, v.seconds]) {
        const { x } = V.placeOf(v, t, view);
        expect([id, who.kind, x + v.w * 0.25 >= view.w || x + v.w * 0.75 <= 0]).toEqual([
          id,
          who.kind,
          true,
        ]);
      }
  });

  it("walks on the ground, inside the frame, and is seen on the way", () => {
    for (const { id, who, view, v } of visits) {
      if (!who.z) continue;
      expect([id, v.feet > view.h * (1 - view.horizon) && v.feet < view.h]).toEqual([id, true]);
      const middle = V.placeOf(v, v.seconds / 2, view).x + v.w / 2;
      expect([id, middle > 0 && middle < view.w]).toEqual([id, true]);
    }
  });

  it("stays home in rain, and birds sleep at night", () => {
    const birds = [{ kind: "birds" }];
    expect(V.whoComes(birds, { calm: false, sunElev: 30 }, () => 0)).toBe(null);
    expect(V.whoComes(birds, { calm: true, sunElev: -20 }, () => 0)).toBe(null);
    expect(V.whoComes(undefined, { calm: true, sunElev: -20 }, () => 0.9).kind).toBe("plane");
  });

  it("is the same file on the site, and no plane crosses the playground", () => {
    expect(readFileSync("site/worlds/lib/visitors.js", "utf8")).toBe(
      readFileSync("distro/worlds/lib/visitors.js", "utf8"),
    );
    const kinds = worlds.find(({ id }) => id === "playground")!.visitors.map(({ kind }) => kind);
    expect(kinds).toEqual(["fox", "birds"]);
  });
});
