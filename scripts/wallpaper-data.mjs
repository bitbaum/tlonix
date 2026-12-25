// The sky's data, carried from the website to the desktop's wallpaper, so that both draw the same one:
//
//   heavens.js    the stars and the 88 constellations   (site/data/stars.bin, site/js/sky-data.js)
//   planets.js    where the planets are, and precession (site/js/astro.js)
//   molecules.js  the molecules                         (site/js/molecules-data.js)
//
//   node scripts/wallpaper-data.mjs      writes them; scripts/sky-data.test.ts fails while they differ
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const ROOT = join(import.meta.dirname, "..");
const UI = join(ROOT, "distro/pkgs/sky/package/contents/ui");
const site = (path) => readFileSync(join(ROOT, "site", path), "utf8");
const made = "// Made by scripts/wallpaper-data.mjs from the website's";

function heavens() {
  const figures = new Function(`${site("js/sky-data.js")}; return FIGURES;`)();
  const bin = readFileSync(join(ROOT, "site/data/stars.bin"));
  const field = [];
  // seven bytes a star (site/js/sky.js, loadField)
  for (let o = 0; o + 7 <= bin.length; o += 7) {
    if (bin.readUInt8(o + 6) & 1) continue; // a figure draws it
    const bv = bin.readInt8(o + 5);
    field.push([
      +((bin.readUInt16LE(o) / 65536) * 360).toFixed(2),
      +((bin.readInt16LE(o + 2) / 32767) * 90).toFixed(2),
      bin.readInt8(o + 4) / 10,
      bv === 127 ? 0.6 : +(bv / 40).toFixed(1),
    ]);
  }
  const rows = [];
  for (let i = 0; i < field.length; i += 20) rows.push(`    ${field.slice(i, i + 20).join(",")}`);
  return `.pragma library
${made} data/stars.bin and js/sky-data.js (their sources: site/data/CREDITS.txt).
// Do not edit by hand. The 88 constellations and the Pleiades: s, their stars [RA, Dec (J2000, degrees),
// magnitude, B-V]; l, the lines between them.
var FIGURES = [
${figures.map((f) => `    ${JSON.stringify({ n: f.n, s: f.s, l: f.l })}`).join(",\n")}
];
// Every other star of the Yale Bright Star Catalogue to magnitude 6.5: RA, Dec, magnitude, B-V, one after the other.
var FIELD = [
${rows.join(",\n")}
];
`;
}

function planets() {
  const astro = site("js/astro.js");
  const end = astro.indexOf("// A guess of the place from the time zone");
  if (end < 0)
    throw new Error("site/js/astro.js: the astronomy no longer ends where the place begins");
  return `.pragma library\n${made} js/astro.js. Do not edit by hand.\n${astro.slice(0, end).trimEnd()}\n`;
}

function molecules() {
  const all = new Function(`${site("js/molecules-data.js")}; return MOLECULES;`)();
  const each = Object.values(all).map((m) => {
    const ids = Object.keys(m.atoms);
    const index = Object.fromEntries(ids.map((id, i) => [id, i]));
    const xy = ids.map((id) => m.atoms[id]);
    const ext = Math.round(Math.max(...xy.map((p) => Math.hypot(...p))) * 100) / 100;
    const el = ids.map((id) => id.match(/^[A-Z][a-z]?/)[0]);
    const bonds = m.bonds.map(([a, b, o]) => [index[a], index[b], o || 1]);
    return `    ${JSON.stringify(m.name)}: { ext: ${ext}, el: ${JSON.stringify(el)},
        xy: ${JSON.stringify(xy)},
        bonds: ${JSON.stringify(bonds)} },`;
  });
  return `.pragma library
// The molecules that drift among the stars: real structures, each under its name.
${made} js/molecules-data.js (generated there with RDKit).
// Do not edit by hand. el: each atom's element; xy: the flat skeletal formula, in bond lengths
// about its centre, y up; ext: the farthest atom from it; bonds: [atom, atom, order].
var MOLECULES = {
${each.join("\n")}
};
`;
}

export const FILES = { "heavens.js": heavens, "planets.js": planets, "molecules.js": molecules };
export const onDesktop = (name) => readFileSync(join(UI, name), "utf8");

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  for (const [name, make] of Object.entries(FILES)) writeFileSync(join(UI, name), make());
