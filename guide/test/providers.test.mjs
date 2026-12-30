// Every provider gets the same six tools and is driven the same way: a fake
// Ollama and a fake API stand in for the real ones, so these run anywhere.
// Also: the per-user settings file (Tlonix from its NixOS module), the
// system-settings file, and the root-run part of a staged switch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AnthropicApi } from "../server/model/anthropic.mjs";
import { Ollama } from "../server/model/ollama.mjs";
import { OpenAiCompat } from "../server/model/openai-compat.mjs";
import { makeProvider, NOT_PLACED } from "../server/model/provider.mjs";
import { drivers } from "../server/drivers.mjs";
import { State } from "../server/state.mjs";
import { STAGED_SWITCH, SystemChanges } from "../server/system.mjs";
import { loadCatalogue } from "../server/catalogue.mjs";
import { TOOLS } from "../server/model/tools.mjs";

function serve(handler) {
  return new Promise((resolve) => {
    const srv = createServer(async (req, res) => {
      let body = "";
      for await (const c of req) body += c;
      handler(req, res, body ? JSON.parse(body) : null);
    });
    srv.listen(0, "127.0.0.1", () => resolve({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

test("Ollama: streams, calls the catalogue's tools, and is answered with their results", async () => {
  const seen = [];
  const { srv, url } = await serve((req, res, body) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "small:4b" }] }));
    seen.push(body);
    res.setHeader("content-type", "application/x-ndjson");
    const turn = body.messages.filter((m) => m.role === "tool").length;
    if (turn === 0) {
      res.end(JSON.stringify({ message: { role: "assistant", content: "", tool_calls: [{ function: { name: "preview", arguments: { changes: [{ id: "textSize", value: 12 }] } } }] }, done: true }) + "\n");
    } else {
      res.write(JSON.stringify({ message: { role: "assistant", content: "Easier " } }) + "\n");
      res.end(JSON.stringify({ message: { role: "assistant", content: "on the eyes." }, done: true }) + "\n");
    }
  });
  const ran = [];
  const o = new Ollama({ url, model: "small:4b", systemPrompt: "SYSTEM", mains: async () => true, runTool: async (name, args) => (ran.push([name, args]), { applied: "Text size 10 pt → 12 pt" }) });
  assert.equal(await o.available(), true);
  const events = [];
  const r = await o.ask("bigger text please", (e) => events.push(e));
  srv.close();
  assert.equal(r.ok, true);
  // The change is the answer: no second round for a sentence (the window says what changed).
  assert.equal(r.text, "");
  assert.equal(seen.length, 1);
  assert.deepEqual(ran, [["preview", { changes: [{ id: "textSize", value: 12 }] }]]);
  assert.deepEqual(events[0], { type: "tool", name: "preview", input: { changes: [{ id: "textSize", value: 12 }] } });
  assert.ok(r.firstTool >= 0);
  // The same catalogue tools, no thinking, the system prompt first, the tool's result handed back.
  assert.deepEqual(seen[0].tools.map((t) => t.function.name).sort(), ["installed_apps", "keep", "list_worlds", "open_app", "play_music", "preview", "propose_system_change", "read_setting", "search_apps", "search_settings", "show_setting", "try_app", "undo"]);
  assert.equal(seen[0].think, false);
  assert.equal(seen[0].messages[0].content, "SYSTEM");
  assert.equal(seen[0].keep_alive, -1, "on mains power the model stays loaded");
});

test("Ollama: music that plays, or an app that opens, is the answer: no second round", async () => {
  let asked = 0;
  const { srv, url } = await serve((req, res) => {
    asked++;
    res.end(JSON.stringify({ message: { role: "assistant", content: "", tool_calls: [{ function: { name: "play_music", arguments: { action: "play", what: "piano" } } }] }, done: true }) + "\n");
  });
  const make = (result) => new Ollama({ url, model: "small:4b", systemPrompt: "S", mains: async () => true, runTool: async () => result });
  const r = await make({ playing: "X", said: "Playing X, live radio." }).ask("some piano", () => {});
  assert.deepEqual([r.ok, r.text, asked], [true, "Playing X, live radio.", 1]);
  await make({ none: "no station found" }).ask("some piano", () => {});
  assert.ok(asked > 2, "nothing played: it goes on");
  srv.close();
});

