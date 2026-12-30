// Creator-wand capabilities: all 14 Worlds + today/none aliases, desktop look,
// Klangy, declarative terminal switching, curated searchable creator
// app catalogue, strict nixpkgs validation, search_apps & list_worlds tools,
// and dual global shortcuts (Meta+Space + Ctrl+.).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { match } from "../shared/match.mjs";
import { CURATED_APPS, isAppName, isValidNixpkgAttr, resolveAppAttr, searchApps } from "../server/apps.mjs";
import { InvalidValue, loadCatalogue, validate } from "../server/catalogue.mjs";
import { drivers } from "../server/drivers.mjs";
import { loadMoods } from "../server/moods.mjs";
import { State } from "../server/state.mjs";
import { SystemChanges } from "../server/system.mjs";
import { runTool } from "../server/model/tools.mjs";

const cat = loadCatalogue();
const moods = loadMoods(cat);

test("Worlds support all 14 Worlds plus today/none aliases and desktop look choices", () => {
  const world = cat.byId.get("world");
  assert.equal(validate(world, "today"), "auto");
  assert.equal(validate(world, "auto"), "auto");
  assert.equal(validate(world, "none"), "drawn");
  assert.equal(validate(world, "drawn"), "drawn");
  for (const id of ["babel", "brutalist", "cathedral", "cyclical", "doorway", "forking", "foundry", "garden", "lake", "neurons", "playa", "playground", "rotorelief", "village"]) {
    assert.equal(validate(world, id), id);
  }
  const look = cat.byId.get("wallpaperLook");
  for (const mode of ["auto", "full", "calm", "still"]) {
    assert.equal(validate(look, mode), mode);
  }
});

test("Klangy and Terminal are first-class catalogue commands", () => {
  assert.equal(match(cat.settings, "open listening room", { limit: 1 })[0]?.setting.id, "listeningRoom");
  assert.equal(match(cat.settings, "open klangy", { limit: 1 })[0]?.setting.id, "listeningRoom");
  assert.equal(match(cat.settings, "play music", { limit: 1 })[0]?.setting.id, "listeningRoom");
  assert.equal(validate(cat.byId.get("listeningRoom"), "open"), "open");
  assert.equal(cat.byId.get("listeningRoom").keep, false);

  assert.equal(match(cat.settings, "switch terminal", { limit: 1 })[0]?.setting.id, "terminal");
  const term = cat.byId.get("terminal");
  assert.equal(term.level, "system");
  assert.deepEqual(term.options.map((o) => o.value), ["kitty-zellij", "ghostty", "alacritty", "wezterm", "konsole"]);
  for (const v of ["kitty-zellij", "ghostty", "alacritty", "wezterm", "konsole"]) {
    assert.equal(validate(term, v), v);
  }
  assert.throws(() => validate(term, "xterm"), InvalidValue);
});

test("terminal switching proposes a declarative tlonix.json edit", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-term-"));
  writeFileSync(join(flake, "flake.nix"), "{ tlonix.guide.systemSettings = ./tlonix.json; }\n");
  const state = new State({ catalogue: cat, settingsFile: join(flake, "unused.json") });
  const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(flake, ".w"), systemFile: "tlonix.json" });

  const p = await sys.propose({ kind: "terminal", value: "ghostty" });
  assert.equal(p.file, "tlonix.json");
  assert.match(p.sentence, /Ghostty \+ Zellij/);
  assert.deepEqual(JSON.parse(sys.get(p.id).after), { packages: [], terminal: "ghostty" });
  await assert.rejects(() => sys.propose({ kind: "terminal", value: "not-a-terminal" }));
});

test("curated creator catalogue covers key creative, dev, privacy, and terminal tools", () => {
  const attrs = new Set(CURATED_APPS.map((a) => a.attr));
  for (const required of [
    "firefox",
    "blender",
    "gimp",
    "inkscape",
    "krita",
    "kdePackages.kdenlive",
    "davinci-resolve",
    "obs-studio",
    "ardour",
    "libreoffice-qt6",
    "steam",
    "rustup",
    "python3",
    "go",
    "nodejs",
    "docker",
    "podman",
    "tailscale",
    "tor-browser",
    "simplex-chat-desktop",
    "kitty",
    "ghostty",
    "alacritty",
    "wezterm",
  ]) {
    assert.ok(attrs.has(required), `curated catalogue missing ${required}`);
  }
  assert.equal(resolveAppAttr("obs"), "obs-studio");
  assert.equal(resolveAppAttr("kdenlive"), "kdePackages.kdenlive");
  assert.equal(resolveAppAttr("Tor Browser"), "tor-browser");
  assert.equal(resolveAppAttr("simplex"), "simplex-chat-desktop");
  assert.equal(resolveAppAttr("python312Packages.numpy"), "python312Packages.numpy");

  const videoHits = searchApps("video editing").map((a) => a.attr);
  assert.ok(videoHits.includes("kdePackages.kdenlive") || videoHits.includes("davinci-resolve"));
  const privacyHits = searchApps("privacy").map((a) => a.attr);
  assert.ok(privacyHits.includes("tor-browser"));
  const devHits = searchApps("", { category: "dev" }).map((a) => a.attr);
  assert.ok(devHits.includes("rustup") && devHits.includes("python3"));
});

