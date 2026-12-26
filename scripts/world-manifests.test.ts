import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { z } from "zod";

// docs/worlds/manifest.schema.json says what a World's manifest is. Every
// manifest in the repository keeps to it, and it says what the Worlds' own
// checker (distro/worlds/tools/build.mjs) says.
const json = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const schema = json("docs/worlds/manifest.schema.json");
const manifest = z.fromJSONSchema(schema);
const wrong = (value: unknown) =>
  (manifest.safeParse(value).error?.issues ?? []).map((i) => `${i.path.join(".")}: ${i.message}`);

const all = ["site/worlds", "distro/worlds"].flatMap((root) =>
  readdirSync(root)
    .map((id) => ({ id, path: `${root}/${id}/manifest.json` }))
    .filter(({ path }) => existsSync(path)),
);
const lake = json("site/worlds/lake/manifest.json");
const parent = { id: "lake", name: lake.name, author: "Tlonix", licence: "MIT" };

describe("the manifest of a World", () => {
  it("is found in both places", () => {
    for (const root of ["site", "distro"])
      expect(all.some(({ path }) => path.startsWith(root))).toBe(true);
  });

  it.each(all)("keeps to the schema: $path", ({ id, path }) => {
    expect(wrong(json(path))).toEqual([]);
    expect(json(path).id).toBe(id);
  });

  it("may name its parent, its lineage and its credits", () => {
    const credits = [{ name: "A composer", for: "music", licence: "CC BY 4.0" }];
    expect(wrong({ ...lake, parent, lineage: [parent], credits })).toEqual([]);
  });

  it("may be what Virgil writes for a World made at home", () => {
    const day = { at: "2026-07-15T19:30:00.000Z", weather: "clear", lat: 47.4, lon: 8.5 };
    expect(wrong({ ...lake, id: "my-lake", author: "Virgil", version: 2, day })).toEqual([]);
  });

  it.each([
    ["another spec", { spec: 2 }],
    ["no licence", { licence: undefined }],
    ["an empty author", { author: " " }],
    ["a mood nobody knows", { music: ["still", "loud"] }],
    ["one mood", { music: ["still"] }],
    ["no tall screen", { composition: { landscape: lake.composition.landscape } }],
    ["a field that is misspelled", { license: "MIT" }],
    ["a parent without its author", { parent: { ...parent, author: undefined } }],
    ["a source that is no address", { parent: { ...parent, source: "somewhere" } }],
  ])("is refused with %s", (_, change) => {
    expect(wrong(JSON.parse(JSON.stringify({ ...lake, ...change })))).not.toEqual([]);
  });

  it("has the moods and the limits of the Worlds' own checker", () => {
    const checker = readFileSync("distro/worlds/tools/build.mjs", "utf8");
    const moods = JSON.parse(checker.match(/MOODS = (\[.*?\])/)![1]!);
    expect(schema.properties.music.items.enum).toEqual(moods);
    const { horizon, fov } = schema.$defs.frame.properties;
    const { calmFps, bake } = schema.properties;
    expect(checker).toContain(`c.horizon >= ${horizon.minimum} && c.horizon <= ${horizon.maximum}`);
    expect(checker).toContain(`c.fov >= ${fov.minimum} && c.fov <= ${fov.maximum}`);
    expect(checker).toContain(`m.calmFps >= ${calmFps.minimum} && m.calmFps <= ${calmFps.maximum}`);
    const side = bake.anyOf[1].properties.size.items;
    expect(checker).toContain(`bakeSide: ${side.maximum}`);
    expect(checker).toContain(`bw >= ${side.minimum}`);
  });
});
