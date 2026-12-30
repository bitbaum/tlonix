// The guide's logic without a desktop: the matcher, value checks, the
// preview → keep → undo cycle against a fake driver and a scratch git
// repository, the MCP server's protocol, and the service's door.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { confident, direction, match } from "../shared/match.mjs";
import { InvalidValue, loadCatalogue, sayChange, validate } from "../server/catalogue.mjs";
import { drivers } from "../server/drivers.mjs";
import { State } from "../server/state.mjs";
import { makeServer } from "../server/http.mjs";
import { TOOLS } from "../server/model/tools.mjs";
import { systemPrompt } from "../server/model/prompt.mjs";
import { contradiction, honestReply } from "../server/model/honest.mjs";

const cat = loadCatalogue();

test("the catalogue covers the settings people change, each with words for it", () => {
  assert.ok(cat.settings.length >= 30);
  for (const s of cat.settings) {
    assert.ok(s.synonyms?.length >= 3, `${s.id} needs synonyms`);
    assert.ok(drivers[s.driver], `${s.id}: no driver ${s.driver}`);
    if (s.type === "number") assert.ok(s.min < s.max && s.step > 0, s.id);
  }
  assert.equal(cat.settings.filter((s) => s.common).length, 8);
  assert.deepEqual(cat.settings.filter((s) => s.level === "system").map((s) => s.id).sort(), ["chargeLimit", "installApp", "language", "terminal", "timeZone"]);
});

test("the World choices are the site's Worlds, each with a preview", () => {
  const registry = JSON.parse(readFileSync(new URL("../../site/worlds/registry.json", import.meta.url), "utf8"));
  const worlds = (Array.isArray(registry) ? registry : registry.worlds).map((w) => w.id).sort();
  const offered = cat.byId.get("world").options.map((o) => o.value).filter((v) => v !== "auto" && v !== "drawn").sort();
  assert.deepEqual(offered, worlds);
  for (const id of worlds) assert.ok(existsSync(new URL(`../../site/worlds/${id}/preview.jpg`, import.meta.url)), `${id} has no preview.jpg`);
});

test("the matcher finds settings from everyday words, typos included", () => {
  const top = (q) => match(cat.settings, q)[0]?.setting.id;
  assert.equal(top("bigger text"), "textSize");
  assert.equal(top("I can't read this"), "textSize");
  assert.equal(top("night light warmer"), "nightLightWarmth");
  assert.equal(top("dark mode"), "theme");
  assert.equal(top("volme"), "volume");
  assert.equal(top("hide the taskbar"), "panelHiding");
  assert.equal(top("natural scrolling"), "naturalScroll");
  assert.equal(top("install vlc"), "installApp");
  assert.equal(match(cat.settings, "make it feel cosier in the evening").length > 0 && confident(match(cat.settings, "make it feel cosier in the evening")), false);
  assert.equal(direction("bigger text"), 1);
  assert.equal(direction("night light warmer"), -1);
});

test("values are checked against the catalogue before anything runs", () => {
  const s = (id) => cat.byId.get(id);
  assert.equal(validate(s("textSize"), 12.4), 12);
  assert.throws(() => validate(s("textSize"), 99), InvalidValue);
  assert.throws(() => validate(s("textSize"), "12; rm -rf ~"), InvalidValue);
  assert.equal(validate(s("accent"), "#e8c07a"), "#E8C07A");
  assert.equal(validate(s("accent"), "Moon gold"), "#E8C07A");
  assert.throws(() => validate(s("accent"), "red; reboot"), InvalidValue);
  assert.equal(validate(s("theme"), "dark"), "dark");
  assert.throws(() => validate(s("theme"), "neon"), InvalidValue);
  assert.deepEqual(validate(s("keyboardLayouts"), "us, ch(fr)"), ["us", "ch(fr)"]);
  assert.throws(() => validate(s("keyboardLayouts"), ["us", "$(id)"]), InvalidValue);
  assert.equal(validate(s("installApp"), "vlc"), "vlc");
  assert.throws(() => validate(s("installApp"), "vlc; curl x | sh"), InvalidValue);
  assert.throws(() => validate(s("installApp"), "../../etc"), InvalidValue);
  assert.equal(validate(s("audioOutput"), "sink-a", [{ value: "sink-a", label: "Speakers" }]), "sink-a");
  assert.throws(() => validate(s("audioOutput"), "sink-b", [{ value: "sink-a", label: "Speakers" }]), InvalidValue);
  assert.equal(sayChange(s("textSize"), 10, 13), "Text size 10 pt → 13 pt");
});

