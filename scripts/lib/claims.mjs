// What only this site has, beside the shared check. `bip-claims check`
// (@bitbaum/bip-kit, `pnpm run check:claims`) reads site/data/claims.json and
// holds the facts, the measured figures, the labels' links and their exact
// state, the two versions a page may name, and the roadmap page item for item
// and word for word (since bip-kit 0.17.0; the last three were held here).
// This file holds what the shared check cannot: the WORDS of a roadmap label
// say its state (the shared check reads the label's class), a roadmap line is
// in the form it can be read in, the sentence that counts the labels counts
// them, and the list's two tables of labels are one list. Pure: it is given
// the texts and returns what is wrong, one sentence each.
// scripts/claims.test.ts runs it.

const WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];
const number = (said) => (/^\d+$/.test(said) ? Number(said) : WORDS.indexOf(said.toLowerCase()));

/** The state a roadmap label's words say. */
/** @type {Record<string, string>} */
const STATE_OF = {
  "works today": "today",
  preview: "preview",
  "in development": "development",
  planned: "planned",
  idea: "idea",
};

/** A text without its tags (again and again, until none is left). */
export function plain(html) {
  let text = String(html);
  for (let before = ""; before !== text;) {
    before = text;
    text = text.replace(/<[^<>]*>/g, "");
  }
  return text.replace(/\s+/g, " ").trim();
}

// A line of the roadmap: its title, then its label. The id is the shared
// check's to demand (`roadmapPage.line` in the list); the form is ours.
const LINE =
  /<li(?: id="(rm-[a-z0-9-]+)")?><span>(.*?)<\/span><(?:span|a) class="st st-[a-z]+"[^>]*>(.*?)<\/(?:span|a)><\/li>/g;

/** The roadmap as the page has it: { id: { state, text } }, the state as the label's words say it, and how many lines are in no form we read. */
export function roadmapOf(page) {
  const start = page.indexOf('<section id="roadmap"');
  const section = start < 0 ? "" : page.slice(start, page.indexOf("</section>", start));
  /** @type {Record<string, { state: string, text: string }>} */
  const items = {};
  let read = 0;
  for (const [, id, text, label] of section.matchAll(LINE)) {
    read++;
    if (id) items[id] = { state: STATE_OF[plain(label)] ?? plain(label), text: plain(text) };
  }
  return { items, odd: (section.match(/<li\b/g) ?? []).length - read };
}

/**
 * What is wrong, as sentences; none when the pages say what the list says.
 * @param {{ claims: any, pages: Record<string, string>, roadmapPage?: string }} given
 *   `pages` by file name ("mission.html"); `roadmapPage` defaults to the one the list names.
 */
export function checkOwn({ claims, pages, roadmapPage }) {
  const wrong = [];
  const { roadmap, exceptions = {} } = claims;
  const page = roadmapPage ?? claims.roadmapPage?.file.split("/").pop() ?? "mission.html";
  // (a made-up site in the tests may leave the label names out; the real list has them)
  const labels = claims.labelNames;
  const kindsSeen = new Set();

  // every exception is written out with its reason
  for (const [key, reason] of Object.entries(exceptions))
    if (String(reason).length <= 20) wrong.push(`the exception "${key}" has no reason written out`);
  // the names of the labels and the kinds the shared check knows are the same list
  if (labels)
    for (const kind of new Set([...Object.keys(labels), ...Object.keys(claims.labels.kinds)]))
      if (!labels[kind] || !claims.labels.kinds[kind])
        wrong.push(`the label "${kind}" is in one of the list's two tables of labels only`);

  // On the roadmap, a label's words say the state the list has. The shared
  // check holds the label's class to it, and the id and the title of the line.
  const road = roadmapOf(pages[page] ?? "");
  if (road.odd > 0)
    wrong.push(`${page}: ${road.odd} roadmap line(s) not in the usual form, so nothing reads them`);
  for (const [id, shown] of Object.entries(road.items)) {
    const listed = roadmap[id];
    if (listed && listed.state !== shown.state)
      wrong.push(
        `${page}: ${id} says "${shown.state}" on the page and is "${listed.state}" in the list`,
      );
  }

  for (const [name, source] of Object.entries(pages)) {
    const text = plain(source);
    // the sentence that counts the labels
    for (const [said, count] of text.matchAll(/\bone of ([a-z]+|\d+) labels\b/g))
      if (labels && number(count) !== Object.keys(labels).length)
        wrong.push(`${name}: says "${said}"; the site uses ${Object.keys(labels).length} labels`);
    for (const [, kind] of source.matchAll(/\bclass="st st-([a-z]+)"/g)) kindsSeen.add(kind);
  }
  for (const kind of Object.keys(labels ?? {}))
    if (!kindsSeen.has(kind)) wrong.push(`the list has the label "${kind}", which no page uses`);
  return wrong;
}
