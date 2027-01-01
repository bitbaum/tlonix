// Web apps: one menu entry of the person's own, added and removed at once,
// opened in a window of its own by whatever can do that on this machine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { access, chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WEB_APPS } from "../server/apps.mjs";
import { addedWebApps, addStandardApps, addWebApp, appPage, desktopEntry, localClient, nameWindow, ownWindow, removeWebApp, webLaunch, windowName } from "../server/webapps.mjs";

test("every web app has a page of its own and says who makes it", () => {
  assert.ok(WEB_APPS.length >= 5);
  for (const a of WEB_APPS) {
    assert.match(a.id, /^[a-z0-9-]+$/, a.id);
    assert.match(a.web, /^https:\/\//, a.id);
    assert.ok(a.maker && a.summary, a.id);
  }
  for (const id of ["whatsapp-web", "loki", "orangecat"]) assert.ok(WEB_APPS.some((a) => a.id === id), id);
});

test("added, listed and removed as one desktop entry that names the command, not a store path", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), "webapps-")), "applications");
  assert.deepEqual(await addedWebApps(dir), []);
  const r = await addWebApp("loki", dir);
  assert.match(r.sentence, /Loki/);
  const text = await readFile(join(dir, "tlonix-web-loki.desktop"), "utf8");
  assert.match(text, /^Exec=tlonix-guide web loki$/m);
  assert.match(text, /^StartupWMClass=tlonix-web-loki$/m);
  assert.doesNotMatch(text, /\/nix\/store/);
  assert.deepEqual(await addedWebApps(dir), ["loki"]);
  await removeWebApp("loki", dir);
  assert.deepEqual(await addedWebApps(dir), []);
  await assert.rejects(() => addWebApp("../../etc/passwd", dir));
});

test("a desktop entry cannot be broken by a line break in its words", () => {
  const e = desktopEntry({ id: "x", name: "A\nExec=evil", summary: "s" });
  assert.equal(e.split("\n").filter((l) => l.startsWith("Exec=")).length, 1);
});

test("opened as an app window by a Chromium-family browser, else Virgil's own window, else the browser", async () => {
  const bin = await mkdtemp(join(tmpdir(), "bin-"));
  const none = await webLaunch("loki", { PATH: bin, TLONIX_GUIDE_SHELL: "/x/tlonix-guide-shell" });
  assert.equal(none.cmd, "/x/tlonix-guide-shell");
  assert.deepEqual(none.args.slice(0, 3), ["--web", "https://loki.orangecat.ch/loki", "tlonix-web-loki"]);
  assert.equal((await webLaunch("loki", { PATH: bin })).cmd, "xdg-open");
  await writeFile(join(bin, "chromium"), "#!/bin/sh\n");
  await chmod(join(bin, "chromium"), 0o755);
  const chromium = await webLaunch("loki", { PATH: bin });
  assert.equal(chromium.cmd, join(bin, "chromium"));
  assert.deepEqual(chromium.args, ["--app=https://loki.orangecat.ch/loki", "--class=tlonix-web-loki"]);
});

test("our own apps arrive once, with their own icons, and one that was removed stays removed", async () => {
  const home = await mkdtemp(join(tmpdir(), "standard-"));
  const dir = join(home, "applications");
  const file = join(home, "state", "standard-apps");
  const ours = WEB_APPS.filter((a) => a.category === "bitbaum").map((a) => a.id);
  assert.deepEqual(await addStandardApps(file, dir), ours);
  assert.deepEqual((await addedWebApps(dir)).sort(), [...ours].sort());
  for (const id of ours) assert.match(await readFile(join(dir, `tlonix-web-${id}.desktop`), "utf8"), new RegExp(`^Icon=tlonix-web-${id}$`, "m"), `${id} has no icon in guide/icons`);
  const shortcut = join(dir, "tlonix-web-loki.desktop");
  const generated = await readFile(shortcut, "utf8");
  await writeFile(shortcut, generated.split("Actions=")[0].replace(/^(Comment=.*)\.$/m, "$1"));
  await addStandardApps(file, dir);
  assert.equal(await readFile(shortcut, "utf8"), generated);
  await writeFile(shortcut, "custom");
  await addStandardApps(file, dir);
  assert.equal(await readFile(shortcut, "utf8"), "custom");
  await removeWebApp("loki", dir);
  await assert.rejects(access(join(home, "icons/hicolor/scalable/apps/tlonix-web-loki.svg")));
  assert.deepEqual(await addStandardApps(file, dir), []);
  assert.ok(!(await addedWebApps(dir)).includes("loki"));
});