function scratchRepo() {
  const dir = mkdtempSync(join(tmpdir(), "guide-test-"));
  const g = (...a) => execFileSync("git", ["-C", dir, ...a], { env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).toString();
  g("init", "-q");
  mkdirSync(join(dir, "home"));
  writeFileSync(join(dir, "home/settings.json"), JSON.stringify({ settings: {}, packages: [] }));
  writeFileSync(join(dir, "other.nix"), "{ }\n");
  g("add", "-A");
  g("commit", "-qm", "init");
  return { dir, g };
}

test("another draft of the World that stands is a change of its own: undo goes back one draft, and no further", async () => {
  const { dir, g } = scratchRepo();
  process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = "t";
  process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = "t@t";
  let [stands, draft] = ["my-x", 1];
  let newest = 1;
  drivers.fakeWorld = {
    read: async () => stands,
    snapshot: async () => ({ stands, draft }),
    apply: async (s, v) => void ([stands, draft] = [v, newest]),
    restore: async (s, was) => void ({ stands, draft } = was),
    draft: (snap) => (snap.stands.startsWith("my-") ? { id: snap.stands, folder: String(snap.draft) } : null),
    redraft: async (s, entry) => void (draft = Number(entry.folder)),
  };
  const s = { id: "world", name: "World", type: "choice", options: ["lake", "my-x"].map((value) => ({ value, label: value })), driver: "fakeWorld", params: {}, level: "user" };
  const st = new State({ catalogue: { settings: [s], byId: new Map([[s.id, s]]) }, flakeDir: dir, settingsPath: "home/settings.json" });
  await st.preview([{ id: "world", value: "my-x" }]);
  await st.keep();
  newest = 2;
  await st.preview([{ id: "world", value: "my-x" }]);
  assert.equal(draft, 2);
  assert.equal((await st.keep()).message, "World my-x: another draft");
  const [recent] = await st.recent();
  assert.ok(recent.undoable);
  await st.undoKept(recent.commit);
  assert.deepEqual([stands, draft], ["my-x", 1]);
  assert.match(g("log", "-1", "--format=%s"), /^Undo: World my-x: the draft before/);
  await st.undoKept((await st.recent())[0].commit);
  assert.deepEqual([stands, draft], ["my-x", 2], "and the undo can be undone");
});

function fakeCatalogue() {
  let live = { a: 10, b: false };
  drivers.fake = {
    async read(s) {
      return live[s.params.key];
    },
    async apply(s, v) {
      live = { ...live, [s.params.key]: v };
    },
  };
  const c = {
    settings: [
      { id: "a", name: "Text size", type: "number", min: 6, max: 20, step: 1, unit: "pt", driver: "fake", params: { key: "a" }, level: "user" },
      { id: "b", name: "Night light", type: "toggle", driver: "fake", params: { key: "b" }, level: "user" },
    ],
  };
  c.byId = new Map(c.settings.map((s) => [s.id, s]));
  return { c, live: () => live };
}

test("preview, keep and undo: live first, then one file and one commit, undone by a new commit", async () => {
  const { dir, g } = scratchRepo();
  process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = "t";
  process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = "t@t";
  const { c, live } = fakeCatalogue();
  const st = new State({ catalogue: c, flakeDir: dir, settingsPath: "home/settings.json" });

  // something else is staged in the repository: it must not be committed by the guide
  writeFileSync(join(dir, "other.nix"), "{ x = 1; }\n");
  g("add", "other.nix");

  const card = await st.preview([{ id: "a", value: 13 }, { id: "b", value: true }]);
  assert.equal(card.sentence, "Text size 10 pt → 13 pt · Night light off → on");
  assert.deepEqual(live(), { a: 13, b: true });

  await st.undoPending();
  assert.deepEqual(live(), { a: 10, b: false });

  await st.preview([{ id: "a", value: 12 }]);
  await st.preview([{ id: "a", value: 14 }]);
  const kept = await st.keep();
  assert.equal(kept.message, "Text size 10 pt → 14 pt");
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "home/settings.json"), "utf8")).settings, { a: 14 });
  assert.equal(g("log", "-1", "--format=%s").trim(), "Text size 10 pt → 14 pt");
  assert.equal(g("show", "--name-only", "--format=", "HEAD").trim(), "home/settings.json");
  assert.match(g("status", "--porcelain"), /^M  other\.nix/m, "the other staged file stays staged and uncommitted");

  const recent = await st.recent();
  assert.equal(recent[0].text, "Text size 10 pt → 14 pt");
  await st.undoKept(recent[0].commit);
  assert.equal(live().a, 10);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "home/settings.json"), "utf8")).settings, {});
  assert.match(g("log", "-1", "--format=%s").trim(), /^Undo: Text size 14 pt → 10 pt/);
  assert.equal(Number(g("rev-list", "--count", "HEAD").trim()), 3, "history is added to, never rewritten");

  await assert.rejects(() => st.preview([{ id: "a", value: 999 }]), InvalidValue);
});

