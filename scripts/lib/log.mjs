// The log's entries, one file each: site/log/<day>-<id>.json. The nine pages
// and the feed are put together from them when the site is staged, so two pull
// requests that both tell something never meet in the same lines.
//
//   { "id": "backup", "at": "2026-12-24T12:00:00Z", "works": true,
//     "words": { "en": { "title": "…", "body": ["<p>…</p>", …] }, "de": … } }
//
// Newest first by `at`; entries of one moment by id. "works" is the status
// word beside the date. Title and body are HTML, addresses as from the root.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ORIGIN = "https://tlonix.com/";
const PAGES = {
  en: { page: "log.html", works: "works today" },
  de: { page: "de/log.html", works: "funktioniert heute" },
  es: { page: "es/log.html", works: "funciona hoy" },
  fr: { page: "fr/log.html", works: "fonctionne aujourd'hui" },
  "pt-BR": { page: "pt-BR/log.html", works: "funciona hoje" },
  ru: { page: "ru/log.html", works: "работает сегодня" },
  ja: { page: "ja/log.html", works: "現在動作" },
  zh: { page: "zh/log.html", works: "现已可用" },
  ko: { page: "ko/log.html", works: "현재 작동" },
};
const MARK = /^ *<!-- the entries: site\/log\/.*-->\n/m;

export const LOG_PAGES = Object.values(PAGES).map((p) => p.page);

export function readEntries(site) {
  const dir = join(site, "log");
  const entries = readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      const entry = JSON.parse(readFileSync(join(dir, name), "utf8"));
      const wrong = (why) => new Error(`site/log/${name}: ${why}`);
      if (!/^[a-z0-9][a-z0-9-]*$/.test(entry.id ?? "")) throw wrong("no usable id");
      if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(entry.at ?? "")) throw wrong("no time");
      if (name !== `${entry.at.slice(0, 10)}-${entry.id}.json`)
        throw wrong("its name is not its day and its id");
      for (const lang of Object.keys(PAGES)) {
        const { title, body } = entry.words?.[lang] ?? {};
        if (!title || !Array.isArray(body) || !body.length) throw wrong(`nothing in ${lang}`);
      }
      return entry;
    });
  const ids = new Set(entries.map((e) => e.id));
  if (ids.size !== entries.length) throw new Error("site/log: two entries have one id");
  return entries.sort((a, b) => (a.at === b.at ? (a.id < b.id ? -1 : 1) : a.at < b.at ? 1 : -1));
}

const fill = (text, what, entries) => {
  if (!MARK.test(text)) throw new Error(`${what}: the line for the entries is missing`);
  return text.replace(MARK, () => entries);
};

const day = (at, lang) =>
  new Intl.DateTimeFormat(lang === "en" ? "en-GB" : lang, {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(at));

/** The page `page` ("de/log.html") with its entries; any other page as it is. */
export function logPage(page, html, entries) {
  const found = Object.entries(PAGES).find(([, p]) => p.page === page);
  if (!found) return html;
  const [lang, { works }] = found;
  const list = entries.map(({ id, at, works: worksToday, words }) => {
    const { title, body } = words[lang];
    const status = worksToday ? `<span class="st st-today">${works}</span>` : "";
    return `      <li><article class="log-entry" id="${id}" aria-labelledby="${id}-t">
        <p class="log-meta"><time datetime="${at.slice(0, 10)}">${day(at, lang)}</time>${status}</p>
        <h2 id="${id}-t"><a href="${page}#${id}">${title}</a></h2>
        ${body.join("\n        ")}
      </article></li>
`;
  });
  return fill(html, `site/${page}`, list.join("\n"));
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The feed, in English: what a reader outside the site can show. */
export function logFeed(xml, entries) {
  const list = entries.map(({ id, at, words }) => {
    const { title, body } = words.en;
    const outside = body
      .join("\n        ")
      .replaceAll("<span data-os></span>", "Tlonix")
      .replace(/<button[^>]*class="cmd-copy"[^>]*>[^<]*<\/button>/g, "")
      .replace(/<div class="cmd">(.*?)<\/div>/gs, "$1")
      .replace(/ (href|src)="(?![a-z]+:)([^"]+)"/g, ` $1="${ORIGIN}$2"`);
    const url = `${ORIGIN}log.html#${id}`;
    return `  <entry>
    <title>${title}</title>
    <link rel="alternate" type="text/html" href="${url}"/>
    <id>${url}</id>
    <published>${at}</published>
    <updated>${at}</updated>
    <content type="html">${escape(outside)}</content>
  </entry>
`;
  });
  return fill(xml, "site/log.xml", list.join("")).replace(
    /<updated>[^<]*/,
    `<updated>${entries[0].at}`,
  );
}
