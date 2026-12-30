// Makes artists.json: musicians people know, and their kind of music, so that
// "play Aphex Twin" is understood on this computer, also misspelled, and
// nobody is asked who that is. From Wikidata, whose data is free (CC0).
//
//   node scripts/artists.mjs     about ten minutes; run it once a year
//
// { from, kinds: ["ambient music", …], artists: [["Aphex Twin", [3, 17]], …] },
// the best known first. A kind that few of them have is left out.

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../artists.json", import.meta.url));
const ACTS = "wd:Q639669 wd:Q177220 wd:Q36834 wd:Q2252262 wd:Q130857 wd:Q753110 wd:Q488205 wd:Q486748 wd:Q855091"; // musician, singer, composer, rapper, DJ, songwriter …
const BAND = "?a wdt:P31/wdt:P279* wd:Q215380 .";
const PERSON = `VALUES ?o { ${ACTS} } ?a wdt:P106 ?o .`;
// In how many languages Wikipedia has them: [from, to), small enough for one answer each.
const PARTS = [
  ...[[60, 999], [35, 60], [25, 35], [18, 25], [14, 18], [11, 14], [9, 11], [8, 9]].map((r) => [BAND, ...r]),
  ...[[90, 999], [60, 90], [45, 60], [35, 45], [28, 35], [23, 28], [19, 23], [16, 19], [14, 16], [12, 14]].map((r) => [PERSON, ...r]),
];
const WRONG = new Map([["Billie Eillish", "Billie Eilish"]]); // misspelled there when this was made
const FEW = 12; // artists a kind must have

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function ask(query) {
  for (let tries = 0; ; tries++) {
    const r = await fetch("https://query.wikidata.org/sparql", { method: "POST", headers: { "user-agent": "Tlonix/0.2 (tlonix.com)", accept: "application/sparql-results+json", "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ query }), signal: AbortSignal.timeout(75_000) }).catch((e) => ({ ok: false, status: e.message }));
    if (r.ok) return (await r.json()).results.bindings;
    if (tries === 3) throw new Error(`Wikidata answered ${r.status}`);
    await sleep(5000 * (tries + 1));
  }
}
const id = (b) => b.value.split("/").pop();
async function names(ids) {
  const out = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    for (const b of await ask(`SELECT ?a (SAMPLE(?en) AS ?e) (SAMPLE(?mul) AS ?m) WHERE { VALUES ?a { ${ids.slice(i, i + 500).map((x) => `wd:${x}`).join(" ")} } OPTIONAL { ?a rdfs:label ?en FILTER(lang(?en) = "en") } OPTIONAL { ?a rdfs:label ?mul FILTER(lang(?mul) = "mul") } } GROUP BY ?a`)) {
      const name = b.e?.value ?? b.m?.value;
      if (name) out.set(id(b.a), name);
    }
    await sleep(500);
  }
  return out;
}

const known = new Map(); // id → { n, kinds }
for (const [who, from, to] of PARTS) {
  const rows = await ask(`SELECT ?a ?n (GROUP_CONCAT(DISTINCT ?g; separator="|") AS ?gs) WHERE { ${who} ?a wikibase:sitelinks ?n ; wdt:P136 ?g . FILTER(?n >= ${from} && ?n < ${to}) } GROUP BY ?a ?n`);
  for (const b of rows) known.set(id(b.a), { n: Number(b.n.value), kinds: b.gs.value.split("|").map((g) => g.split("/").pop()).filter((g) => /^Q\d+$/.test(g)) });
  console.log(`${who === BAND ? "bands" : "people"} ${from} to ${to}: ${rows.length}`);
  await sleep(1000);
}
const count = new Map();
for (const { kinds } of known.values()) for (const k of kinds) count.set(k, (count.get(k) ?? 0) + 1);
const kept = [...count].filter(([, n]) => n >= FEW).sort((a, b) => b[1] - a[1]).map(([k]) => k);
const kindNames = await names(kept);
const kinds = kept.filter((k) => kindNames.has(k));
const at = new Map(kinds.map((k, i) => [k, i]));
const who = await names([...known.keys()]);
const seen = new Set();
const artists = [...known]
  .filter(([a]) => who.has(a))
  .sort((a, b) => b[1].n - a[1].n)
  .map(([a, { kinds: ks }]) => [WRONG.get(who.get(a)) ?? who.get(a), ks.filter((k) => at.has(k)).map((k) => at.get(k)).sort((x, y) => y - x)]) // the rarer kind says more
  .filter(([name, ks]) => ks.length && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()));
await writeFile(OUT, `{"from":"Wikidata, ${new Date().toISOString().slice(0, 10)}, CC0","kinds":${JSON.stringify(kinds.map((k) => kindNames.get(k).toLowerCase()))},"artists":[\n${artists.map((a) => JSON.stringify(a)).join(",\n")}\n]}\n`);
console.log(`${artists.length} artists, ${kinds.length} kinds, ${Math.round((await readFile(OUT)).length / 1000)} kB`);
