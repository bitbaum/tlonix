// The Frontier's list as a release is built with: site/data/frontier.json.
//
//   node scripts/frontier-seed.mjs
//
// The deployed server asks arXiv and OpenAlex itself and keeps its own list
// (lib/frontier.ts); this file is what the page shows until the first answer,
// when the sources cannot be reached, and where the site is served as plain
// files. Run it when the topics change (scripts/lib/research-topics.mjs), or
// when the file has grown old. Everything in it is a source's record on the
// day it was asked; nothing is written by hand.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultSearch, FRONTIER_TOPICS, gather } from "../lib/frontier.ts";

const FILE = resolve(dirname(fileURLToPath(import.meta.url)), "../site/data/frontier.json");

let previous = null;
try {
  previous = JSON.parse(readFileSync(FILE, "utf8"));
} catch {
  /* the first one */
}

const search = defaultSearch();
const next = await gather(
  {
    now: () => new Date(),
    search: async (query, since, topic) => {
      const result = await search(query, since, topic);
      console.info(
        `${topic.id}: ${result.items.length} found${result.failed.length ? `, not reached: ${result.failed.join("; ")}` : ""}`,
      );
      return result;
    },
  },
  previous,
);
if (!next) {
  console.error("No source could be reached; site/data/frontier.json is unchanged.");
  process.exit(1);
}
writeFileSync(FILE, `${JSON.stringify(next, null, 1)}\n`);
const perTopic = FRONTIER_TOPICS.map(
  (t) => `${t.id} ${next.papers.filter((p) => p.topics.includes(t.id)).length}`,
);
console.info(`${next.papers.length} papers: ${perTopic.join(", ")}`);
if (next.missed.length) console.info(`not asked this time: ${next.missed.join(", ")}`);
