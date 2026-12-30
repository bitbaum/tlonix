import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { LOG_PAGES, logFeed, logPage, readEntries } from "./lib/log.mjs";

const SITE = join(import.meta.dirname, "..", "site");
const read = (file: string) => readFileSync(join(SITE, file), "utf8");
const entries = readEntries(SITE);

describe("the log", () => {
  it("has every entry on every page once, newest first", () => {
    expect(entries.length).toBeGreaterThan(30);
    const times = entries.map((e) => e.at);
    expect(times).toEqual([...times].sort().reverse());
    for (const page of LOG_PAGES) {
      const html = logPage(page, read(page), entries);
      const ids = [...html.matchAll(/<article class="log-entry" id="([^"]+)"/g)].map((m) => m[1]);
      expect(ids, page).toEqual(entries.map((e) => e.id));
    }
  });

  it("writes the day as each language does", () => {
    const online = entries.filter((e) => e.id === "online");
    const line = (page: string) => logPage(page, read(page), online);
    expect(line("log.html")).toContain(">18 December 2026</time>");
    expect(line("de/log.html")).toContain(">18. Dezember 2026</time>");
    expect(line("fr/log.html")).toContain(">18 décembre 2026</time>");
    expect(line("es/log.html")).toContain(">18 de diciembre de 2026</time>");
    expect(line("pt-BR/log.html")).toContain(">18 de dezembro de 2026</time>");
    expect(line("ru/log.html")).toContain(">18 декабря 2026 г.</time>");
    expect(line("ja/log.html")).toContain(">2026年12月18日</time>");
    expect(line("zh/log.html")).toContain(">2026年12月18日</time>");
    expect(line("ko/log.html")).toContain(">2026년 12월 18일</time>");
  });

  it("gives a feed whose links work outside the site", () => {
    const feed = logFeed(read("log.xml"), entries);
    expect(feed.match(/<entry>/g)).toHaveLength(entries.length);
    expect(feed).toContain(`<updated>${entries[0]?.at}</updated>\n  <author>`);
    expect(feed).not.toMatch(/href="(?!https?:)/);
    expect(feed).not.toMatch(/data-os|cmd-copy/);
  });

  it("refuses an entry without a language, and two with one id", () => {
    const site = mkdtempSync(join(tmpdir(), "log-"));
    cpSync(join(SITE, "log"), join(site, "log"), { recursive: true });
    const entry = JSON.parse(read("log/2026-12-18-online.json"));
    const put = (name: string, e: unknown) =>
      writeFileSync(join(site, "log", name), JSON.stringify(e));
    put("2026-12-19-online.json", { ...entry, at: "2026-12-19T12:00:00Z" });
    expect(() => readEntries(site)).toThrow("two entries have one id");
    put("2026-12-19-online.json", {
      ...entry,
      at: "2026-12-19T12:00:00Z",
      words: { ...entry.words, fr: undefined },
    });
    expect(() => readEntries(site)).toThrow("nothing in fr");
  });
});
