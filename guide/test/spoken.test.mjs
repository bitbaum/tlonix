// What people say to their computer: done at once when it is plain, passed on
// when it is not. The sentences are in spoken.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { loadMoods } from "../server/moods.mjs";
import { clauses, moved, read, short, unfold } from "../shared/reflex.mjs";

const table = JSON.parse(readFileSync(new URL("./spoken.json", import.meta.url), "utf8"));
const cat = loadCatalogue();
const apps = ["firefox", "terminal", "telegram"];
const ctx = (first = "en") => ({ settings: cat.settings, moods: loadMoods(cat).list, knows: (n) => apps.includes(n.toLowerCase()), first });
const contexts = Object.fromEntries(["en", "de", "fr", "es", "pt"].map((l) => [l, ctx(l)]));

test("plain words are understood without a model, in five languages", () => {
  const wrong = [];
  for (const [lang, say, want] of table.one) {
    const got = short(read(say, contexts[lang]));
    if (got !== want) wrong.push(`${lang} "${say}": ${got}, not ${want}`);
  }
  assert.deepEqual(wrong, [], `${wrong.length} of ${table.one.length}:\n${wrong.join("\n")}`);
});

test("the language of the computer does not have to be the one spoken", () => {
  const wrong = [];
  for (const [lang, say, want] of table.one) {
    const got = short(read(say, contexts[lang === "en" ? "de" : "en"]));
    // Passed on is fine; done wrongly is not.
    if (got !== want && got !== "ask") wrong.push(`${lang} "${say}": ${got}, not ${want}`);
  }
  assert.deepEqual(wrong, [], wrong.join("\n"));
});

test("anything less plain goes to a model", () => {
  const wrong = [];
  for (const [lang, say] of table.ask)
    for (const first of ["en", lang]) {
      const got = short(read(say, contexts[first]));
      if (got !== "ask") wrong.push(`${lang} "${say}": ${got}`);
    }
  assert.deepEqual(wrong, [], wrong.join("\n"));
});

test("a sentence is acted on while it is still being said", () => {
  for (const { say, does } of table.while) {
    const words = say.split(" ");
    const got = [];
    let done = 0;
    for (let i = 1; i <= words.length; i++) {
      const ended = i === words.length;
      const r = unfold(words.slice(0, i).join(" "), contexts.en, { ended, skip: done });
      for (const a of r.acts) got.push([short(a.action), i]);
      done = r.done;
      if (ended && r.rest) got.push(["ask", i]);
    }
    assert.deepEqual(got, does, say);
  }
});

test("what follows something unclear belongs to it", () => {
  const r = unfold("tell Anna to come and open the window and turn off the bluetooth", contexts.en, { ended: true });
  assert.deepEqual(r.acts, []);
  assert.equal(r.rest, "tell Anna to come and open the window and turn off the bluetooth");
  const s = unfold("darker, and find me a film with black and white pictures", contexts.en, { ended: true });
  assert.deepEqual(s.acts.map((a) => short(a.action)), ["brightness-"]);
  assert.equal(s.rest, "find me a film with black and white pictures");
});

test("numbers are not taken apart", () => {
  assert.deepEqual(clauses("temporizador de vinte e cinco minutos").map((c) => c.text), ["temporizador de vinte e cinco minutos"]);
  assert.equal(short(read("temporizador de vinte e cinco minutos", contexts.pt)), "timer=1500");
  assert.equal(short(read("temporizador de treinta y cinco minutos", contexts.es)), "timer=2100");
  assert.equal(short(read("Timer auf fünfundzwanzig Minuten", contexts.de)), "timer=1500");
  assert.equal(short(read("timer for an hour and a half", contexts.en)), "timer=5400");
  assert.equal(short(read("timer for half an hour", contexts.en)), "timer=1800");
  assert.equal(short(read("timer for one hour twenty minutes", contexts.en)), "timer=4800");
  assert.deepEqual(clauses("wake me at 6.45 and play jazz").map((c) => c.text), ["wake me at 6.45", "play jazz"]);
});

test("a step is felt the same from anywhere, and never leaves a black screen", () => {
  const b = cat.byId.get("brightness");
  assert.ok(moved(b, 80, -1) < 65 && moved(b, 80, -1) > 50);
  assert.ok(moved(b, 20, -1) >= 14 && moved(b, 20, -1) < 20);
  assert.equal(moved(b, 6, -1, "lot"), 5);
  assert.equal(moved(b, 3, -1), 3);
  assert.equal(moved(b, 100, 1), 100);
  const t = cat.byId.get("textSize");
  assert.equal(moved(t, 10, 1), 11);
  assert.equal(moved(t, 10, 1, "bit"), 11);
  assert.equal(moved(t, 20, 1), 20);
  const v = cat.byId.get("volume");
  assert.equal(moved(v, 50, -1, "bit"), 45);
});

test("a time goes on over an 'and', also while it is being said", () => {
  const all = (say, l = "en") => unfold(say, contexts[l], { ended: true });
  for (const [l, say, want] of [
    ["en", "timer for two hours and ten minutes", 7800],
    ["en", "timer for one hour, twenty five minutes", 5100],
    ["de", "Timer auf zwei Stunden und zehn Minuten", 7800],
    ["fr", "minuteur de deux heures et dix minutes", 7800],
    ["es", "temporizador de dos horas y diez minutos", 7800],
    ["pt", "temporizador de duas horas e dez minutos", 7800],
  ]) {
    const r = all(say, l);
    assert.deepEqual([r.acts.map((a) => short(a.action)), r.rest], [[`timer=${want}`], ""], say);
  }
  assert.deepEqual(all("timer for ten minutes and volume 20").acts.map((a) => short(a.action)), ["timer=600", "volume=20"]);
  for (const part of ["timer for two hours and", "timer for two hours and ten", "timer for two hours and twenty five"]) assert.deepEqual(unfold(part, contexts.en).acts, [], part);
  assert.deepEqual(unfold("timer for two hours and louder", contexts.en).acts.map((a) => short(a.action)), ["timer=7200"]);
});

test("'no warmer' takes back and does, but only when there is something to take back", () => {
  const does = (say, ctx) => unfold(say, ctx, { ended: true }).acts.map((a) => short(a.action));
  assert.deepEqual(does("no warmer", contexts.en), []);
  assert.deepEqual(does("no warmer", { ...contexts.en, last: true }), ["no", "warmth+"]);
  assert.deepEqual(does("nein wärmer", { ...contexts.de, last: true }), ["no", "warmth+"]);
  assert.deepEqual(does("no idea", { ...contexts.en, last: true }), []);
});

test("one clause that is not exact enough does not stop the plain ones", () => {
  const r = unfold("dark, and bigger text", contexts.en, { ended: true });
  assert.deepEqual([r.acts.map((a) => short(a.action)), r.rest], [["textSize+"], "dark"]);
  assert.deepEqual(unfold("dark, and bigger text", contexts.en).acts, []); // still being said: "dark mode"?
});