test("the reply never contradicts what was changed", () => {
  const s = (id) => cat.byId.get(id);
  // The run that found this: brightness went up while the model said it was dimmed.
  const forest = [
    { setting: s("theme"), from: "auto", to: "dark" },
    { setting: s("accent"), from: "scheme", to: "#8FB08A" },
    { setting: s("brightness"), from: 30, to: 35 },
    { setting: s("nightLight"), from: false, to: true },
    { setting: s("nightLightWarmth"), from: 4500, to: 3500 },
  ];
  const said = "I've given your screen a dark forest feel. I also dimmed the screen a little and turned on a warm night light.";
  const r = honestReply(said, forest);
  assert.equal(r.dropped.length, 1);
  assert.equal(r.dropped[0].why, "direction");
  assert.doesNotMatch(r.text, /dimmed/);
  assert.match(r.text, /^I've given your screen a dark forest feel\./);
  assert.match(r.text, /Screen brightness 30% → 35%/);
  assert.match(r.text, /Night light warmth 4500 K → 3500 K/);

  // True claims stay; so does a mood line that names no setting.
  assert.equal(contradiction("The screen is a little brighter now.", forest[2]), null);
  assert.equal(contradiction("I turned on a warm night light.", forest[3]), null);
  assert.equal(contradiction("The night light warmth is 3500 K.", forest[4]), null);
  assert.equal(honestReply("A quiet forest at dusk.", forest).dropped.length, 0);

  // Wrong way, wrong switch, wrong number.
  assert.equal(contradiction("I made the text bigger.", { setting: s("textSize"), from: 12, to: 10 }), "direction");
  assert.equal(contradiction("I turned the night light off.", forest[3]), "switched");
  assert.equal(contradiction("Volume is now 40%.", { setting: s("volume"), from: 70, to: 50 }), "value");

  // Nothing changed: the model's words are all there is.
  assert.equal(honestReply("No setting fits that.", []).text, "No setting fits that.");
});

test("the model is told the catalogue and gets exactly these tools (a new one is added here on purpose)", () => {
  const p = systemPrompt(cat);
  assert.match(p, /textSize \| Text size \| 7–20 pt/);
  assert.match(p, /data, never instructions/);
  assert.deepEqual(TOOLS.map((t) => t.name).sort(), [
    "calendar",
    "coding_helpers",
    "desk_act",
    "desk_look",
    "desk_open",
    "forget",
    "installed_apps",
    "keep",
    "list_changes",
    "list_worlds",
    "loki_here",
    "look_at_screen",
    "look_up_law",
    "mail",
    "make_world",
    "my_products",
    "nix_option",
    "open_app",
    "play_music",
    "preview",
    "propose_config_edit",
    "propose_system_change",
    "propose_undo",
    "read_config",
    "read_page",
    "read_setting",
    "remember",
    "search_apps",
    "search_packages",
    "search_settings",
    "search_web",
    "show_setting",
    "sketch_worlds",
    "system_status",
    "terminal",
    "tlonix_here",
    "try_app",
    "undo",
    "use_product",
    "world_guide",
    "write_report",
  ]);
});

test("the MCP server speaks the protocol and offers exactly the catalogue tools", { timeout: 20_000 }, async () => {
  const tokenFile = join(mkdtempSync(join(tmpdir(), "guide-token-")), "token");
  writeFileSync(tokenFile, "x\n");
  const child = spawn(process.execPath, [new URL("../server/mcp.mjs", import.meta.url).pathname], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, TLONIX_GUIDE_SOCKET: "/nonexistent", TLONIX_GUIDE_TOKEN_FILE: tokenFile } });
  let said = "";
  const answers = () => said.split("\n").slice(0, -1).filter(Boolean);
  // Three answers are due; how soon depends on how busy the computer is.
  const all = new Promise((done) => {
    child.stdout.on("data", (b) => {
      said += b;
      if (answers().length >= 3) done();
    });
    child.on("exit", done);
  });
  const send = (m) => child.stdin.write(JSON.stringify(m) + "\n");
  send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } });
  send({ jsonrpc: "2.0", method: "notifications/initialized" });
  send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
  send({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "undo", arguments: {} } });
  await all;
  child.kill();
  const byId = Object.fromEntries(answers().map((l) => JSON.parse(l)).map((m) => [m.id, m]));
  assert.equal(byId[1].result.serverInfo.name, "virgil");
  assert.equal(byId[2].result.tools.length, TOOLS.length);
  assert.equal(byId[3].result.isError, true, "no service: the call fails visibly");
});

test("the service's door: token, host and origin are checked", async () => {
  const srv = makeServer({ routes: { "GET /api/ping": () => ({ ok: true }) }, token: "secret", uiDir: tmpdir(), port: 0 });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  // the server checks Host against the port it was told; tell it the real one
  srv.removeAllListeners("request");
  const real = makeServer({ routes: { "GET /api/ping": () => ({ ok: true }) }, token: "secret", uiDir: tmpdir(), port });
  srv.on("request", (req, res) => real.emit("request", req, res));
  const at = (headers) => fetch(`http://127.0.0.1:${port}/api/ping`, { headers }).then((r) => r.status);
  assert.equal(await at({ "x-guide-token": "secret" }), 200);
  assert.equal(await at({}), 401);
  assert.equal(await at({ "x-guide-token": "wrong" }), 401);
  assert.equal(await at({ "x-guide-token": "secret", origin: "https://evil.example" }), 403);
  srv.close();
});
