// What coding helpers may reach, in Virgil's window: he shows what `tlonix
// safety` says, tightens at once, and opens up only after the person's yes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Helpers, inWords } from "../server/helpers.mjs";
import { runTool } from "../server/model/tools.mjs";

const LEVELS = ["open", "protected", "locked"].map((id) => ({ id, name: id[0].toUpperCase() + id.slice(1), means: [`${id} means`], stillPossible: [`${id} leaves`] }));

function stand({ level = "protected", folders = [], says } = {}) {
  const s = { level, folders, calls: [], asked: [], told: [], yes: true };
  s.helpers = new Helpers({
    find: async () => (s.missing ? null : "/bin/tlonix"),
    changed: (v) => s.told.push(v.level),
    run: async (_cmd, args) => {
      s.calls.push(args);
      if (says) return says;
      if (args[1] === "set") [s.level, s.folders] = [args[2], args.slice(3, -1).length ? args.slice(3, -1) : s.folders];
      return JSON.stringify({ level: s.level, folders: s.folders, levels: LEVELS, weak: [], notes: ["a note"], running: args[1] === "set" ? 2 : undefined });
    },
  });
  s.do = (args, more = {}) => runTool("coding_helpers", args, { helpers: s.helpers, confirm: async (q) => (s.asked.push(q), s.yes), ...more });
  return s;
}

test("tighter holds at once, and those at work are counted", async () => {
  const s = stand({ level: "open" });
  const r = await s.do({ do: "set", level: "protected" });
  assert.equal(s.level, "protected");
  assert.deepEqual(s.asked, []);
  assert.deepEqual(s.told, ["protected"]);
  assert.match(r.said, /Protected\. 2 that are at work already keep the old level/);
  assert.deepEqual(r.stillPossible, ["protected leaves"]);
});

test("looser waits for the yes, and shows what stays possible", async () => {
  const s = stand({ level: "locked" });
  s.yes = false;
  await assert.rejects(s.do({ do: "set", level: "open" }), /did not say yes/);
  assert.equal(s.level, "locked");
  assert.ok(s.asked[0].lines.includes("open leaves"));
  s.yes = true;
  await s.do({ do: "set", level: "open" });
  assert.equal(s.level, "open");
});

test("one more folder while locked is an opening; the same ones are not", async () => {
  const s = stand({ level: "locked", folders: ["Projects"] });
  await s.do({ do: "set", level: "locked", folders: ["~/Projects/"] });
  assert.equal(s.asked.length, 0);
  await s.do({ do: "set", level: "locked", folders: ["Projects", "Letters"] });
  assert.equal(s.asked.length, 1);
  assert.deepEqual(s.calls.at(-1), ["safety", "set", "locked", "Projects", "Letters", "--json"]);
});

test("after reading what others wrote, even tighter is asked first", async () => {
  const s = stand({ level: "open" });
  s.yes = false;
  await assert.rejects(s.do({ do: "set", level: "locked" }, { outside: () => true }), /did not say yes/);
  assert.equal(s.level, "open");
});

test("the command's own refusal is passed on; a level that cannot be read is no reason to open up", async () => {
  const s = stand({ says: JSON.stringify({ error: "coding-safety.json cannot be understood" }) });
  assert.match((await s.do({ do: "see" })).said, /cannot be understood/);
  s.yes = false;
  await assert.rejects(s.do({ do: "set", level: "open" }), /did not say yes/);
  await assert.rejects(s.helpers.set("protected"), /cannot be understood/);
  await assert.rejects(s.helpers.set("locked", ["--json"]), /dash/);
});

test("what the command says after a change is said as it is", () => {
  const words = ["Coding helpers: Protected, for those that start from now on.", "Work from Loki follows at once."];
  assert.equal(inWords({ level: "protected", folders: [], levels: LEVELS, running: 2, words }), words.join(" "));
});

test("a Tlonix without the setting says so", async () => {
  const s = stand();
  s.missing = true;
  assert.match((await s.do({ do: "see" })).said, /next update/);
  await assert.rejects(s.do({ do: "set", level: "locked" }), /next update/);
  assert.match(inWords({ level: "locked", folders: [], levels: LEVELS }), /until you name the folders/);
});
