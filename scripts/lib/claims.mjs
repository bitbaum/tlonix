// What only this site has, beside the shared check. `bip-claims check`
// (@bitbaum/bip-kit, `pnpm run check:claims`) reads site/data/claims.json and
// holds the facts, the labels' links and the measured figures. This file holds
// the rest: the roadmap page says what the list says, word for word; a label
// wears exactly its item's state; a page names only our two versions; the
// sentence that counts the labels counts them. Pure: it is given the texts and
// returns what is wrong, one sentence each. scripts/claims.test.ts runs it.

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

/** Which label a roadmap state wears. */
/** @type {Record<string, string>} */
const CLASS_OF = {
  today: "today",
  preview: "dev",
  development: "dev",
  planned: "plan",
  idea: "idea",
};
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

const ITEM =
  /<li id="(rm-[a-z0-9-]+)"><span>(.*?)<\/span><(?:span|a) class="st st-([a-z]+)"[^>]*>(.*?)<\/(?:span|a)><\/li>/g;

/** The roadmap as the page has it: { id: { state, text } }, and how many lines of it have no id. */
export function roadmapOf(page) {
  const start = page.indexOf('<section id="roadmap"');
  const section = start < 0 ? "" : page.slice(start, page.indexOf("</section>", start));
  /** @type {Record<string, { state: string, text: string }>} */
  const items = {};
  for (const [, id, text, , label] of section.matchAll(ITEM))
    items[id] = { state: STATE_OF[plain(label)] ?? plain(label), text: plain(text) };
  const lines = (section.match(/<li\b/g) ?? []).length;
  return { items, unnamed: lines - Object.keys(items).length };
}

/**
 * What is wrong, as sentences; none when the pages say what the list says.
 * @param {{ claims: any, pages: Record<string, string>, roadmapPage?: string, versionFree?: string[] }} given
 *   `versionFree`: pages that name other people's versions (the Library).
 */
export function checkOwn({ claims, pages, roadmapPage = "mission.html", versionFree = [] }) {
  const wrong = [];
  const { roadmap, exceptions = {} } = claims;
  const versions = [claims.facts.moduleVersion.value, claims.facts.imageVersion.value];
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

  // the roadmap on the page is the roadmap in the list
  const road = roadmapOf(pages[roadmapPage] ?? "");
  if (road.unnamed > 0)
    wrong.push(
      `${roadmapPage}: ${road.unnamed} roadmap line(s) without an id (or not in the usual form)`,
    );
  for (const id of new Set([...Object.keys(roadmap), ...Object.keys(road.items)])) {
    const listed = roadmap[id];
    const shown = road.items[id];
    if (!listed) wrong.push(`${roadmapPage}: roadmap item ${id} is not in the list`);
    else if (!shown) wrong.push(`${roadmapPage}: the list has ${id}, the roadmap does not`);
    else if (listed.state !== shown.state)
      wrong.push(
        `${roadmapPage}: ${id} is "${shown.state}" on the page and "${listed.state}" in the list`,
      );
    else if (listed.text !== shown.text)
      wrong.push(
        `${roadmapPage}: ${id} reads "${shown.text}" on the page and "${listed.text}" in the list`,
      );
  }

  for (const [name, page] of Object.entries(pages)) {
    const text = plain(page);
    // a page names only our two versions
    if (!versionFree.includes(name))
      for (const [said, version] of text.matchAll(
        /\b(?:[Vv]ersion|Tlonix|Install) (\d+\.\d+(?:\.\d+)?(?:-[a-z]+)?)/g,
      ))
        if (!versions.includes(version))
          wrong.push(
            `${name}: says "${said}"; the versions are ${versions[0]} (the module) and ${versions[1]} (the image)`,
          );
    // the sentence that counts the labels
    for (const [said, count] of text.matchAll(/\bone of ([a-z]+|\d+) labels\b/g))
      if (labels && number(count) !== Object.keys(labels).length)
        wrong.push(`${name}: says "${said}"; the site uses ${Object.keys(labels).length} labels`);
    for (const [, kind] of page.matchAll(/\bclass="st st-([a-z]+)"/g)) kindsSeen.add(kind);

    // A label wears exactly its item's state. The shared check only knows
    // shipped from not shipped: it would let "preview" point at a planned
    // item, or "planned" at an idea.
    const body = name === roadmapPage ? page.replace(ITEM, "") : page;
    for (const [, attrs, kind] of body.matchAll(
      /<(?:a|span)\b([^>]*\bclass="st st-([a-z]+)"[^>]*)>/g,
    )) {
      const to =
        /\bhref="mission\.html#(rm-[a-z0-9-]+)"/.exec(attrs)?.[1] ??
        /\bdata-roadmap="(rm-[a-z0-9-]+)"/.exec(attrs)?.[1];
      const item = to ? roadmap[to] : undefined;
      if (item && CLASS_OF[item.state] !== kind && !(item.state === "today" && kind === "hand"))
        wrong.push(
          `${name}: a "${kind}" label points at ${to}, which the roadmap calls "${item.state}"`,
        );
    }
  }
  for (const kind of Object.keys(labels ?? {}))
    if (!kindsSeen.has(kind)) wrong.push(`the list has the label "${kind}", which no page uses`);
  return wrong;
}
