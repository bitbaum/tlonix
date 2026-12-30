// What words.js makes of the table: node words.mjs <words.js>
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(process.argv[2], "utf8").replace(/^\.pragma library/, "");
const table = {
  Street: { de: "Straße", es: "Calle", fr: "Rue", "pt-BR": "Rua" },
  "{n} new": {
    de: { one: "{n} neue", other: "{n} neue (viele)" },
    es: { one: "{n} nuevo", other: "{n} nuevos" },
    fr: { one: "{n} nouvelle", other: "{n} nouvelles" },
    "pt-BR": { one: "{n} novo", other: "{n} novos" },
  },
};
const words = (name, uiLanguages) =>
  new Function(
    "Qt",
    `${source.replace("var TABLE = {};", `var TABLE = ${JSON.stringify(table)};`)}; return { t, theirs, of, language };`,
  )({ locale: () => ({ name, uiLanguages }) });

const de = words("de_DE", ["de-DE", "de-Latn-DE", "de"]);
assert.equal(de.t("Street"), "Straße");
assert.equal(de.t("{n} new", { n: 1 }), "1 neue");
assert.equal(de.t("{n} new", { n: 0 }), "0 neue (viele)");
assert.equal(de.theirs("Street", "Weg"), "Weg");
assert.equal(de.theirs("Street", ""), "Straße");
assert.equal(words("de_CH", ["de-CH", "de"]).t("Street"), "Strasse");
// (Said by the language alone, too: the numbers may be written another country's way.)
assert.equal(words("en_US", ["de-CH", "de"]).t("Street"), "Strasse");
// In French and Brazilian Portuguese, none is counted like one.
assert.equal(words("fr_FR", ["fr-FR"]).t("{n} new", { n: 0 }), "0 nouvelle");
assert.equal(words("pt_BR", ["pt-BR"]).t("{n} new", { n: 2 }), "2 novos");
// The first of the person's languages that is there; else English.
assert.equal(words("ja_JP", ["ja-JP", "es-ES"]).t("Street"), "Calle");
assert.equal(words("en_GB", ["en-GB", "de"]).t("Street"), "Street");
assert.equal(words("C", ["C"]).t("Street"), "Street");
assert.equal(words("ja_JP", ["ja-JP"]).theirs("Street", "通り"), "通り");
// What a person typed is left as it is, braces and all; an unknown sentence is said in English.
assert.equal(de.t("Ask: {words}", { words: "{n} $&" }), "Ask: {n} $&");
console.log("words.js: ok");