test("arbitrary nixpkgs attr validation blocks injection while allowing valid dotted paths", () => {
  const s = cat.byId.get("installApp");
  for (const ok of ["vlc", "blender", "kdePackages.kdenlive", "python312Packages.scikit-learn", "gcc_multi", "g++"]) {
    assert.equal(isValidNixpkgAttr(ok), true, ok);
    assert.equal(validate(s, ok), ok);
  }
  for (const bad of [
    "",
    "vlc; rm -rf /",
    "$(whoami)",
    "../../etc/passwd",
    "foo..bar",
    "pkg.",
    "-flag",
    ".hidden",
    "a".repeat(65),
    "vlc | sh",
    "pkg\nnext",
  ]) {
    assert.equal(isValidNixpkgAttr(bad), false, `should reject ${JSON.stringify(bad)}`);
    assert.throws(() => validate(s, bad), InvalidValue, `validate should reject ${JSON.stringify(bad)}`);
  }
});

test("search_apps and list_worlds tools work end-to-end", async () => {
  const live = { world: "brutalist", wallpaperLook: "calm" };
  drivers.fakeWand = { read: async (s) => live[s.id], apply: async () => {} };
  const settings = cat.settings.map((s) => (s.id === "world" || s.id === "wallpaperLook" ? { ...s, driver: "fakeWand" } : s));
  const c = { ...cat, settings, byId: new Map(settings.map((s) => [s.id, s])) };
  const home = mkdtempSync(join(tmpdir(), "guide-wand-"));
  const state = new State({ catalogue: c, settingsFile: join(home, "settings.json") });
  const ctx = { state, system: null, catalogue: c, moods };

  const apps = await runTool("search_apps", { query: "3d modeling" }, ctx);
  assert.ok(apps.apps.some((a) => a.attr === "blender"));
  assert.ok(apps.categories.includes("creative"));

  const worlds = await runTool("list_worlds", {}, ctx);
  assert.equal(worlds.currentWorld, "brutalist");
  assert.equal(worlds.currentLook, "calm");
  assert.equal(worlds.worlds.length, 16); // 14 Worlds + auto + drawn
  assert.deepEqual(worlds.aliases, { today: "auto", none: "drawn" });
});

test("kwin-guide.js registers typing, alternate and speak shortcuts", () => {
  const js = readFileSync(new URL("../shell/kwin-guide.js", import.meta.url), "utf8");
  assert.match(js, /@@SHORTCUT@@/);
  assert.match(js, /@@ALT_SHORTCUT@@/);
  assert.match(js, /@@LISTEN_SHORTCUT@@/);
  assert.match(js, /Listen/);
  const calls = js.match(/registerShortcut\(/g) || [];
  assert.equal(calls.length, 4);
  assert.match(js, /@@KEYS@@/);
});

test("an app is known by its name or by the name people use for it, and nothing else is one", () => {
  for (const yes of ["Telegram", "telegram", "whatsapp", "photoshop", "word", "Tor Browser"]) assert.ok(isAppName(yes), yes);
  for (const no of ["", "help", "me a coffee", "tele", "bigger text"]) assert.ok(!isAppName(no), no);
});

test("a sentence that names no app offers none, and one that says what it is for does", () => {
  for (const q of ["What changes, and when?", "why is it slow?", "how are you today", "what is in this letter?", "make it bigger", "can you help me with this file", "warum ist das so langsam?", "pourquoi est-ce que tu ne fais pas ça", "¿qué hay de nuevo?"]) assert.deepEqual(searchApps(q).map((a) => a.name), [], q);
  const first = (q) => searchApps(q, { limit: 2 }).map((a) => a.name);
  assert.ok(first("find me something to edit photos").includes("GIMP"));
  assert.ok(first("video editor").includes("Kdenlive"));
  assert.ok(first("read my email").includes("Thunderbird"));
  assert.equal(first("write a letter")[0], "LibreOffice");
  assert.deepEqual(first("tele")[0], "Telegram");
  assert.ok(first("office").includes("LibreOffice"));
  assert.ok(first("go").includes("Go"), "an app called by a small word is found by it alone");
});