test("Ollama: a line that changed nothing is asked once more, for the change", async () => {
  const { srv, url } = await serve((req, res, body) => {
    const last = body.messages.at(-1);
    const reply =
      last.role === "user" && /changed nothing/.test(last.content)
        ? { role: "assistant", content: "", tool_calls: [{ function: { name: "preview", arguments: { changes: [{ id: "nightLight", value: true }] } } }] }
        : last.role === "tool"
          ? { role: "assistant", content: "A softer evening." }
          : { role: "assistant", content: "A golden glow." };
    res.end(JSON.stringify({ message: reply, done: true }) + "\n");
  });
  const ran = [];
  const o = new Ollama({ url, model: "small:4b", systemPrompt: "S", runTool: async (n, a) => (ran.push(n), { applied: "Night light off → on" }) });
  const r = await o.ask("warmer in the evening", () => {});
  srv.close();
  assert.deepEqual(ran, ["preview"]);
  assert.equal(r.text, "", "the line from before the change is dropped");
});

test("Ollama: a question is answered, not turned into a change; what the window adds is not taken for the person's words", async () => {
  const seen = [];
  const { srv, url } = await serve((req, res, body) => {
    seen.push(body);
    res.end(JSON.stringify({ message: { role: "assistant", content: "How bright the screen is." }, done: true }) + "\n");
  });
  const hinted = [];
  const o = new Ollama({ url, model: "small:4b", systemPrompt: "S", runTool: async () => ({}), hint: async (t) => (hinted.push(t), "") });
  const r = await o.ask("What does it do, and what would suit me?", () => {}, [], "\n(Asked from the setting Brightness.)");
  await o.ask("And at night?", () => {});
  srv.close();
  assert.equal(r.text, "How bright the screen is.");
  assert.equal(seen.length, 2, "asked once each");
  assert.ok(seen[0].options.num_predict > 200, "room for a few sentences");
  assert.match(seen[0].messages.at(-1).content, /suit me\?\n\(Asked from/);
  assert.deepEqual(hinted, ["What does it do, and what would suit me?", "And at night?"]);
  assert.equal(seen[1].messages.at(-3).content, "What does it do, and what would suit me?", "the history holds what was said");
});

test("Ollama without its model is not available, so auto falls through", async () => {
  const { srv, url } = await serve((req, res) => res.end(JSON.stringify({ models: [{ name: "something-else" }] })));
  const o = new Ollama({ url, model: "small:4b", systemPrompt: "", runTool: async () => ({}) });
  assert.equal(await o.available(), false);
  srv.close();
});

test("your own key: the API is called only with it, with the same tools", async () => {
  const calls = [];
  const { srv, url } = await serve((req, res, body) => {
    calls.push({ key: req.headers["x-api-key"], body });
    if (calls.length === 1) return res.end(JSON.stringify({ stop_reason: "tool_use", content: [{ type: "tool_use", id: "t1", name: "preview", input: { changes: [{ id: "nightLight", value: true }] } }] }));
    res.end(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: "A softer evening." }] }));
  });
  const none = new AnthropicApi({ model: "m", systemPrompt: "S", runTool: async () => ({}), key: async () => null, url });
  assert.equal(await none.available(), false);
  assert.equal((await none.ask("x", () => {})).ok, false);
  assert.equal(calls.length, 0, "nothing is sent without a key");

  const a = new AnthropicApi({ model: "m", systemPrompt: "S", runTool: async () => ({ applied: "Night light off → on" }), key: async () => "k-123", url });
  const events = [];
  const r = await a.ask("warmer in the evening", (e) => events.push(e));
  srv.close();
  assert.equal(r.text, "A softer evening.");
  assert.equal(calls[0].key, "k-123");
  assert.equal(calls[0].body.tools.length, TOOLS.length);
  assert.equal(calls[1].body.messages.at(-1).content[0].type, "tool_result");
  assert.deepEqual(events[0], { type: "tool", name: "preview", input: { changes: [{ id: "nightLight", value: true }] } });
});

