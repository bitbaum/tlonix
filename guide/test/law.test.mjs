// The law, looked up in Solon before Virgil speaks of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Law } from "../server/law.mjs";
import { runTool } from "../server/model/tools.mjs";
import { Reading } from "../server/web.mjs";

const URL_ = "https://solon.orangecat.ch/law/a1?at=art_269_d#art_269_d";
const hit = { act: "a1", authorityName: "Confederation", title: "Obligationenrecht", number: "220", path: "art_269_d", heading: "Art. 269d", excerpt: "Der [[Mietzins]] …", sha256: "x", solonUrl: URL_ };
const says = (body, { ok = true, isError = false } = {}) => ({ ok, status: ok ? 200 : 502, json: async () => ({ result: { isError, content: [{ type: "text", text: typeof body === "string" ? body : JSON.stringify(body) }] } }) });
function solon(answer) {
  const asked = [];
  const law = new Law({ fetchImpl: async (url, o) => (asked.push([url, JSON.parse(o.body).params]), answer) });
  return { law, asked };
}

test("a search sends its words and the places, and nothing else", async () => {
  const { law, asked } = solon(says({ hits: [hit] }));
  const r = await law.search({ ideas: [["Miete", " Mietzins "], []], places: ["CH", "zh"], title: "Obligationenrecht", person: "Ana" });
  assert.deepEqual(asked, [["https://solon.orangecat.ch/api/mcp", { name: "law_search", arguments: { ideas: [["Miete", "Mietzins"]], authorities: ["ch", "zh"], title: "Obligationenrecht", limit: 8 } }]]);
  assert.deepEqual(r.found[0], { act: "a1", path: "art_269_d", whose: "Confederation", title: "Obligationenrecht", number: "220", article: "Art. 269d", excerpt: "Der Mietzins …", url: URL_ });
});

test("without the words or the place it asks; nothing found is no proof that there is no law", async () => {
  const { law, asked } = solon(says({ hits: [] }));
  await assert.rejects(law.search({ places: ["ch"] }), /what to look for/);
  await assert.rejects(law.search({ ideas: [["Miete"]] }), /whose law/);
  await assert.rejects(law.search({ ideas: [["Miete"]], places: ["ch", "../x"] }), /whose law/);
  await assert.rejects(law.read({ act: "a1", path: "../../x y" }), /search first/);
  assert.equal(asked.length, 0);
  assert.match((await law.search({ ideas: ["Miete"], places: ["ch"] })).none, /not that there is no such law/);
});

test("an article is read whole, with where it stands; a long one says that it is cut", async () => {
  const p = { heading: "Art. 269d", text: "1 Der Vermieter …", lang: "de", inForceFrom: "2026-10-01", solonUrl: URL_, sourceUrl: "https://fedlex.data.admin.ch/x" };
  const r = await solon(says(p)).law.read({ act: "a1", path: "art_269_d" });
  assert.deepEqual([r.article, r.text, r.inForceSince, r.url, r.cut], ["Art. 269d", "1 Der Vermieter …", "2026-10-01", URL_, undefined]);
  assert.ok((await solon(says({ ...p, text: "a".repeat(9001) })).law.read({ act: "a1", path: "x" })).cut);
  await assert.rejects(solon(says({ ...p, text: "" })).law.read({ act: "a1", path: "x" }), /without its text/);
});

test("when Solon is away or refuses, he says so instead of remembering", async () => {
  const away = new Law({ fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(away.search({ ideas: [["Miete"]], places: ["ch"] }), /do not answer from memory/);
  await assert.rejects(solon(says("No such provision in force on that day.", { isError: true })).law.read({ act: "a1", path: "x" }), /No such provision/);
  await assert.rejects(solon(says("<html>", { ok: false })).law.read({ act: "a1", path: "x" }), /could not answer/);
  await assert.rejects(solon(says("<html>")).law.read({ act: "a1", path: "x" }), /not understood/);
});

test("the tool: its pages may be opened afterwards, and it counts as the web", async () => {
  const reading = new Reading({ lang: "en" });
  const { law } = solon(says({ hits: [hit] }));
  await runTool("look_up_law", { do: "search", ideas: [["Miete"]], places: ["ch"] }, { law, reading });
  assert.ok(reading.may(URL_));
  assert.throws(() => reading.gate("look_at_screen"), /same answer as the web/);
  await assert.rejects(runTool("look_up_law", { do: "guess" }, { law, reading }), /search or read/);
});
