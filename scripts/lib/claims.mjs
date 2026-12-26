// The facts the site got wrong once, kept in one list (site/data/claims.json),
// and the check that a page does not say otherwise. Pure: it is given the
// texts and returns what is wrong, one sentence each. scripts/claims.test.ts
// runs it on the real site (in `verify`) and on made-up pages.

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
 * @param {{ claims: any, pages: Record<string, string>, roadmapPage?: string, packageLicence: string,
 *   licenceText: string, worldsShipped: number, locales: number, imageVersion: string }} given
 */
export function checkClaims({
  claims,
  pages,
  roadmapPage = "mission.html",
  packageLicence,
  licenceText,
  worldsShipped,
  locales,
  imageVersion,
}) {
  const wrong = [];
  const { licence, versions, worlds, languages, roadmap, exceptions } = claims;

  // (d) the licence: the list, package.json and LICENSE say the same
  if (packageLicence !== licence)
    wrong.push(`package.json says the licence is ${packageLicence}; the list says ${licence}`);
  if (!licenceText.trimStart().startsWith(`${licence} License`))
    wrong.push(`LICENSE does not begin with "${licence} License"`);
  // the numbers a program can count
  if (worldsShipped !== worlds)
    wrong.push(`distro/worlds has ${worldsShipped} Worlds; the list says ${worlds}`);
  if (locales !== languages)
    wrong.push(`the site is in ${locales} languages; the list says ${languages}`);
  if (imageVersion !== versions.image)
    wrong.push(`the image is version ${imageVersion}; the list says ${versions.image}`);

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

  const usedExceptions = new Set();
  for (const [name, page] of Object.entries(pages)) {
    const text = plain(page);
    // (a) a page states one of the facts differently
    if (
      /licen[cs]e[^.]{0,60}\b(?:not chosen|not decided|being decided|undecided)\b/i.test(text) ||
      /\bNot decided yet: MIT\b/.test(text)
    )
      wrong.push(`${name}: says the licence is not decided; it is ${licence}`);
    for (const [said, count] of text.matchAll(
      /\b([A-Za-z]+|\d+) (?:painted |shipped )?Worlds\b/g,
    )) {
      const n = number(count);
      if (n >= 0 && n !== worlds) wrong.push(`${name}: says "${said}"; there are ${worlds} Worlds`);
    }
    for (const [said, count] of text.matchAll(/\bsite is in ([A-Za-z]+|\d+) languages\b/g))
      if (number(count) !== languages)
        wrong.push(`${name}: says "${said}"; there are ${languages}`);
    for (const [said, version] of text.matchAll(
      /\b(?:[Vv]ersion|Tlonix|Install) (\d+\.\d+(?:\.\d+)?(?:-[a-z]+)?)/g,
    ))
      if (version !== versions.module && version !== versions.image)
        wrong.push(
          `${name}: says "${said}"; the versions are ${versions.module} (the module) and ${versions.image} (the image)`,
        );

    // (b) and (c): the labels. The roadmap's own lines are the items themselves.
    const body = name === roadmapPage ? page.replace(ITEM, "") : page;
    for (const [tag, attrs, kind] of body.matchAll(
      /<(?:a|span)\b([^>]*\bclass="st st-([a-z]+)"[^>]*)>/g,
    )) {
      const to =
        /\bhref="mission\.html#(rm-[a-z0-9-]+)"/.exec(attrs)?.[1] ??
        /\bdata-roadmap="(rm-[a-z0-9-]+)"/.exec(attrs)?.[1];
      const why = /\bdata-why="([a-z0-9-]+)"/.exec(attrs)?.[1];
      if (to) {
        const item = roadmap[to];
        if (!item) wrong.push(`${name}: a label points at ${to}, which is not on the roadmap`);
        else if (CLASS_OF[item.state] !== kind && !(item.state === "today" && kind === "hand"))
          wrong.push(
            `${name}: a "${kind}" label points at ${to}, which the roadmap calls "${item.state}"`,
          );
      } else if (kind === "plan" || kind === "idea") {
        if (!why)
          wrong.push(
            `${name}: a "${kind === "plan" ? "planned" : "idea"}" label has no link to a roadmap item: ${tag}`,
          );
        else if (!exceptions[why])
          wrong.push(`${name}: a label gives the reason "${why}", which the list does not have`);
        else usedExceptions.add(why);
      }
    }
  }
  for (const key of Object.keys(exceptions))
    if (!usedExceptions.has(key))
      wrong.push(`the list has the exception "${key}", which no page uses`);
  return wrong;
}