test("OpenAiCompat: calls tools and answers via any OpenAI-compatible endpoint", async () => {
  const calls = [];
  const { srv, url } = await serve((req, res, body) => {
    calls.push({ auth: req.headers.authorization, url: req.url, body });
    if (calls.length === 1) {
      return res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                role: "assistant",
                content: null,
                tool_calls: [{ id: "c1", type: "function", function: { name: "preview", arguments: JSON.stringify({ changes: [{ id: "nightLight", value: true }] }) } }],
              },
            },
          ],
        }),
      );
    }
    res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: "Warmer evening light enabled." } }] }));
  });
  const oai = new OpenAiCompat({ model: "gpt-4o-mini", url, systemPrompt: "S", runTool: async () => ({ applied: "Night light off → on" }), envKey: "sk-test" });
  assert.equal(await oai.available(), true);
  const events = [];
  const r = await oai.ask("warmer in the evening", (e) => events.push(e));
  srv.close();
  assert.equal(r.ok, true);
  assert.equal(r.text, "Warmer evening light enabled.");
  assert.equal(calls[0].auth, "Bearer sk-test");
  assert.equal(calls[0].body.tools.length, TOOLS.length);
  assert.equal(calls[1].body.messages.at(-1).role, "tool");
  assert.deepEqual(events[0], { type: "tool", name: "preview", input: { changes: [{ id: "nightLight", value: true }] } });
});

test("auto: local first, then a key, then none with the offer to turn on the local model", async () => {
  const { srv, url } = await serve((req, res) => res.end(JSON.stringify({ models: [] })));
  const p = makeProvider("auto", { systemPrompt: "", runTool: async () => ({}), ollama: { url, model: "small:4b" }, canOfferLocal: true });
  const events = [];
  const r = await p.ask("make it feel like autumn", (e) => events.push(e));
  srv.close();
  assert.equal(r.provider, "none");
  assert.equal(r.text, NOT_PLACED);
  assert.equal(r.offer, "localModel");
  assert.equal(p.name, "none");
});

test("auto uses the local model with no cloud account, for a wish the matcher cannot place", async () => {
  const seen = [];
  const { srv, url } = await serve((req, res, body) => {
    if (req.url === "/api/tags") return res.end(JSON.stringify({ models: [{ name: "small:4b" }] }));
    seen.push({ url: req.url, body });
    res.setHeader("content-type", "application/x-ndjson");
    res.end(JSON.stringify({ message: { role: "assistant", content: "", tool_calls: [{ function: { name: "preview", arguments: { changes: [{ id: "nightLight", value: true }] } } }] }, done: true }) + "\n");
  });
  const ran = [];
  const p = makeProvider("auto", {
    systemPrompt: "S",
    runTool: async (name, args) => (ran.push([name, args]), { applied: "Night light off → on" }),
    ollama: { url, model: "small:4b" },
    canOfferLocal: true,
  });
  const r = await p.ask("make it look like a submarine", () => {});
  srv.close();
  assert.equal(r.ok, true);
  assert.equal(r.provider, "ollama");
  assert.deepEqual(ran, [["preview", { changes: [{ id: "nightLight", value: true }] }]]);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, "/api/chat");
});

function fakeCatalogue() {
  let live = { a: 10 };
  drivers.fake2 = { read: async (s) => live[s.params.key], apply: async (s, v) => void (live = { ...live, [s.params.key]: v }) };
  const c = { settings: [{ id: "a", name: "Text size", type: "number", min: 6, max: 20, step: 1, unit: "pt", driver: "fake2", params: { key: "a" }, level: "user" }] };
  c.byId = new Map(c.settings.map((s) => [s.id, s]));
  return { c, live: () => live };
}

