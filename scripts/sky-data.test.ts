import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILES, onDesktop } from "./wallpaper-data.mjs";

const read = (path: string) => readFileSync(path, "utf8");
const D = Math.PI / 180;

type Matrix = number[][];
const astro = new Function(
  `${read("site/js/astro.js")}; return { jd, gmst, norm360, planets, precession, eqVec, matVec };`,
)() as {
  jd: (at: Date) => number;
  gmst: (julian: number) => number;
  norm360: (angle: number) => number;
  planets: (julian: number) => { name: string; ra: number; dec: number }[];
  precession: (julian: number) => Matrix;
  eqVec: (ra: number, dec: number) => number[];
  matVec: (m: Matrix, v: number[]) => number[];
};
const celestialOf = (path: string) => {
  const code = read(path);
  const from = code.indexOf("function celestial(");
  return new Function(
    "D2R",
    `${code.slice(from, code.indexOf("\n}", from) + 2)}; return celestial;`,
  )(D) as (lat: number, lst: number) => number[];
};

describe("the sky on the desktop", () => {
  it("has the website's stars, constellations, planets and molecules", () => {
    for (const [name, make] of Object.entries(FILES))
      expect(onDesktop(name) === make(), `run: node scripts/wallpaper-data.mjs (${name})`).toBe(
        true,
      );
  });

  // Zurich, 25 December 2026, 22:00: Orion climbs in the south-east with Sirius
  // under it, so on a window that looks south both stand left of the middle.
  it.each(["site/worlds/lib/skystate.js", "distro/worlds/lib/skystate.js"])(
    "is not a mirror image (%s)",
    (path) => {
      const julian = astro.jd(new Date("2026-12-25T21:00:00Z"));
      const lat = 47.4;
      const lst = astro.norm360(astro.gmst(julian) + 8.5);
      const m = celestialOf(path)(lat, lst);
      const view = (ra: number, dec: number) => {
        const v = astro.matVec(astro.precession(julian), astro.eqVec(ra, dec));
        const [right, up, ahead] = [0, 1, 2].map(
          (k) => m[k]! * v[0]! + m[4 + k]! * v[1]! + m[8 + k]! * v[2]!,
        ) as [number, number, number];
        return { height: Math.asin(up) / D, azimuth: 180 + Math.atan2(right, ahead) / D };
      };
      const sirius = view(101.287, -16.716);
      const rigel = view(78.634, -8.202);
      expect(sirius.height).toBeCloseTo(14.9, 0);
      expect(sirius.azimuth).toBeCloseTo(136.8, 0);
      expect(rigel.azimuth).toBeCloseTo(155.4, 0);
      expect(view(37.95, 89.264).height).toBeCloseTo(lat, -1); // Polaris, at the height of the latitude
    },
  );
});
