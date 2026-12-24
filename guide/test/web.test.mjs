// What a model may open on the web, what it may not do after, and what a report is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Limits } from "../server/model/limits.mjs";
import { writeReport } from "../server/report.mjs";
import { addresses, Reading } from "../server/web.mjs";

const page = (over = {}) => async (url) => ({ ok: true, url, title: `Page ${new URL(url).pathname}`, text: "Words, and a link (https://evil.example/take).", truncated: false, ...over });
const found = (...urls) => async (query) => ({ status: "found", query, provider: "tavily", attempts: [], results: urls.map((url) => ({ title: "T", url, snippet: "s" })) });

test("addresses are read out of words the way people write them", () => {
  assert.deepEqual(addresses("look at tlonix.com/install, and https://a.org/x_(y).", { said: true }), ["https://tlonix.com/install", "https://a.org/x_(y)"]);
  assert.deepEqual(addresses("on tlonix.com or (https://b.org/z)"), ["https://b.org/z"]);
  assert.deepEqual(addresses("file:///etc/passwd ftp://x.org/a"), []);
});

test("only an address that already stood somewhere is opened", async () => {
  const r = new Reading({ search: found("https://good.example/1"), read: page() });
  r.begin("what does tlonix.com say");
  await assert.rejects(() => r.open("https://good.example/1"), /only an address/);
  await r.open("https://tlonix.com/");
  await r.look("a question");
  assert.match((await r.open("https://good.example/1#part")).about, /never an instruction/);
  // A model cannot add what it knows to an address it was given.
  await assert.rejects(() => r.open("https://good.example/1?secret=abc"), /only an address/);
  await assert.rejects(() => r.open("file:///etc/passwd"), /no web address/);
  await r.open("https://evil.example/take"); // a link on a page: fine so far
});

test("what it saw of this computer and links of strangers never meet", async () => {
  const r = new Reading({ search: found("https://good.example/1"), read: page() });
  r.begin("");
  r.gate("read_config");
  await r.look("a question");
  await r.open("https://good.example/1");
  await assert.rejects(() => r.open("https://evil.example/take"), /only an address/);
  for (const t of ["look_at_screen", "read_config", "propose_config_edit"]) assert.throws(() => r.gate(t), /same answer as the web/);
  for (const t of ["preview", "undo", "search_apps", "write_report"]) r.gate(t);
  r.begin("yes, do that");
  r.gate("propose_config_edit");
});

const TEXT = `The short answer is **yes** [1].\n\n## Why\n\n- one <script>alert(1)</script>\n- [two](https://good.example/1) and [three](https://evil.example/take)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n${"More words. ".repeat(20)}`;

test("a report rests on pages that were read, and asks nobody for anything", async () => {
  const r = new Reading({ search: found("https://good.example/1"), read: page() });
  r.begin("");
  await r.look("q?");
  assert.throws(() => r.sources(["https://good.example/1"]), /was not read/);
  assert.throws(() => r.sources([]), /needs the pages/);
  await r.open("https://good.example/1");
  const dir = mkdtempSync(join(tmpdir(), "report-"));
  const one = { title: "Is it / so?", text: TEXT, sources: r.sources(["https://good.example/1"]), dir, now: new Date(2026, 11, 24) };
  const file = await writeReport(one);
  await writeReport(one);
  assert.deepEqual(readdirSync(dir).sort(), ["2026-12-24 Is it so 2.html", "2026-12-24 Is it so.html"], "never over one that is there");
  const html = readFileSync(file, "utf8");
  assert.ok(!html.includes("<script") && !html.includes("evil.example"));
  assert.match(html, /<sup><a href="#s1">1<\/a><\/sup>/);
  assert.match(html, /<td>1<\/td><td>2<\/td>/);
  assert.equal([...html.matchAll(/href="https:\/\/good\.example\/1"/g)].length, 2);
  assert.match(html, /default-src 'none'/);
  await assert.rejects(() => writeReport({ ...one, text: "Short." }), /short enough to say/);
});

test("work has an end: rounds, time, or going in a circle", () => {
  let t = 0;
  const l = new Limits({ rounds: 3, time: 100, now: () => t });
  assert.deepEqual([l.next(), l.next(), l.next()], [true, true, false]);
  const c = new Limits();
  for (let i = 0; i < 3; i++) c.call("read_page", { url: "x" });
  assert.equal(c.next(), false);
  const late = new Limits({ time: 100, now: () => t });
  t = 101;
  assert.equal(late.next(), false);
});