test("flake file: Keep writes home/settings.json in the machine flake, and Undo puts it back", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-flake-settings-"));
  mkdirSync(join(flake, "home"));
  writeFileSync(join(flake, "home/settings.json"), JSON.stringify({ settings: {}, packages: [] }));
  const { c, live } = fakeCatalogue();
  const settingsFile = join(flake, "home/settings.json");
  const st = new State({
    catalogue: c,
    flakeDir: flake,
    settingsPath: "home/settings.json",
    settingsFile,
    historyFile: join(flake, "history.jsonl"),
  });
  await st.preview([{ id: "a", value: 13 }]);
  await st.keep();
  assert.deepEqual(JSON.parse(readFileSync(settingsFile, "utf8")).settings, { a: 13 });
  const [r] = await st.recent();
  await st.undoKept(r.commit);
  assert.equal(live().a, 10);
  assert.deepEqual(JSON.parse(readFileSync(settingsFile, "utf8")).settings, {});
});

test("per user: Keep writes ~/.config/tlonix/settings.json and a history line, and Undo uses it", async () => {
  const home = mkdtempSync(join(tmpdir(), "guide-user-"));
  const { c, live } = fakeCatalogue();
  const settingsFile = join(home, ".config/tlonix/settings.json");
  const st = new State({ catalogue: c, flakeDir: "/etc/nixos", settingsPath: "user", settingsFile, historyFile: join(home, ".local/state/tlonix-guide/history.jsonl") });
  assert.equal(st.settingsFile, settingsFile, "kept settings stay in the person's own file");
  await st.preview([{ id: "a", value: 13 }]);
  const kept = await st.keep();
  assert.match(kept.commit, /^[0-9a-f]{8}$/);
  assert.deepEqual(JSON.parse(readFileSync(settingsFile, "utf8")).settings, { a: 13 });
  const [r] = await st.recent();
  assert.equal(r.text, "Text size 10 pt → 13 pt");
  assert.equal(r.undoable, true);
  await st.undoKept(r.commit);
  assert.equal(live().a, 10);
  assert.deepEqual(JSON.parse(readFileSync(settingsFile, "utf8")).settings, {});
  assert.match((await st.recent())[0].text, /^Undo: Text size 13 pt → 10 pt/);
});

test("a staged copy of a read-only flake can still be edited for the build", async () => {
  const dir = mkdtempSync(join(tmpdir(), "guide-ro-flake-"));
  const flake = join(dir, "flake");
  const bin = join(dir, "bin");
  mkdirSync(flake);
  mkdirSync(bin);
  writeFileSync(join(flake, "flake.nix"), "{ outputs = _: { }; }\n");
  writeFileSync(join(flake, "flake.lock"), "{ \"version\": 7 }\n");
  writeFileSync(join(flake, "configuration.nix"), "{\n  time.timeZone = \"Europe/Lisbon\";\n}\n");
  chmodSync(join(flake, "configuration.nix"), 0o444);
  chmodSync(join(flake, "flake.nix"), 0o444);
  chmodSync(flake, 0o555);
  writeFileSync(
    join(bin, "nix"),
    `#!/bin/sh
if [ "$1" = build ]; then
  while [ $# -gt 0 ]; do [ "$1" = --out-link ] && out="$2"; shift; done
  ln -sfn /nix/store/00000000000000000000000000000000-system "$out"; echo /nix/store/x; exit 0
fi
exit 0
`,
  );
  chmodSync(join(bin, "nix"), 0o755);
  writeFileSync(join(bin, "timedatectl"), "#!/bin/sh\necho Europe/Lisbon\necho Europe/Madrid\n");
  chmodSync(join(bin, "timedatectl"), 0o755);
  const pathWas = process.env.PATH;
  process.env.PATH = `${bin}:${pathWas}`;
  try {
    const cat = loadCatalogue();
    const state = new State({ catalogue: cat, settingsFile: join(dir, "unused.json") });
    const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(dir, "work") });
    const p = await sys.propose({ kind: "timezone", value: "Europe/Madrid" });
    const built = await sys.build(p.id);
    assert.equal(built.status, "built", built.progress);
    const staged = join(dir, "work", `stage-${p.id.slice(0, 8)}`, "configuration.nix");
    assert.match(readFileSync(staged, "utf8"), /Europe\/Madrid/);
    assert.equal(readFileSync(join(dir, "work", `stage-${p.id.slice(0, 8)}`, "flake.lock"), "utf8"), "{ \"version\": 7 }\n");
    assert.equal(readFileSync(join(flake, "configuration.nix"), "utf8"), "{\n  time.timeZone = \"Europe/Lisbon\";\n}\n");
  } finally {
    process.env.PATH = pathWas;
    chmodSync(flake, 0o755);
  }
});

