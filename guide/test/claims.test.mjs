// What the pages and the READMEs say about him is what he is: the number of
// settings is counted in catalogue.json, and nowhere else.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const root = join(import.meta.dirname, "..", "..");
const count = Object.keys(JSON.parse(readFileSync(join(root, "guide/catalogue.json"), "utf8")).settings).length;
const languages = ["", "de", "es", "fr", "pt-BR"];
const said = /(\d+)\*{0,2}(?: typed)? (?:settings|Einstellungen|ajustes|réglages|configurações)\b|<b>Settings by name<\/b><span>(\d+) of them/g;

test("every page that says how many settings he knows says the right number", () => {
  const pages = languages.flatMap(l => readdirSync(join(root, "site", l)).filter(f => f.endsWith(".html")).map(f => join("site", l, f)));
  // (The log and the music page say what was so on a day.)
  const files = [...pages.filter(f => !/(^|\/)(log[^/]*|music)\.html$/.test(f)), "site/js/compare.js", "distro/README.md", "guide/README.md"];
  let found = 0;
  for (const file of files)
    for (const m of readFileSync(join(root, file), "utf8").matchAll(said)) {
      found++;
      assert.equal(Number(m[1] ?? m[2]), count, `${file}: "${m[0]}"`);
    }
  assert.ok(found >= 25, `only ${found} places found: the pattern no longer matches what the pages say`);
});

test("no page still says that other changes are made by hand", () => {
  assert.match(readFileSync(join(root, "guide/server/model/tools.mjs"), "utf8"), /name: "propose_config_edit"/);
  for (const [l, words] of [["", /still (runs|goes through the loop) by hand|in a terminal runs (it|them) on the reference laptop/], ["de", /läuft (sie|die Schleife) noch von Hand/], ["es", /todavía se hace a mano/], ["fr", /se fait encore à la main/], ["pt-BR", /ainda (roda|é feito) à mão/]])
    for (const page of ["guide", "manual", "glossary", "mission", "index", "library", "technology", "whitepaper"]) {
      const file = join(root, "site", l, `${page}.html`);
      if (existsSync(file)) assert.doesNotMatch(readFileSync(file, "utf8"), words, file);
    }
});
