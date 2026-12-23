// Every setting has one place, and only a page the catalogue names is opened.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chmod, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventEmitter } from "node:events";
import { loadCatalogue } from "../server/catalogue.mjs";
import { openScreen } from "../server/screens.mjs";
import { runTool } from "../server/model/tools.mjs";

const cat = loadCatalogue();

test("every setting is in exactly one place, and pages are pages of System Settings", () => {
  for (const s of cat.settings) assert.ok(cat.placeOf.has(s.id), `${s.id} has no place`);
  for (const p of cat.places) {
    for (const page of [p.screen, ...Object.values(p.screens || {})].filter(Boolean)) assert.match(page, /^kcm_[a-z0-9_-]+$/);
    for (const id of Object.keys(p.screens || {})) assert.ok(p.settings.includes(id), `${p.id}: ${id}`);
  }
});

test("a setting's own page is opened, and nothing that is not a setting", async () => {
  const dir = await mkdtemp(join(tmpdir(), "screens-"));
  await writeFile(join(dir, "systemsettings"), "#!/bin/sh\n");
  await chmod(join(dir, "systemsettings"), 0o755);
  const started = [];
  const start = (cmd, args) => (started.push([cmd, ...args]), Object.assign(new EventEmitter(), { unref() {} }));
  const open = (id) => openScreen(cat, id, { env: { PATH: dir }, start });
  await open("tapToClick");
  await open("lockAfter");
  assert.deepEqual(started.map((s) => s[1]), ["kcm_touchpad", "kcm_screenlocker"]);
  await assert.rejects(open("kcm_users"), /no setting/);
  await assert.rejects(open("panelSize"), /no page/);
  assert.equal(started.length, 2);
});

test("a change by the model opens its place; so does being asked where", async () => {
  const shown = [];
  const events = new EventEmitter().on("show", (d) => shown.push(d.id));
  const state = { events, setting: (id) => cat.byId.get(id), check: async () => {}, preview: async () => ({ sentence: "Touchpad speed 0 → 0.3" }) };
  await runTool("preview", { changes: [{ id: "touchpadSpeed", value: 0.3 }] }, { state, catalogue: cat });
  const r = await runTool("show_setting", { id: "naturalScroll" }, { state, catalogue: cat });
  assert.deepEqual(shown, ["touchpadSpeed", "naturalScroll"]);
  assert.equal(r.shown, "Touchpad");
  assert.ok(r.also_there.includes("Tap to click"));
});
