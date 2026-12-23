// The keys: held or tapped, changed by the person, and what they open.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { HoldOrTap, KEYS, keyNow, keysNow, openKey, ours } from "../server/keys.mjs";

test("held: talk and let go. Tapped: tap again. A key that repeats is one press", () => {
  let t = 0;
  const did = [];
  const k = new HoldOrTap({ press: () => did.push("press"), release: () => did.push("release"), now: () => t });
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
  assert.deepEqual(did, ["press", "press"]);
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
  assert.equal(keyNow(rc, ["services", "com.tlonix.sky.desktop", "_launch"]), "Meta+Shift+Y");
  assert.equal(keyNow(rc, ["kwin", "Window Close"]), undefined);
});

test("no two keys are the same, and none of ours is taken by Plasma", async () => {
  const keys = KEYS.groups.flatMap((g) => g.keys.map((k) => k.key));
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual(ours().map((k) => k.id), ["keys", "terminal", "browser", "music"]);
  assert.ok(!JSON.stringify(ours()).includes("'"), "the list goes into a script between single quotes");
  assert.equal((await keysNow({ file: "/nonexistent", chosen: { "Tlonix Guide": "Meta+J" } }))[0].keys[0].key, "Meta+J");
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
