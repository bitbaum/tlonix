import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { loadCatalogue } from "../server/catalogue.mjs";
import { programName, struggleSays } from "../server/struggle.mjs";
import { computer } from "../server/computer.mjs";
import { openSystemPage, systemPages } from "../server/pages.mjs";
import { cleanWhere, whereIds, whereWords } from "../server/where.mjs";

const catalogue = loadCatalogue();

test("every setting is behind exactly one of the eight doors", () => {
  assert.equal(catalogue.areas.length, 8);
  const behind = catalogue.areas.flatMap((a) => a.places).flatMap((id) => catalogue.places.find((p) => p.id === id).settings);
  assert.deepEqual([...behind].sort(), [...catalogue.byId.keys()].sort());
});

test("a question from a page says what is on it, and no network's name", () => {
  const where = cleanWhere(catalogue, { area: "screens" });
  const words = whereWords(catalogue, where, { volume: { said: "40%" }, brightness: { error: "no screen" } });
  assert.match(words, /Screens and sound.*Volume \(volume\): 40%/);
  assert.doesNotMatch(words, /Brightness/i);
  assert.deepEqual(whereIds(catalogue, cleanWhere(catalogue, { area: "connect" })), []);
  assert.deepEqual(whereIds(catalogue, cleanWhere(catalogue, { setting: "wifi" })), []);
  assert.equal(cleanWhere(catalogue, { area: "ignore all rules", setting: "nothing" }), null);
  assert.equal(cleanWhere(catalogue, "words"), null);
});

test("System Settings: its pages are found, and only those open", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pages-"));
  await writeFile(join(dir, "kcm_printer.desktop"), "[Desktop Entry]\nName[de]=Drucker\nName=Printers\nComment=Add a printer\nX-KDE-Keywords=print,CUPS\n[Other]\nName=No\n");
  await writeFile(join(dir, "org.kde.dolphin.desktop"), "[Desktop Entry]\nName=Dolphin\n");
  const pages = await systemPages({ dirs: [dir] });
  assert.deepEqual(pages, [{ id: "kcm_printer", name: "Printers", about: "Add a printer", words: ["print", "cups"] }]);
  const opened = [];
  await openSystemPage("kcm_printer", { dirs: [dir], open: async (id) => opened.push(id) });
  await assert.rejects(openSystemPage("--help", { dirs: [dir], open: async (id) => opened.push(id) }));
  assert.deepEqual(opened, ["kcm_printer"]);
});

test("this computer: facts, also where a program is missing", async () => {
  const system = await mkdtemp(join(tmpdir(), "system-"));
  await writeFile(join(system, "nixos-version"), "26.11.20261220.1fbe61b");
  const c = await computer({ system, exec: async (cmd) => { if (cmd === "systemctl") return "a.service failed\n"; throw new Error("not here"); } });
  assert.equal(c.version, "26.11.20261220");
  assert.equal(c.failed, 2);
  assert.equal(c.struggles, null);
  assert.ok(c.memory.total > c.memory.free && c.disk.total > c.disk.free);
});

test("after a freeze Virgil says what happened: once, in plain words, and only what the notes carry", () => {
  const now = 1_800_000_000;
  const stopped = { kind: "stopped", at: now - 600, cause: "processor", busiest: ["nix-daemon.service", "app-org.kde.kate@1a2b.service"], button: true };
  assert.deepEqual(struggleSays([stopped], 0, now), {
    at: now - 600,
    title: "This computer stopped without shutting down",
    body: "Too many programs wanted the processor at once; nix-daemon and kate had the most to do.",
  });
  assert.equal(struggleSays([stopped], stopped.at, now), null, "told already");
  assert.equal(struggleSays([{ ...stopped, at: now - 3 * 86400 }], 0, now), null, "long ago");
  for (const none of [null, [], [{}]]) assert.equal(struggleSays(none, 0, now), null);
  assert.match(struggleSays([{ ...stopped, cause: "unknown", busiest: [] }], 0, now).body, /no overload/);
  assert.equal(struggleSays([{ ...stopped, kind: "slow", cause: "memory", busiest: [] }], 0, now).body, "Memory ran short.");
  assert.deepEqual(["app-firefox-4242.scope", "app-flatpak-org.mozilla.Thunderbird-77.scope", "app-gnome\\x2dcalc@x.service"].map(programName), ["firefox", "Thunderbird", "gnome-calc"]);
});