test("system settings: only into a flake that reads the file, and the local model as one typed edit", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-flake-"));
  writeFileSync(join(flake, "flake.nix"), "{ outputs = _: { }; }\n");
  const cat = loadCatalogue();
  const state = new State({ catalogue: cat, settingsFile: join(flake, "unused.json") });
  const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(flake, ".w"), systemFile: "tlonix.json", localModel: "small:4b" });
  await assert.rejects(() => sys.propose({ kind: "localModel" }), /does not read tlonix\.json yet/);
  writeFileSync(join(flake, "flake.nix"), "{ tlonix.guide.systemSettings = ./tlonix.json; }\n");
  const p = await sys.propose({ kind: "localModel" });
  assert.equal(p.file, "tlonix.json");
  assert.match(p.sentence, /^Turn on a local model: Ollama with small:4b/);
  assert.deepEqual(JSON.parse(sys.get(p.id).after), { packages: [], ai: { local: true } });
  assert.equal(sys.get(p.id).before, null, "the file does not exist until approved");
  assert.equal("after" in p, false, "the window gets the sentence and the lines, not internals");
});

test("a closed app: the yes that installs it allows that one program, by the name nixpkgs checks", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-closed-"));
  writeFileSync(join(flake, "flake.nix"), "{ tlonix.guide.systemSettings = ./tlonix.json; }\n");
  writeFileSync(join(flake, "tlonix.json"), JSON.stringify({ packages: ["vlc"], unfree: ["obsidian"] }));
  const state = new State({ catalogue: loadCatalogue(), settingsFile: join(flake, "unused.json") });
  const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(flake, ".w"), systemFile: "tlonix.json" });
  const after = async (value, info) => {
    sys.describePackage = async () => ({ version: "1", description: "", ...info });
    const p = await sys.propose({ kind: "install", value });
    return { ...JSON.parse(sys.get(p.id).after), sentence: p.sentence, lines: p.lines };
  };
  // The attribute is zoom-us, and the package calls itself zoom.
  const zoom = await after("zoom-us", { name: "zoom", free: false });
  assert.deepEqual(zoom.packages, ["vlc", "zoom-us"]);
  assert.deepEqual(zoom.unfree, ["obsidian", "zoom"]);
  assert.match(zoom.sentence, /not free software: the licence of Zoom applies, and your yes allows this one only\.$/);
  assert.match(zoom.lines, /"unfree": \[\n {4}"obsidian",\n\+ {3}"zoom",/);
  // Made of two closed packages: the catalogue names both.
  assert.deepEqual((await after("steam", { name: "steam", free: false })).unfree, ["obsidian", "steam", "steam-unwrapped"]);
  // Free software touches the list not at all.
  const gimp = await after("gimp", { name: "gimp", free: true });
  assert.deepEqual(gimp.unfree, ["obsidian"]);
  assert.doesNotMatch(gimp.sentence, /not free/);
});