test("another program that wants a web app gone is not the person: they are asked first", async () => {
  const { runTool } = await import("../server/model/tools.mjs");
  const gone = [];
  const doing = { webapp: async (n) => (n === "OrangeCat" ? "orangecat" : undefined), unadd: async (n) => (n === "OrangeCat" ? (gone.push(n), { sentence: "Removed OrangeCat." }) : null) };
  const system = { propose: async () => ({ id: "p", sentence: "Remove x" }), build: async () => {} };
  const go = (outside, yes, value = "OrangeCat") => runTool("propose_system_change", { kind: "remove", value }, { system, doing, outside: () => outside, confirm: async (q) => (asked.push(q.lines[0]), yes) });
  const asked = [];
  await assert.rejects(() => go(true, false), /did not say yes/);
  assert.deepEqual([gone, asked], [[], ["OrangeCat"]]);
  await go(true, true);
  await go(false, false);
  assert.deepEqual([gone.length, asked.length], [2, 2], "the person's own word to Virgil is enough");
  assert.ok((await go(true, false, "gimp")).proposed, "a program waits for its yes as before");
});

test("a window has its name where the icon is there already and read-only, as every copy was on a Tlonix machine", async () => {
  const dir = join(await mkdtemp(join(tmpdir(), "again-")), "applications");
  await addWebApp("loki", dir);
  const icon = join(dir, "../icons/hicolor/scalable/apps/tlonix-web-loki.svg");
  const entry = join(dir, "brave-loki.orangecat.ch__-Default.desktop");
  const ours = await readFile(icon);
  for (const before of [ours, "<svg/>"]) {
    await rm(icon);
    await writeFile(icon, before, { mode: 0o444 });
    await rm(entry, { force: true });
    await nameWindow("loki", "/x/bin/brave", dir);
    assert.match(await readFile(entry, "utf8"), /^Icon=tlonix-web-loki$/m);
    assert.deepEqual(await readFile(icon), ours, "and it is the guide's own of today");
  }
});

test("the desktop is told of new icons, once for all of them, and of nothing else", async () => {
  const home = await mkdtemp(join(tmpdir(), "told-"));
  const dir = join(home, "applications");
  let told = 0;
  const tell = async () => { told++; };
  await addStandardApps(join(home, "state", "standard-apps"), dir, tell);
  assert.equal(told, 1);
  await addWebApp("loki", dir, tell);
  await nameWindow("loki", "/x/bin/brave", dir, undefined, tell);
  assert.equal(told, 1, "these it has seen");
  await removeWebApp("loki", dir);
  await nameWindow("loki", "/x/bin/brave", dir, undefined, tell);
  assert.equal(told, 2);
});

test("a browser's own name for the window leads to the app's icon, stays out of the menu and goes with the app", async () => {
  // Read from Brave itself, on a hidden desktop: --class is not taken on Wayland.
  assert.equal(windowName("brave", "http://localhost:8931/"), "brave-localhost__-Default");
  const dir = join(await mkdtemp(join(tmpdir(), "names-")), "applications");
  await addWebApp("loki", dir);
  await nameWindow("loki", "/x/bin/brave", dir);
  await nameWindow("loki", "/x/bin/brave", dir, "https://loki.orangecat.ch/compute?add=code");
  for (const f of ["brave-loki.orangecat.ch__loki-Default.desktop", "brave-loki.orangecat.ch__compute-Default.desktop"]) {
    const text = await readFile(join(dir, f), "utf8");
    assert.match(text, /^Icon=tlonix-web-loki$/m);
    assert.match(text, /^NoDisplay=true$/m);
  }
  assert.deepEqual(await addedWebApps(dir), ["loki"]);
  await nameWindow("loki", "/x/tlonix-guide-shell", dir);
  await removeWebApp("loki", dir);
  await assert.rejects(access(join(dir, "brave-loki.orangecat.ch__compute-Default.desktop")));
  await assert.rejects(access(join(dir, "brave-loki.orangecat.ch__loki-Default.desktop")));
});

test("Loki opens the full workspace even with the local guide running", async () => {
  const bin = await mkdtemp(join(tmpdir(), "loki-window-"));
  await writeFile(join(bin, "brave"), "#!/bin/sh\n", { mode: 0o755 });
  const env = { PATH: bin, TLONIX_GUIDE_SHELL: "/x/shell" };
  assert.equal(ownWindow("loki", env), null);
  assert.equal(localClient("loki"), false);
  assert.equal(localClient("loki", "local"), true);
  assert.equal(localClient("orangecat"), true);
  assert.equal(appPage("loki", "https://example.com"), undefined);
  const home = await webLaunch("loki", env);
  assert.equal(home.cmd, join(bin, "brave"));
  assert.deepEqual(home.args, ["--app=https://loki.orangecat.ch/loki", "--class=tlonix-web-loki"]);
  const compute = await webLaunch("loki", env, appPage("loki", "compute"));
  assert.equal(compute.args[0], "--app=https://loki.orangecat.ch/compute");
  const entry = desktopEntry(WEB_APPS.find((a) => a.id === "loki"));
  assert.match(entry, /^Actions=Compute;$/m);
  assert.doesNotMatch(entry, /LocalChats|web loki local/);
  assert.match(entry, /^Exec=tlonix-guide web loki compute$/m);
});
