// The keys: held or tapped, changed by the person, and what they open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { heldBySystem, HoldOrTap, KEYS, keyNow, keysNow, known, openKey, ours } from "../server/keys.mjs";

test("held: talk and let go. Tapped: tap again. A key that repeats is one press", () => {
  let t = 0;
  const did = [];
  const k = new HoldOrTap({ press: () => did.push("press"), release: () => did.push("release"), tap: () => did.push("tap"), now: () => t });
  k.pressed();
  for (t = 400; t < 3000; t += 40) k.pressed(); // the keyboard repeating
  k.released();
  assert.deepEqual(did, ["press", "release"]);
  did.length = 0;
  t = 5000;
  k.pressed();
  t += 120;
  k.released();
  t += 2000;
  k.pressed();
  t += 90;
  k.released();
  assert.deepEqual(did, ["press", "tap", "press", "tap"]);
  // A desktop that never says a key was let go: the next press still counts.
  did.length = 0;
  t += 5000;
  k.pressed();
  t += 3000;
  k.pressed();
  assert.deepEqual(did, ["press", "press"]);
});

test("the page shows the key a person changed, and leaves out one they took away", () => {
  const rc = "[kwin]\nOverview=Meta+Tab,Meta+W,Toggle Overview\nShow Desktop=none,Meta+D,Peek\nExpose=Ctrl+F9\\tMeta+F9,x,y\n\n[kwin][$Other]\nOverview=Alt+X,,\n\n[services][com.tlonix.sky.desktop]\n_launch=Meta+Shift+Y\n";
  assert.equal(keyNow(rc, ["kwin", "Overview"]), "Meta+Tab");
  assert.equal(keyNow(rc, ["kwin", "Show Desktop"]), "");
  assert.equal(keyNow(rc, ["kwin", "Expose"]), "Ctrl+F9");
  assert.equal(keyNow(rc, ["kwin", "Expose"], "Meta+F9"), "Meta+F9");
  assert.equal(keyNow(rc, ["services", "com.tlonix.sky.desktop", "_launch"]), "Meta+Shift+Y");
  assert.equal(keyNow(rc, ["kwin", "Window Close"]), undefined);
  // One idea with a number: the first key says what the others are.
  const go = "[kwin]\nTlonix go to desktop 1=Meta+Alt+Shift+1,none,x\n";
  assert.equal(keyNow(go, ["kwin", "Tlonix go to desktop 1"], "Meta+Ctrl+1…4"), "Meta+Alt+Shift+1…4");
  assert.equal(keyNow(go.replace("Shift+1", "Home"), ["kwin", "Tlonix go to desktop 1"], "Meta+Ctrl+1…4"), "Meta+Alt+Home");
});

test("one list: on Tlonix the keys are Plasma's own, elsewhere Virgil registers them", async () => {
  const keys = [...Object.values(KEYS.actions), ...KEYS.kept].map((k) => k.key);
  assert.equal(new Set(keys).size, keys.length);
  const none = heldBySystem({}, "/nonexistent");
  const all = heldBySystem({ TLONIX_GUIDE_SHORTCUTS: "declarative" }, "/nonexistent");
  // Tlonix, with Virgil from Home Manager: the apps' keys are there, his are not.
  const mixed = heldBySystem({}, "/");
  assert.deepEqual(ours(mixed), []);
  assert.deepEqual(known("virgil", KEYS.actions.virgil, mixed), ["kwin", "Tlonix Guide"]);
  assert.deepEqual(known("terminal", KEYS.actions.terminal, mixed), ["services", "tlonix-terminal-key.desktop", "_launch"]);
  assert.deepEqual(ours(all), []);
  assert.deepEqual(ours(none).map((k) => k.id), ["sheet", "terminal", "browser", "files", "music", "settings"]);
  assert.ok(!JSON.stringify(ours(none)).includes("'"), "the list goes into a script between single quotes");
  assert.deepEqual(known("virgilSpeak", KEYS.actions.virgilSpeak, all), ["kwin", "Tlonix Guide (Speak)"]);
  assert.deepEqual(known("virgil", KEYS.actions.virgil, all), ["services", "tlonix-virgil.desktop", "_launch"]);
  assert.deepEqual(known("virgil", KEYS.actions.virgil, none), ["kwin", "Tlonix Guide"]);
  const shown = await keysNow({ file: "/nonexistent", chosen: { virgil: "Meta+J" } });
  assert.equal(shown[0].keys[0].key, "Meta+J");
  assert.ok(shown.find((g) => g.name === "Windows").keys.length > 5);
  // The tiles are a part of Tlonix: elsewhere their keys would do nothing.
  assert.ok(!JSON.stringify(shown).includes("Tiles"));
  const there = await keysNow({ file: "/nonexistent", held: { virgil: true, apps: true } });
  assert.ok(there.find((g) => g.name === "Tiles").keys.some((k) => k.key === "Meta+Alt+N"));
  assert.ok(there.find((g) => g.name === "Windows").keys.some((k) => k.key === "Meta+Alt+T"));
  assert.equal(there.find((g) => g.name === "Workspaces").keys.filter((k) => k.key.includes("1…4")).length, 2);
  assert.ok(!JSON.stringify(shown).includes("1…4"));
  assert.ok(!JSON.stringify(shown).includes("Ctrl+C"), "how Ctrl+C copies is Tlonix's own terminal");
});

test("a key opens the person's own browser, and says so when there is none", async () => {
  const ran = [];
  const start = (cmd, args) => {
    ran.push(args.slice(args.indexOf("--") + 1).join(" "));
    const p = new EventEmitter();
    setImmediate(() => p.emit("exit", 0));
    return p;
  };
  const apps = async () => [{ name: "Firefox", file: "/a/firefox.desktop" }, { name: "Terminal", file: "/a/tlonix-terminal.desktop" }];
  await openKey("browser", { apps, start, query: async () => "firefox.desktop" });
  await openKey("terminal", { apps, start });
  await openKey("music", { apps, start });
  assert.deepEqual(ran, ["kioclient exec /a/firefox.desktop", "kioclient exec /a/tlonix-terminal.desktop", "tlonix-music"]);
  await assert.rejects(() => openKey("browser", { apps, start, query: async () => "" }), /No browser/);
  await assert.rejects(() => openKey("terminal", { apps: async () => [], start }), /no app for terminal/);
  await assert.rejects(() => openKey("rm", { apps, start }), /no key/);
});