test("removing: only what Virgil installed, with the licence that was accepted for it", async () => {
  const flake = mkdtempSync(join(tmpdir(), "guide-remove-"));
  writeFileSync(join(flake, "flake.nix"), "{ tlonix.guide.systemSettings = ./tlonix.json; }\n");
  writeFileSync(join(flake, "tlonix.json"), JSON.stringify({ language: "de_CH.UTF-8", packages: ["kdePackages.kdenlive", "steam", "vlc", "zoom-us"], unfree: ["obsidian", "steam", "steam-unwrapped", "zoom"] }));
  const state = new State({ catalogue: loadCatalogue(), settingsFile: join(flake, "unused.json") });
  const sys = new SystemChanges({ state, flakeDir: flake, host: "tlonix", workDir: join(flake, ".w"), systemFile: "tlonix.json" });
  sys.describePackage = async (a) => ({ name: a === "zoom-us" ? "zoom" : a, free: false });
  const remove = async (value) => {
    const p = await sys.propose({ kind: "remove", value });
    return { ...JSON.parse(sys.get(p.id).after), sentence: p.sentence };
  };
  const steam = await remove("Steam");
  assert.deepEqual([steam.packages, steam.unfree, steam.language], [["kdePackages.kdenlive", "vlc", "zoom-us"], ["obsidian", "zoom"], "de_CH.UTF-8"]);
  assert.match(steam.sentence, /^Remove Steam\. The files you made with it stay/);
  assert.deepEqual((await remove("zoom-us")).unfree, ["obsidian", "steam", "steam-unwrapped"]);
  assert.deepEqual((await remove("kdenlive")).packages, ["steam", "vlc", "zoom-us"]);
  await assert.rejects(() => remove("firefox"), /was not installed through Virgil/);
  assert.match(readFileSync(join(flake, "tlonix.json"), "utf8"), /steam/, "nothing changes before the yes");
});

test("staged switch: root puts the file in place only if it is the one built and the original is unchanged", () => {
  const dir = mkdtempSync(join(tmpdir(), "guide-staged-"));
  const flake = join(dir, "etc-nixos");
  const system = join(dir, "system");
  const bin = join(dir, "bin");
  mkdirSync(flake);
  mkdirSync(join(system, "bin"), { recursive: true });
  mkdirSync(bin);
  writeFileSync(join(system, "bin/switch-to-configuration"), `#!/bin/sh\necho switched > ${join(dir, "did-switch")}\n`);
  chmodSync(join(system, "bin/switch-to-configuration"), 0o755);
  writeFileSync(join(bin, "nix-env"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(bin, "nix-env"), 0o755);
  const staged = join(dir, "staged.json");
  const after = '{ "packages": [ "vlc" ] }\n';
  writeFileSync(staged, after);
  const sum = (t) => createHash("sha256").update(t).digest("hex");
  const run = (...args) => spawnSync("/bin/sh", ["-c", STAGED_SWITCH, "switch", ...args], { env: { PATH: `${bin}:${process.env.PATH}` }, encoding: "utf8" });

  // The staged file was changed after the build: refused, nothing written.
  let r = run(flake, "tlonix.json", staged, sum("something else"), "absent", system);
  assert.equal(r.status, 3);
  assert.throws(() => readFileSync(join(flake, "tlonix.json")));
  // A path out of the flake: refused.
  assert.equal(run(flake, "../passwd", staged, sum(after), "absent", system).status, 2);
  // Right file, original absent as when built: written, then switched.
  r = run(flake, "tlonix.json", staged, sum(after), "absent", system);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(readFileSync(join(flake, "tlonix.json"), "utf8"), after);
  assert.equal(readFileSync(join(dir, "did-switch"), "utf8").trim(), "switched");
  // The original changed since the build: refused.
  writeFileSync(staged, after);
  assert.equal(run(flake, "tlonix.json", staged, sum(after), sum("old"), system).status, 4);
});
