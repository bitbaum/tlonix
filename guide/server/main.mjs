#!/usr/bin/env node
// tlonix-guide: the service behind Virgil's window, and its command line.
//
//   tlonix-guide serve           run the service (a systemd user unit does this)
//   tlonix-guide toggle          open or close the quick window (Meta+Space)
//   tlonix-guide keys            show the keys (Meta+K)
//   tlonix-guide listen          open the quick window listening (Meta+Alt+Space);
//                                again: what was said is done
//   tlonix-guide open            open Virgil as an app window (the menu, the panel)
//   tlonix-guide ask TEXT        open the quick window with this said to him
//                                (the launcher's last line does it)
//   tlonix-guide web ID          open a web app from apps.json in a window of its own
//   tlonix-guide apply FILE      make the desktop match a settings file now
//                                (Home Manager activation calls this)
//   tlonix-guide mcp             the MCP server the model talks to
//
// Configuration comes from the environment (the Home Manager module sets it):
//   TLONIX_GUIDE_FLAKE     the machine's flake, e.g. ~/nixos-config or /etc/nixos
//   TLONIX_GUIDE_HOST      its nixosConfigurations name
//   TLONIX_GUIDE_SETTINGS  where kept settings go: a path inside the flake
//                          (default home/settings.json, a Home Manager setup),
//                          or "user" for ~/.config/tlonix/settings.json (the
//                          NixOS module sets this: /etc/nixos is root's)
//   TLONIX_GUIDE_SYSTEM_FILE  the flake's JSON file the NixOS module reads for
//                          apps and the local model (e.g. tlonix.json)
//   TLONIX_GUIDE_PROVIDER  auto (default), ollama, api-key, claude-cli or none
//   TLONIX_GUIDE_OLLAMA_URL, TLONIX_GUIDE_OLLAMA_MODEL  the local model, when on
//   TLONIX_GUIDE_LOCAL_MODEL  the model "Turn on" would download
//   TLONIX_GUIDE_MODEL     the model for your own key or CLI (optional)
//   TLONIX_GUIDE_CLAUDE    your Claude Code, if you want Virgil to use it
//   TLONIX_GUIDE_WELCOME_ON_START  1: on a new machine, open once at first login
//   TLONIX_GUIDE_PORT      default 7717
//   TLONIX_GUIDE_SHELL     the window program (default: the bundled Qt shell)
//   TLONIX_GUIDE_WHISPER_MODEL  a whisper.cpp model file the configuration names (optional:
//                          the person can pick a model in the window, speech.mjs)
//   TLONIX_GUIDE_VOICE_LANGUAGE  the language spoken: "en", "de" … or "auto"
//   TLONIX_GUIDE_SPEECH_ENGINE  python:sherpa-onnx:numpy, store paths fetched when a model is picked
//   TLONIX_GUIDE_THINK_ENGINE  ollama's store path, fetched when a model for this computer is picked
//   TLONIX_GUIDE_SCREEN    0: the model may never look at the screen (default: on request)

import { EventEmitter } from "node:events";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { access, chmod, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { cpus, homedir, hostname, loadavg } from "node:os";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import dbusPkg from "dbus-next";
import { loadCatalogue, publicView, say, sayChange } from "./catalogue.mjs";
import { Hush } from "./hush.mjs";
import { Line, linePicture, SHORT } from "./line.mjs";
import { reportsDir, writeReport } from "./report.mjs";
import { ownWorlds, run } from "./drivers.mjs";
import { isAside, isQuestion, shortAnswer, SPOKEN, stepLine } from "./talk.mjs";
import { Reading } from "./web.mjs";
import { Account } from "./account.mjs";
import { openRouterKey } from "./signin.mjs";
import { ChatGpt } from "./model/chatgpt.mjs";
import { claudePlan } from "./model/claude-cli.mjs";
import { market } from "./model/market.mjs";
import { isOurs, openOurs, OurApps } from "./ourapps.mjs";
import { offloadSuggestion } from "./offload.mjs";
import { LokiHere, inWords as lokiInWords } from "./lokihere.mjs";
import { TlonixHere } from "./tlonixhere.mjs";
import { Calendars } from "./calendar.mjs";
import { Mail, runMail } from "./mail.mjs";
import { askLine, Products } from "./products.mjs";
import { Desk, deskParts } from "./desk.mjs";
import { ID as OWN_WORLD, Maker, makerParts, weatherThen } from "./maker.mjs";
import { plus } from "./model/used.mjs";
import { Spent } from "./spent.mjs";
import { Beside } from "./beside.mjs";
import { Helpers, inWords as helpersInWords } from "./helpers.mjs";
import { Law } from "./law.mjs";
import { frontWindow } from "./kwin.mjs";
import { asVirgil, call, hearSignal, sessionBus, systemBus } from "./dbus.mjs";
import { heldBySystem, HoldOrTap, keysNow, openKey, ours } from "./keys.mjs";
import { makeServer, multipartPart, readBody, readJson, sse } from "./http.mjs";
import { LOOPBACK, detectOpenAiEnv } from "./model/openai-compat.mjs";
import { makeProvider } from "./model/provider.mjs";
import { systemStatus } from "./inspect.mjs";
import { appOffer, heldOffer, offerSource, speechOffer, updateSource } from "./offers.mjs";
import { choicesUnder, isAppName, removeWish, searchApps, shelves, withChoices } from "./apps.mjs";
import { addedWebApps, addStandardApps, addWebApp, nameWindow, openWebApp, removeWebApp, webLaunch } from "./webapps.mjs";
import { openPage, openScreen } from "./screens.mjs";
import { computer, healthWords } from "./computer.mjs";
import { findToOpen, launch, menuApps, openThing } from "./open.mjs";
import { struggleSays } from "./struggle.mjs";
import { openSystemPage, systemPages } from "./pages.mjs";
import { besideWords, cleanWhere } from "./where.mjs";
import { applyMood, loadMoods, publicMoods } from "./moods.mjs";
import { asks, confident, match } from "../shared/match.mjs";
import { confidentMood, LEVEL_STEP, matchMoods } from "../shared/moods.mjs";
import { cleanAttachments } from "./model/attachments.mjs";
import { honestReply } from "./model/honest.mjs";
import { Memory, memoryWish, quoted } from "./memory.mjs";
import { asksPlaying, moreWish } from "../shared/play.mjs";
import { announce } from "./mpris.mjs";
import { Trying, tryWish } from "./trying.mjs";
import { musicPlaces } from "./musicplaces.mjs";
import { ownMusic } from "./ownmusic.mjs";
import { compactPrompt, hint, systemPrompt } from "./model/prompt.mjs";
import { runTool } from "./model/tools.mjs";
import { State } from "./state.mjs";
import { Takes } from "./takes.mjs";
import { SystemChanges } from "./system.mjs";
import { facts, inWords, setupOffer, suggest, systemPart } from "./setup.mjs";
import { Engine, Speech } from "./speech.mjs";
import { Thinking } from "./think.mjs";
import { Compare } from "./compare.mjs";
import { before, Chats, past, way } from "./chats.mjs";
import { makeDoing } from "./doing.mjs";
import { Radio } from "./radio.mjs";
import { Chosen, secret } from "./model/choice.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const env = process.env;
const uid = process.getuid();
const runtimeDir = join(env.XDG_RUNTIME_DIR || `/run/user/${uid}`, "tlonix-guide");
const stateDir = join(env.XDG_STATE_HOME || join(homedir(), ".local/state"), "tlonix-guide");
const SOCKET = join(runtimeDir, "guide.sock");
const TOKEN_FILE = join(runtimeDir, "token");
const PORT = Number(env.TLONIX_GUIDE_PORT || 7717);
const log = (m) => console.error(`[guide] ${m}`);

// ── the command line ──────────────────────────────────────────────────────
async function viaSocket(path, body) {
  const token = (await readFile(TOKEN_FILE, "utf8")).trim();
  return new Promise((resolve, reject) => {
    const req = request({ socketPath: SOCKET, path, method: "POST", headers: { "x-guide-token": token, "content-type": "application/json", host: "localhost" } }, (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => (res.statusCode < 300 ? resolve(JSON.parse(d || "{}")) : reject(new Error(d))));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body || {}));
  });
}

const MOST = 40_000; // letters of one question: a long text may be pasted
const MESSAGE = /^[0-9]{1,20}$/;
const cmd = process.argv[2];
if (cmd === "toggle" || cmd === "open" || cmd === "listen" || cmd === "keys") {
  // "open" is a click (the menu, the panel, the sky): Virgil as an app window,
  // which a click elsewhere does not close; "open privacy" is a page of his
  // settings. "toggle" is the shortcut.
  await viaSocket(cmd === "listen" || cmd === "keys" ? `/api/${cmd}` : "/api/toggle", cmd === "open" ? { open: true, mode: "app", page: process.argv[3] } : { open: false }).catch((e) => {
    console.error(`The guide is not running (${e.message.split("\n")[0]}). Start it: systemctl --user start tlonix-guide`);
    process.exit(1);
  });
  process.exit(0);
}
if (cmd === "ask") {
  await viaSocket("/api/say", { text: process.argv.slice(3).join(" ") }).catch((e) => {
    console.error(`The guide is not running (${e.message.split("\n")[0]}). Start it: systemctl --user start tlonix-guide`);
    process.exit(1);
  });
  process.exit(0);
}
// A web app's menu entry runs this (server/webapps.mjs): no service needed.
// Ours have a window of their own (server/ourapps.mjs), drawn by the service;
// when it is not running, their website opens as before.
if (cmd === "web") {
  const id = String(process.argv[3] || "");
  const at = isOurs(id) && env.TLONIX_GUIDE_SHELL && (await viaSocket("/api/our/there").catch(() => null));
  if (at) {
    openOurs(id, { port: at.port, token: (await readFile(TOKEN_FILE, "utf8")).trim() });
    process.exit(0);
  }
  await openWebApp(id).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
  process.exit(0);
}
if (cmd === "apply") {
  const file = process.argv[3];
  const r = await viaSocket("/api/apply-file", { path: file }).catch(() => null);
  if (r) console.log(r.results.map((x) => `${x.id}: ${x.status}${x.error ? ` (${x.error})` : ""}`).join("\n") || "nothing to apply");
  else console.log("The guide is not running; it applies the settings when it starts.");
  process.exit(0);
}
// Scripting and tests: the same doors as the window, through the socket.
if (["get", "try", "mood", "undo", "keep", "confirm", "recent"].includes(cmd)) {
  const [id, raw] = process.argv.slice(3);
  const value = raw === undefined ? undefined : /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw === "true" ? true : raw === "false" ? false : raw;
  const call =
    cmd === "get" ? viaSocket("/api/values", { ids: [id] }).then((r) => r.values[id]) :
    cmd === "try" ? viaSocket("/api/preview", { id, value }) :
    cmd === "mood" ? viaSocket("/api/mood", { id, level: value ?? 1 }) :
    cmd === "undo" ? viaSocket("/api/undo", {}) :
    cmd === "keep" ? viaSocket("/api/keep", {}) :
    cmd === "confirm" ? viaSocket("/api/confirm", {}) :
    viaSocket("/api/recent-list", {});
  const r = await call.catch((e) => {
    console.error(e.message.split("\n")[0]);
    process.exit(1);
  });
  console.log(JSON.stringify(r));
  process.exit(0);
}
if (cmd === "mcp") {
  // Run by hand it reaches the same service as every other command here.
  env.TLONIX_GUIDE_SOCKET ||= SOCKET;
  env.TLONIX_GUIDE_TOKEN_FILE ||= TOKEN_FILE;
  await import("./mcp.mjs");
} else if (cmd === "serve") {
  await serve();
} else {
  console.error("usage: tlonix-guide serve | toggle | listen | open | ask TEXT | web ID | apply FILE | get ID | try ID VALUE | mood ID [LEVEL] | undo | keep | confirm | recent | mcp");
  process.exit(2);
}

// ── the service ───────────────────────────────────────────────────────────
async function serve() {
  const catalogue = loadCatalogue();
  const moods = loadMoods(catalogue);
  const events = new EventEmitter();
  events.setMaxListeners(50);
  const flakeDir = env.TLONIX_GUIDE_FLAKE || null;
  const settingsPath = env.TLONIX_GUIDE_SETTINGS || "home/settings.json";
  const configDir = join(env.XDG_CONFIG_HOME || join(homedir(), ".config"), "tlonix");
  const perUser = settingsPath === "user" || !flakeDir;
  const state = new State({
    catalogue,
    flakeDir,
    settingsPath,
    settingsFile: perUser ? join(configDir, "settings.json") : undefined,
    historyFile: join(stateDir, "history.jsonl"),
    events,
    log,
  });
  const system = new SystemChanges({
    state,
    flakeDir,
    host: env.TLONIX_GUIDE_HOST || null,
    workDir: join(stateDir, "builds"),
    systemFile: env.TLONIX_GUIDE_SYSTEM_FILE || null,
    localModel: env.TLONIX_GUIDE_LOCAL_MODEL || null,
    events,
    log,
  });
  state.approved = (text) => system.approved(text);

  await mkdir(runtimeDir, { recursive: true, mode: 0o700 });
  await chmod(runtimeDir, 0o700);
  const token = randomBytes(24).toString("hex");
  await writeFile(TOKEN_FILE, token + "\n", { mode: 0o600 });

  const kind = env.TLONIX_GUIDE_PROVIDER || "auto";
  const openai = detectOpenAiEnv(env);
  const chats = new Chats(join(stateDir, "chats"));
  const radio = new Radio({ events, log, own: ownMusic, places: musicPlaces() });
  const lokiHere = new LokiHere({
    open: async (page) => {
      const { cmd, args } = await webLaunch("loki", env, page);
      await nameWindow("loki", cmd, undefined, page).catch(() => {});
      await launch(cmd, args);
    },
    log,
    changed: (v) => events.emit("loki", { ...v, said: lokiInWords(v) }),
  });
  const helpers = new Helpers({ log, changed: (v) => events.emit("helpers", { ...v, said: helpersInWords(v) }) });
  const tlonixHere = new TlonixHere({ log, changed: (v) => events.emit("tlonix", v) });
  const doing = makeDoing({ radio, loki: lokiHere, tlonix: tlonixHere, remove: (id) => takes.removeWeb(id) });
  const account = new Account({ open: (url) => launch("xdg-open", [url]), keep: secret("orangecat-account", "OrangeCat sign-in"), log, changed: () => void account.view().then((v) => {
    if (!v.signedIn && !v.shut && !v.asking) void ourApps.forget();
    events.emit("account", v);
  }) });
  const ourApps = new OurApps({ account, file: join(stateDir, "loki-talk.json"), log });
  const products = new Products({ account, record: () => takes.record, changed: (ask) => events.emit("ask", ask) });
  // What the person told him about themselves. When it changes, a model with a
  // memory of its own begins anew before the next question: it was told the old.
  let mindChanged = false;
  const memory = await new Memory({
    file: join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tlonix-guide/memory.json"),
    changed: (view) => ((mindChanged = true), events.emit("memory", view)),
  }).load();
  const takes = new Takes({ catalogue, moods, state, radio, doing, dir: stateDir, events, log, more: { product: products.hand(), memory: memory.hand() }, first: (env.LANG || "en").slice(0, 2) });
  const ready = takes.open().catch((e) => log(`the record of what was done: ${e.message}`));
  // What the model answering now has not heard: the conversation so far, if it
  // is new to it; else what was done since without asking it.
  const heard = { chat: null, before: "", since: [], way: null };
  const recall = (blank) => {
    const out = blank ? heard.before : before(heard.since, 1500);
    heard.since = [];
    return out;
  };
  // The conversation itself, for a model that is given all of it each time.
  const pastOf = (limit) => heard.way && past(heard.way, limit);
  const claude =
      env.TLONIX_GUIDE_CLAUDE || kind === "claude-cli"
        ? {
            command: env.TLONIX_GUIDE_CLAUDE || "claude",
            mcp: { script: join(here, "mcp.mjs"), env: { TLONIX_GUIDE_SOCKET: SOCKET, TLONIX_GUIDE_TOKEN_FILE: TOKEN_FILE } },
            workDir: join(stateDir, "model"),
          }
        : null;
  // Which plan Claude Code is on, asked of itself at most every ten minutes.
  if (claude) {
    let last = { at: 0 };
    claude.plan = () => (Date.now() - last.at < 600_000 ? last : (last = { at: Date.now(), is: claudePlan(claude.command) })).is;
  }
  // The person's ChatGPT plan, once they signed in with it (model/chatgpt.mjs).
  const chatgpt = new ChatGpt({ open: (url) => launch("xdg-open", [url]), keep: secret("chatgpt-plan", "ChatGPT sign-in"), log, changed: () => provider && events.emit("models", provider.view()) });
  void chatgpt.load();
  // What a small model on this computer is told, whoever runs it: a short
  // prompt, and what the matcher knows with the values now, so it needs no
  // round to read them.
  const small = {
    systemPrompt: compactPrompt(catalogue, moods),
    hint: async (text) => {
      const sh = match(catalogue.settings, text, { limit: 3, min: 0.5 }).filter((h) => h.setting.level !== "system");
      const values = {};
      for (const { setting } of sh) values[setting.id] = await state.read(setting.id).catch(() => null);
      return hint(sh, matchMoods(moods.list, text, { min: 0.5, limit: 2 }), values);
    },
  };
  const base = () => makeProvider(kind, {
    recall,
    past: pastOf,
    model: env.TLONIX_GUIDE_MODEL || undefined,
    systemPrompt: systemPrompt(catalogue, moods),
    runTool: (name, args) => tool(name, args),
    openai,
    ollama: env.TLONIX_GUIDE_OLLAMA_MODEL
      ? {
          url: env.TLONIX_GUIDE_OLLAMA_URL || "http://127.0.0.1:11434",
          model: env.TLONIX_GUIDE_OLLAMA_MODEL,
          ...small,
        }
      : null,
    claude,
    canOfferLocal: true, // the window leads to the Models page, which has one for every computer
    log,
  });
  // What the models used (spent.mjs): counted here, shown on the Models page.
  const spent = await new Spent({ file: join(stateDir, "spent.json") }).load();
  const thinkDir = join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tlonix-guide/thinking");
  const thinking = new Thinking({ dir: thinkDir, engine: new Engine({ paths: env.TLONIX_GUIDE_THINK_ENGINE, dir: thinkDir, parts: 1 }), events, log });
  const compare = new Compare();
  // What "automatic" asks, in order, said in the window (provider.mjs, "auto").
  const given = [
    env.TLONIX_GUIDE_OLLAMA_MODEL && { kind: "ollama", model: env.TLONIX_GUIDE_OLLAMA_MODEL },
    openai?.model && { kind: "openai-compat", model: openai.model, pays: !LOOPBACK.test(openai.url) },
    env.TLONIX_GUIDE_MODEL && { kind: "api-key", model: env.TLONIX_GUIDE_MODEL, pays: true },
    claude && { kind: "claude-cli", model: "" },
  ].filter((g) => g && (kind === "auto" || kind === g.kind));
  let provider = null;
  provider = await new Chosen({
    chatgpt,
    local: thinking,
    small,
    given,
    file: join(stateDir, "model.json"),
    base,
    shared: { recall, past: pastOf, log, systemPrompt: systemPrompt(catalogue, moods), runTool: (name, args) => tool(name, args) },
    claude,
  }).load();
  void provider.askPlans().then(() => events.emit("models", provider.view()));
  // Only with a key at OpenRouter: which free models there are today.
  const freeModels = async () => {
    if (!(await provider.hasFree())) return;
    const { models } = await compare.list();
    if (turnBusy) return; // the next look at the page asks again
    await provider.freeNow(models);
    events.emit("models", provider.view());
  };
  const speechDir = join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tlonix-guide/speech");
  const speech = await new Speech({
    dir: speechDir,
    file: join(stateDir, "speech.json"),
    engine: new Engine({ paths: env.TLONIX_GUIDE_SPEECH_ENGINE, dir: speechDir }),
    given: env.TLONIX_GUIDE_WHISPER_MODEL ? { model: env.TLONIX_GUIDE_WHISPER_MODEL, language: env.TLONIX_GUIDE_VOICE_LANGUAGE || "auto" } : null,
    language: env.TLONIX_GUIDE_VOICE_LANGUAGE || (env.LANG || "en").slice(0, 2),
    workDir: join(runtimeDir, "voice"),
    events,
    log,
  }).load();
  // The welcome card: shown the first time the window opens, gone for good with one tap.
  const welcomeFile = join(stateDir, "welcomed");
  const welcomed = async () => Boolean(await readFile(welcomeFile, "utf8").catch(() => ""));

  // ── the window ──
  const uiDir = env.TLONIX_GUIDE_UI || join(root, "dist");
  let shell = null;
  let visible = false;
  let pinned = false;
  let shooting = false;
  let openedAt = 0;
  // What the launcher was told, or a file "Ask Virgil" was picked for, until the window has fetched it.
  let said = { text: "", attachments: [] };
  const bring = (text, attachments = []) => (said = { text, attachments });
  let shape = "popup"; // the window it was last opened as
  let listenWanted = false; // the speaking shortcut was pressed, until the window has seen it
  let tapped = false; // that press was a tap, not a hold
  const shellCmd = env.TLONIX_GUIDE_SHELL || null;
  const url = `http://127.0.0.1:${PORT}/#t=${token}`;

  function startShell() {
    if (!shellCmd || shell) return;
    // The address holds the token: said through the environment, which is
    // private, and not on the command line, which everyone here can read.
    const p = spawn(shellCmd, [], { stdio: ["pipe", "pipe", "inherit"], env: { ...process.env, TLONIX_GUIDE_URL: url } });
    shell = p;
    createInterface({ input: p.stdout }).on("line", (line) => {
      if (line === "hidden") onHidden();
      if (line === "shown") {
        visible = true;
        if (openedAt) log(`window shown in ${Date.now() - openedAt} ms`);
        openedAt = 0;
      }
    });
    p.on("exit", (code) => {
      log(`window program ended (${code})`);
      if (shell === p) shell = null;
      visible = false;
    });
  }
  const tell = (line) => shell?.stdin.write(line + "\n");

  async function onHidden() {
    visible = false;
    // Out of the way for a screenshot is not closed: nothing is kept.
    if (shooting) return;
    // What you see is what you keep: closing the window keeps the previews.
    if (state.pending.size) await state.keep().catch((e) => log(`keep on close: ${e.message}`));
  }

  // mode: "popup", the quick window of the shortcut; "app", a normal window.
  async function toggle(open, mode = "popup") {
    if (!shell) startShell();
    if (visible && !open) {
      tell("hide");
      return { visible: false };
    }
    provider.warm();
    openedAt = Date.now();
    tell(mode === "app" ? "window" : "show");
    visible = true;
    shape = mode;
    return { visible: true, mode };
  }

  // The speaking shortcut. The window takes the press once (/api/listen/taken),
  // whichever way it hears of it: a window only now starting asks for itself.
  async function listen(byKey = false) {
    if (line?.rec || line?.talk) line.over(); // one microphone, and each wish done once
    listenWanted = true;
    tapped = !byKey;
    // Already open, perhaps behind another window: brought forward as it is.
    // A microphone is never open where nobody can see it.
    await toggle(true, visible ? shape : "popup");
    events.emit("listen", {});
    return { visible: true };
  }
  // Not held: the take may end by itself when the person stops talking.
  function tap() {
    tapped = true;
    events.emit("tapped", {});
  }
  // Spoken to with no window of his open, Virgil needs none: the words stand on
  // the screen (line.mjs). With his window open, or without ears yet, the
  // window listens, or shows how he can come to hear.
  const picture = env.TLONIX_GUIDE_LINE ? linePicture(env.TLONIX_GUIDE_LINE, { cancel: () => line.cancel(), log }) : null;
  const hush = new Hush({ file: join(runtimeDir, "hush.json"), log });
  void hush.up();
  const aloud = {}; // a conversation on the line: filled in below, where models are asked
  const line =
    picture &&
    new Line({
      draw: picture.draw,
      front: frontWindow,
      warm: () => speech.warm(),
      hush,
      along: () => speech.along,
      begin: () => {
        const take = randomBytes(4).toString("hex");
        return { take, along: (words, { front }) => takes.along(words, { take, front }), drop: () => takes.drop(take) };
      },
      hear: (sound) => speech.hear(sound),
      take: (words, { front, take, over }) => takeIn(words, { how: "spoken", front, take, over, chat: line.talk ? aloud.chat() : undefined }),
      hand: async (words) => {
        bring(words);
        await toggle(true, visible ? shape : "popup");
        if (words) events.emit("said", {});
      },
      ask: (words, step) => aloud.ask(words, step),
      quit: () => aloud.quit(),
      talk: (on) => aloud.talk(on),
      log,
    });
  let onLine = false; // where the press went, so that letting go goes there too
  const speakKey = new HoldOrTap({
    press: () => {
      onLine = Boolean(line && (line.rec || line.talk || (speech.now && !visible)));
      if (onLine) line.press();
      else void listen(true).catch((e) => log(e.message));
    },
    release: () => (onLine ? line.release() : events.emit("released", {})),
    tap: () => (onLine ? line.tap() : tap()),
  });

  const held = heldBySystem(env);

  /** A key of the list. One that cannot be done says why, never nothing. */
  async function key(id) {
    if (id === "sheet") {
      bring("keys");
      await toggle(true, visible ? shape : "popup");
      return void events.emit("said", {});
    }
    await openKey(id).catch((e) => {
      log(`key ${id}: ${e.message}`);
      call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", "That key could not open anything", e.message, [], asVirgil(), 8000]).catch(() => {});
    });
  }

  // ── KWin: the shortcuts and the window's place, as a script loaded at run time
  async function loadKwinScript() {
    const primaryShortcut = env.TLONIX_GUIDE_SHORTCUT || "Meta+Space";
    const altShortcut = env.TLONIX_GUIDE_ALT_SHORTCUT ?? "";
    const listenShortcut = env.TLONIX_GUIDE_LISTEN_SHORTCUT ?? "Meta+Alt+Space";
    const src = (await readFile(join(root, "shell/kwin-guide.js"), "utf8"))
      .replaceAll("@@SHORTCUT@@", primaryShortcut)
      .replaceAll("@@ALT_SHORTCUT@@", altShortcut)
      .replaceAll("@@LISTEN_SHORTCUT@@", listenShortcut)
      .replaceAll("@@SHORTCUTS@@", held.virgil ? "declarative" : "kwin")
      .replaceAll("@@KEYS@@", JSON.stringify(ours(held)));
    const file = join(runtimeDir, "kwin-guide.js");
    await writeFile(file, src);
    const S = ["org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting"];
    try {
      await call(...S, "unloadScript", "s", ["tlonix-guide"]).catch(() => {});
      const [id] = await call(...S, "loadScript", "ss", [file, "tlonix-guide"]);
      const path = `/Scripting/Script${id}`;
      await call("org.kde.KWin", path, "org.kde.kwin.Script", "run").catch(() =>
        call("org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting", "start"),
      );
      log(`KWin script loaded (${[primaryShortcut, altShortcut, listenShortcut].filter(Boolean).join(", ")})`);
    } catch (e) {
      log(`KWin script: ${e.message}`);
    }
  }

  // Its swipes: a script of their own, because KWin offers swipes only to QML.
  // Left running when the service stops: they do not need it.
  async function loadSwipes() {
    const S = ["org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting"];
    try {
      await call(...S, "unloadScript", "s", ["tlonix-swipes"]).catch(() => {});
      const [id] = await call(...S, "loadDeclarativeScript", "ss", [join(root, "shell/kwin-swipes.qml"), "tlonix-swipes"]);
      await call("org.kde.KWin", `/Scripting/Script${id}`, "org.kde.kwin.Script", "run");
      log("touchpad swipes loaded");
    } catch (e) {
      log(`touchpad swipes: ${e.message}`);
    }
  }

  // Behind a locked screen nobody sees his star: the microphone closes.
  if (line) {
    const closed = (yes) => yes && (line.rec || line.talk) && line.cancel();
    void hearSignal("org.freedesktop.ScreenSaver", "ActiveChanged", closed).catch((e) => log(`locking is not heard: ${e.message}`));
    void hearSignal("org.freedesktop.login1.Manager", "PrepareForSleep", closed, systemBus()).catch((e) => log(`going to sleep is not heard: ${e.message}`));
  }

  // ── D-Bus: com.tlonix.Guide, so the shortcut can reach the service
  async function exportDbus() {
    const { Interface } = dbusPkg.interface;
    class GuideIface extends Interface {
      Toggle() {
        toggle(false).catch((e) => log(e.message));
      }
      Open() {
        toggle(true, "app").catch((e) => log(e.message));
      }
      Listen() {
        speakKey.pressed();
      }
      Key(id) {
        key(id).catch((e) => log(e.message));
      }
    }
    GuideIface.configureMembers({ methods: { Toggle: { inSignature: "", outSignature: "" }, Open: { inSignature: "", outSignature: "" }, Listen: { inSignature: "", outSignature: "" }, Key: { inSignature: "s", outSignature: "" } } });
    const bus = sessionBus();
    await bus.requestName("com.tlonix.Guide", 0);
    bus.export("/com/tlonix/Guide", new GuideIface("com.tlonix.Guide"));
    // KWin's scripts hear a key go down, never up; the desktop tells that itself.
    await hearSignal("org.kde.kglobalaccel.Component", "globalShortcutReleased", (component, name) => component === "kwin" && name === "Tlonix Guide (Speak)" && speakKey.released()).catch((e) => log(`letting go of a key is not heard: ${e.message}`));
  }

  // What the model may see of the screen: only on request, Virgil's own window
  // out of the way for the moment of the shot, and the window told it happened.
  const screen = {
    enabled: env.TLONIX_GUIDE_SCREEN !== "0",
    dir: join(runtimeDir, "screen"),
    told: (what) => events.emit("looked", { what, at: Date.now() }),
    hide: async () => {
      if (!visible) return;
      shooting = true;
      tell("hide");
    },
    show: async () => {
      if (!shooting) return;
      tell("show");
      visible = true;
      setTimeout(() => (shooting = false), 500);
    },
  };
  const tool = async (name, args) => {
    if (unwanted) throw new Error("the person stopped this answer: do nothing more");
    return await runTool(name, args || {}, toolCtx());
  };
  // Worlds from a sentence (maker.mjs). They join the choices of the catalogue.
  const worldSetting = catalogue.byId.get("world");
  const shipped = worldSetting?.options ?? [];
  let lookedUse = null;
  const maker = new Maker({
    parts: makerParts(env),
    home: join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tlonix-guide/worlds"),
    log,
    // "Weather from the internet" switched off means this too.
    then: async (when) => ((await state.read("weather").catch(() => false)) === true ? await weatherThen(when) : null),
    changed: (draft) => void joinWorlds().then(() => events.emit("draft", draft)),
    sketched: (set) => events.emit("sketches", set),
    // Fresh eyes: the same model, in a session that knows nothing of this one. Paid for like the answer.
    eyes: async (q) => {
      const r = await provider.look(q);
      lookedUse = plus(lookedUse, r?.used);
      return r?.text;
    },
  });
  ownWorlds.list = () => maker.list();
  const joinWorlds = async () => {
    if (worldSetting) worldSetting.options = [...shipped, ...(await maker.list()).map((w) => ({ value: w.id, label: w.name }))];
  };
  await joinWorlds();
  // His own desktop (desk.mjs). What he would type there is shown first.
  const desk = new Desk({ parts: deskParts(env), home: join(env.XDG_DATA_HOME || join(homedir(), ".local/share"), "tlonix-guide/desk"), sockets: join(runtimeDir, "door"), log, changed: () => events.emit("desk", desk.view()) });
  const askDesk = async (texts, site) => {
    if (!visible) await toggle(true, "app").catch((e) => log(`window: ${e.message}`));
    return await products.confirm({ product: site, title: "may he type this there, and send it?", lines: texts });
  };
  const lang = /^[a-z]{2}/.exec(env.LANG || "")?.[0] ?? "en";
  let reading = new Reading({ lang }); // the web, as this conversation has seen it
  const readings = new Map(); // conversation → its Reading, for one that is taken up again
  const report = async (r) => {
    const file = await writeReport({ ...r, dir: await reportsDir(run), lang });
    log("a report was written");
    const opened = await launch("xdg-open", [file]).then(() => true, (e) => void log(`report: ${e.message}`));
    return { file, name: basename(file), opened: Boolean(opened) };
  };
  // For a model, in a conversation with the person: only what they said in it.
  let ownWords = null; // the person's messages, while one of them is being answered
  let minded = []; // what was kept or forgotten for this answer, in sentences
  const mind = {
    async remember(words) {
      if (!ownWords) throw new Error("only in a conversation with the person");
      const { same, ...item } = memory.fresh(quoted(words, ownWords));
      if (same) return { known: same.text };
      minded.push(await takes.mind([item], true, { by: "model" }));
      return { remembered: item.text, note: "The window tells them." };
    },
    async forget(id) {
      if (!ownWords) throw new Error("only in a conversation with the person");
      const item = memory.items.find((i) => i.id === id);
      if (!item) throw new Error("there is no such line; the letters stand in [ ] before each");
      minded.push(await takes.mind([item], false, { by: "model" }));
      return { forgotten: item.text, note: "The window tells them." };
    },
  };
  const trying = new Trying({ log, changed: (t) => events.emit("trying", t) });
  const law = new Law();
  const beside = new Beside({
    open: async () => {
      const found = await findToOpen("Terminal").then((f) => f ?? findToOpen("Konsole"));
      if (!found) throw new Error("there is no terminal on this computer");
      await openThing(found);
    },
    show: () => toggle(true, "app"),
  });
  const mail = new Mail({
    keep: secret("mailbox", "mailbox"),
    run: runMail(env.TLONIX_GUIDE_PYTHON || "python3"),
    log,
    changed: (v) => events.emit("mail", v),
    confirm: async (q) => (visible || (await toggle(true, "app").catch(() => {})), await products.confirm(q)),
  });
  const calendars = new Calendars({
    keep: secret("calendars", "calendars"),
    open: (address) => launch("xdg-open", [address]),
    changed: (v) => events.emit("calendars", v),
  });
  const toolCtx = () => ({ mail, calendars, helpers, law, beside, loki: lokiHere, tlonix: tlonixHere, mind, trying, state, system, catalogue, moods, screen, doing, namesStay: () => namesStay, reading, report, products, desk, ask: askDesk, maker, stopped: () => unwanted, outside: () => !turnBusy, confirm: async (q) => (visible || (await toggle(true, "app").catch(() => {})), await products.confirm(q)) });
  const offers = offerSource(() => systemStatus());
  // The setup that suits this computer: read anew each time, it takes milliseconds.
  async function setup() {
    const hears = await speech.view();
    const pc = await facts({ dir: speech.dir });
    const settings = await system.systemSettings().then((s) => s?.data ?? null, () => null);
    const waiting = [...system.proposals.values()].some((p) => p.kind === "setup");
    return { machine: inWords(pc), metered: pc.metered, items: suggest(pc, { speech: hears, settings: waiting ? null : settings, think: await thinking.view(), thinking: provider.name !== "none" }) };
  }
  // An update that is ready (tlonix.updates): said once through the desktop's
  // notifications, then offered in the window until used or put off.
  const UPDATE_FILE = env.TLONIX_GUIDE_UPDATE_FILE || "/var/lib/tlonix/update/pending.json";
  const update = updateSource(() => readFile(UPDATE_FILE, "utf8"), () => realpath("/run/current-system"));
  const HELD_FILE = env.TLONIX_GUIDE_HELD_FILE || "/var/lib/tlonix/update/held.json";
  const heldBack = async () => readFile(HELD_FILE, "utf8").then((t) => heldOffer(JSON.parse(t)), () => []).catch(() => []);
  const startUnit = (unit) =>
    new Promise((resolve, reject) =>
      spawn("systemctl", ["start", "--no-block", unit], { stdio: "ignore" })
        .on("error", reject)
        .on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`systemctl exited ${code}`)))),
    );
  const toldUpdate = new Set();
  const lookForUpdate = async () => {
    const [u] = [...(await update()), ...(await heldBack())];
    if (!u || toldUpdate.has(u.id)) return;
    toldUpdate.add(u.id);
    const how = env.TLONIX_GUIDE_SHORTCUT || "Meta+Space";
    call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", u.text, u.action === "fetch" ? `Getting them now can use a lot of data. Press ${how} to choose.` : `Use it now, or it is used at the next restart. Press ${how}.`, [], asVirgil(), 12000]).catch((e) => log(`notification: ${e.message}`));
  };
  setInterval(lookForUpdate, 10 * 60 * 1000).unref();
  setTimeout(lookForUpdate, 60 * 1000).unref();

  // After a freeze AND during live low-capacity pressure: check whether this
  // Tlonix computer is struggling and whether another online computer or
  // always-on Hetzner server in Loki can take some of the work.
  const struggleFile = join(stateDir, "struggle-told");
  let lastOffloadTold = { id: "", at: 0 };
  const readFleetDevices = async () => {
    const who = await account.view().catch(() => ({ signedIn: false }));
    if (!who.signedIn) return [];
    const r = await ourApps.call("loki", "loki_machines", {}).catch(() => null);
    return Array.isArray(r?.structured?.machines) ? r.structured.machines : [];
  };
  const lookForStruggle = async () => {
    const toldAt = Number(await readFile(struggleFile, "utf8").catch(() => 0)) || 0;
    const health = await computer();
    const { struggles } = health;
    if (struggles?.length) {
      const apps = await menuApps();
      const s = struggleSays(struggles, toldAt, undefined, (id) => apps.find((a) => basename(a.file, ".desktop") === id)?.name);
      if (s) {
        await mkdir(stateDir, { recursive: true });
        await writeFile(struggleFile, String(s.at));
        await call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", s.title, `${s.body} To look into it, open my window: Settings, then “This computer”.`, [], asVirgil(), s.stays ? 0 : 12000]);
      }
    }
    // Live low-capacity offload check (at most once per 30 minutes per target).
    const nowMs = Date.now();
    const devices = await readFleetDevices();
    const advice = offloadSuggestion(health, devices, {
      hostname: hostname(),
      load: { load1: loadavg()[0], cpus: cpus().length },
    });
    if (advice && (advice.id !== lastOffloadTold.id || nowMs - lastOffloadTold.at > 30 * 60 * 1000)) {
      lastOffloadTold = { id: advice.id, at: nowMs };
      await call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", advice.title, advice.body, [], asVirgil(), 14000]).catch((e) => log(`offload notify: ${e.message}`));
    }
  };
  const struggled = () => lookForStruggle().catch((e) => log(`freeze notes: ${e.message}`));
  setTimeout(struggled, 30 * 1000).unref();
  setInterval(struggled, 2 * 60 * 1000).unref();

  // A build that finishes while nobody looks at the window says so once, through
  // the desktop's own notifications, and stays there until it is read: it waits
  // for the person's yes. An open window that is behind another says so itself
  // (/api/system/unseen).
  const told = new Set();
  events.on("system", (p) => {
    if (p.status === "built" && !visible) tellReady(p);
  });
  function tellReady(p) {
    if (told.has(p.id)) return;
    told.add(p.id);
    const how = env.TLONIX_GUIDE_SHORTCUT || "Meta+Space";
    call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", "Ready for your approval", `${p.sentence} Press ${how}.`, [], asVirgil(), 0]).catch((e) => log(`notification: ${e.message}`));
  }

  // ── routes ──
  const values = async (ids) => {
    const out = {};
    await Promise.all(
      ids.map(async (id) => {
        const s = catalogue.byId.get(id);
        if (!s) return;
        try {
          const v = await state.read(id);
          out[id] = { value: v, said: say(s, v, s.optionsFrom ? await state.options(id).catch(() => []) : undefined) };
        } catch (e) {
          out[id] = { error: e.message.split("\n")[0] };
        }
      }),
    );
    return out;
  };

  /** Apps, each with whether this computer has it. */
  const marked = async (apps) => {
    const have = new Set([...(await system.installed()), ...(await addedWebApps())]);
    return apps.map((a) => ({ ...a, installed: have.has(a.attr || a.id) }));
  };

  let turnBusy = false;
  void freeModels().catch((e) => log(`free models: ${e.message}`));
  let unwanted = false; // the answer at work was stopped: it does nothing more
  /** Stops it wherever it is: before a model was even asked there is nothing to
   *  break off yet, so it is told again until the answer is over. */
  const stopTurn = () => {
    if (!turnBusy) return;
    unwanted = true;
    provider.stop();
    const again = setInterval(() => (turnBusy && unwanted ? provider.stop() : clearInterval(again)), 100);
  };
  // What he answered last, and where: "no" is about that, never about
  // something older. { chat, question, did, proposal }
  let lastly = null;
  let namesStay = false; // this turn is a question from a page: names stay here
  const dropped = new Set(); // conversations removed while they were being answered
  /** Something said or typed, wherever it was: what is plain is done; the rest is told. */
  async function takeIn(text, { how, chat, id, front, take = randomBytes(4).toString("hex"), over = () => false } = {}) {
    await ready;
    const t0 = Date.now();
    const short = chat ? shortAnswer(text) : null;
    if (short) {
      const was = lastly?.chat === chat ? lastly : null;
      const waiting = was?.proposal && ["proposed", "building", "built"].includes(system.proposals.get(was.proposal)?.status);
      const plain = async (line, more = {}) => {
        await takes.drop(take);
        lastly = null;
        await remember(chat, text, line, [], { id });
        return { text: line, done: false, changed: [], undo: false, tried: false, rest: "", ...more };
      };
      if (was?.ask && short !== "undo" && products.waiting().some((a) => a.id === was.ask)) {
        if (short === "no") return (await products.answer(was.ask, false), await plain("All right, I leave it."));
        const { hard } = products.waiting().find((a) => a.id === was.ask);
        if (hard) return await plain("That one needs your yes in the window.", { yes: true });
        const a = await products.answer(was.ask, true);
        return await plain(a.status === "done" ? `Done: ${a.title}.` : `That did not work: ${a.said}`.slice(0, 300), { done: a.status === "done" });
      }
      if (was?.trying && short !== "undo" && trying.list().some((t) => t.id === was.trying && t.status === "asks")) {
        trying.answer(was.trying, short === "yes");
        return await plain(short === "yes" ? "It opens when it is here." : "All right, I leave it.");
      }
      if (was?.question && short !== "undo") {
        await takes.drop(take);
        return { text: "", done: false, changed: [], undo: false, tried: false, rest: text };
      }
      if (waiting && short !== "yes") {
        await system.cancel(was.proposal);
        return await plain("All right, that stays as it is.");
      }
      if (waiting) return await plain("Your yes goes in the window: it asks for your password.", { yes: true });
      if (short === "yes") return await plain("All right.");
      if (short === "no" && !was?.did) return await plain("All right, I change nothing.");
    }
    // "Remove Kdenlive": got ready at once, and it waits for the yes in the window.
    const gone = system.flakeDir ? removeWish(text, await system.installed()) : null;
    if (gone) {
      await takes.drop(take);
      const p = await system.propose({ kind: "remove", value: gone }, "window");
      if (over()) {
        await system.cancel(p.id);
        return { text: "", done: false, changed: [], undo: false, tried: false, rest: "" };
      }
      lastly = { chat, proposal: p.id };
      system.build(p.id).catch((e) => log(`build: ${e.message}`));
      const line = `${p.sentence} I am getting it ready; it waits for your yes.`;
      await remember(chat, text, line, [], { id });
      return { text: line, done: false, changed: [], undo: false, tried: false, yes: true, rest: "" };
    }
    // "Let me try Blender": one of the catalogue, so no model is needed. One that is here already just opens.
    const test = tryWish(text);
    if (test && !over()) {
      await takes.drop(take);
      const here = (await menuApps().catch(() => [])).some((a) => a.name === test.name);
      const r = await (here ? doing.open(test.name) : trying.begin(test.attr, test.name)).catch((e) => ({ line: `That did not work: ${e.message}.` }));
      const line = r.line ?? r.said ?? r.none;
      lastly = { chat, trying: r.id, did: Boolean(r.id) };
      heard.since.push({ role: "user", content: text }, { role: "assistant", content: line });
      await remember(chat, text, line, [], { id });
      return { text: line, done: Boolean(r.id || r.said), changed: [], undo: false, tried: false, rest: "" };
    }
    // "Something calmer", while music plays; right after a change of the look it is about that.
    const more = radio.status().playing && !lastly?.look ? moreWish(text) : null;
    if (more && !over()) {
      await takes.drop(take);
      const act = await takes.record.do({ by: how === "spoken" ? "spoken" : "typed", take, parts: [{ hand: "music", do: { more } }] });
      const line = takes.done(act).join(" ");
      const did = act.parts[0].state === "done";
      lastly = { chat, did };
      heard.since.push({ role: "user", content: text }, { role: "assistant", content: line });
      await remember(chat, text, line, [], { id });
      return { text: line, done: did, changed: [], undo: did, tried: false, rest: "" };
    }
    if (asksPlaying(text) && radio.status().playing) {
      await takes.drop(take);
      heard.since.push({ role: "user", content: text }, { role: "assistant", content: radio.line });
      await remember(chat, text, radio.line, [], { id });
      return { text: radio.line, done: false, changed: [], undo: false, tried: false, rest: "" };
    }
    // "Remember that I'm vegetarian": kept word for word, no model needed.
    const wish = memoryWish(text);
    if (wish) {
      await takes.drop(take);
      if (over()) return { text: "", done: false, changed: [], undo: false, tried: false, rest: "" };
      const kept = await minding(wish, { text, how: how === "spoken" ? "spoken" : "typed" });
      heard.since.push({ role: "user", content: text }, { role: "assistant", content: kept.text });
      lastly = { chat, did: kept.undo };
      await remember(chat, text, kept.text, [], { id });
      return { ...kept, done: kept.undo, changed: [], tried: false, rest: "" };
    }
    const r = await takes.take(text, { take, how: how === "spoken" ? "spoken" : "typed", front });
    // Nobody here to answer: the place the words are about is better than nothing.
    if (provider.name === "none" && r.rest && !r.text) {
      const hits = match(catalogue.settings, text, { limit: 3 });
      if (confident(hits)) return { ...r, page: { page: "settings", setting: hits[0].setting.id }, rest: "" };
    }
    if (r.text) {
      log(`done in ${Date.now() - t0} ms${r.rest ? ", the rest is for a model" : ""}`);
      heard.since.push({ role: "user", content: text }, { role: "assistant", content: r.text });
      lastly = { chat, did: r.undo, look: r.changed.length > 0 };
      await remember(chat, text, r.text, [], { id });
    }
    return r;
  }
  /** A plain wish about what he knows of them: { text, undo }. */
  async function minding(wish, how) {
    try {
      if (wish.keep) {
        const { same, ...item } = memory.fresh(wish.keep);
        return same ? { text: `I know that already: “${same.text}”`, undo: false } : { text: await takes.mind([item], true, how), undo: true };
      }
      const items = wish.all ? memory.items : memory.about(wish.drop);
      if (!items.length) return { text: wish.all ? "I have kept nothing about you." : "I had not kept that.", undo: false };
      if (items.length > 1 && !wish.all) return { text: "Several things I keep are about that. Ask “What do you know about me?” and press Forget beside the one you mean.", undo: false };
      return { text: await takes.mind(items, false, how), undo: true };
    } catch (e) {
      return { text: `${e.message[0].toUpperCase()}${e.message.slice(1)}.`, undo: false };
    }
  }
  /** Two lines into a conversation: what was said, and the answer. */
  // `where`: { id, after, again } as the window asked it (see /api/ask).
  const remember = async (chat, wish, answer, attachments = [], { id = String(Date.now()), after, again, lost, model, used, drew } = {}) => {
    if (!chat || !answer || dropped.delete(chat)) return;
    const said = { id: `a${id}`, role: "assistant", content: answer, ...(model ? { model } : {}), ...(used ? { used } : {}), ...(drew ? { drew } : {}) };
    const asked = { id: lost || `u${id}`, role: "user", content: wish, ...(attachments.length ? { attachments: attachments.map((a) => ({ kind: a.kind, name: a.name })) } : {}) };
    await (again ? chats.add(chat, [said], again) : chats.add(chat, [asked, said], after)).catch((e) => log(`conversation not saved: ${e.message}`));
  };
  /** Fetches a model to this computer and has Virgil think with it; told as it goes. */
  const getModel = (id) =>
    thinking
      .fetch(id)
      .then(async (here) => {
        while (turnBusy) await new Promise((r) => setTimeout(r, 300)); // an answer is not cut off
        if (here) await provider.pick(`local:${id}`).then(() => provider.warm());
        else provider.settle();
        events.emit("models", provider.view());
      })
      .catch((e) => log(`model: ${e.message}`));
  /**
   * One wish answered by a model; `send` is told as it goes. Asked by the
   * window (/api/ask) and by the line in a conversation, one at a time.
   */
  async function turn(wish, { attachments = [], chat, on, send = () => {}, spoken = "", id, after, again, other }) {
    turnBusy = true;
    unwanted = false;
    events.emit("draft", null);
    maker.begin(wish);
    lookedUse = null;
    lastly = null; // a "yes" said from now on is no answer to what was asked before
    const doneBefore = products.did.length;
    const proposals = new Set(system.proposals.keys());
    const asked = new Set(products.waiting().map((a) => a.id));
    const newAsk = () => products.waiting().filter((a) => !asked.has(a.id));
    // The newest that he proposed now and that still waits.
    const proposed = () => [...system.proposals.values()].filter((p) => !proposals.has(p.id) && ["proposed", "building", "built"].includes(p.status)).at(-1)?.id;
    const t0 = Date.now();
    try {
      if (other) await provider.lend(other); // this one answer
      if (chat && chat !== heard.chat) {
        if (heard.chat) provider.fresh();
        heard.chat = chat;
        heard.since = [];
        maker.given = [];
        reading = readings.get(chat) ?? new Reading({ lang });
        // One from before the last start: what it has seen is not known any more.
        if (!readings.has(chat) && (await chats.get(chat))?.messages?.length) reading.unsure();
        readings.delete(chat);
        readings.set(chat, reading);
        if (readings.size > 40) readings.delete(readings.keys().next().value);
      }
      if (attachments.length) reading.unsure();
      // What a World can be made from: the newest pictures of this conversation, in the order they came.
      maker.given = [...maker.given, ...attachments.filter((a) => a.kind === "image" && !maker.given.some((g) => g.dataBase64 === a.dataBase64))].slice(-8);
      reading.begin(wish);
      // Where in the conversation this stands: at its end, or beside an earlier
      // question (asked in other words) or answer (tried again). Then a model
      // that keeps its own memory begins anew, from the way that leads here.
      const c = chat ? await chats.get(chat) : null;
      const asked = again && c?.messages.find((m) => m.id === again && m.role === "user");
      // Never kept (the first answer failed): a new question, under the name the window has for it.
      const lost = !asked && MESSAGE.test(String(again ?? "").slice(1)) && String(again)[0] === "u" ? again : undefined;
      if (!asked) again = undefined;
      const from = asked ? asked.parent : after === null || c?.messages.some((m) => m.id === after) ? after : c?.head;
      if (c && (asked || from !== c.head)) {
        provider.fresh();
        heard.since = [];
        reading.unsure();
      }
      heard.way = chat ? way(c, from) : null;
      heard.before = before(heard.way, 60_000, 8000);
      if (mindChanged) provider.fresh(), (mindChanged = false);
      ownWords = [...(heard.way ?? []).filter((m) => m.role === "user").map((m) => m.content), wish];
      minded = [];
      const spot = { id, after: from, again, lost };
      // "play some jazz", "open SoundCloud": done at once, no model needed.
      const did = attachments.length || other ? null : await doing.atOnce(wish).catch((e) => void log(`at once: ${e.message}`));
      if (did) {
        send("tool", { name: did.tool });
        send("done", { ok: true, text: did.text, ms: Date.now() - t0 });
        log(`done at once in ${Date.now() - t0} ms`);
        heard.since.push({ role: "user", content: wish }, { role: "assistant", content: did.text });
        lastly = { chat, question: true }; // not in the record: a "no" to it is for a model
        await remember(chat, wish, did.text, attachments, spot);
        return { ok: true, text: did.text, changed: true };
      }
      // A mood, or "a bit more/less" of the one being tried: no model needed.
      const more = /^\s*(?:(?:a\s+)?(?:bit|little|tad|touch)\s+|slightly\s+)?(more|less)(?:\s+please)?\s*[.!]*\s*$/i.exec(wish);
      const sh = match(catalogue.settings, wish, { limit: 3 });
      const mh = matchMoods(moods.list, wish);
      if (!attachments.length && !other && !asks(wish) && ((more && state.mood) || confidentMood(mh, sh))) {
        const id = more && state.mood ? state.mood.id : mh[0].mood.id;
        const level = more && state.mood ? state.mood.level + (more[1].toLowerCase() === "more" ? LEVEL_STEP : -LEVEL_STEP) : 1;
        const card = await applyMood(state, moods, id, level);
        const ms = Date.now() - t0;
        log(`mood ${id} at ${card.mood?.level.toFixed(2)} in ${ms} ms`);
        const how = card.mood.level < 1 ? " (a bit less)" : card.mood.level > 1 ? " (a bit more)" : "";
        const line = `${card.mood.name}: ${card.mood.say}${how}.`;
        send("done", { ok: true, text: line, provider: "moods", firstTool: ms, ms });
        heard.since.push({ role: "user", content: wish }, { role: "assistant", content: line });
        lastly = { chat, did: true };
        await remember(chat, wish, line, attachments, spot);
        return { ok: true, text: line, changed: true };
      }
      // What this turn changed, from the state itself: whatever tool or mood did it.
      const was = new Map([...state.pending].map(([id, p]) => [id, p.value]));
      const changed = () =>
        [...state.pending]
          .filter(([id, p]) => !was.has(id) || was.get(id) !== p.value)
          .map(([id, p]) => ({ setting: catalogue.byId.get(id), from: p.before, to: p.value }));
      const looked = new Map(); // the apps he found, whichever words he looked with
      const where = cleanWhere(catalogue, on);
      const beside = spoken + (where ? await besideWords(catalogue, where, { read: values, health: () => computer().then(healthWords) }) : "");
      // Asked from a page, a question changes nothing: the names of networks,
      // devices and pictures stay here.
      namesStay = Boolean(where) && asks(wish);
      // Only a model that is surely on this computer is told what is marked "only here".
      const known = memory.told({ online: provider.name !== "local" });
      if (known) reading.shown = true;
      const stopped = { ok: false, stopped: true, text: "" };
      let partly = "";
      const r = unwanted ? stopped : await provider.ask(
        wish,
        (ev) => {
          // Addresses the model's own maker found for it: they may be read now.
          if (ev.type === "found") return reading.found(ev.urls);
          if (ev.type === "tool" && /search_apps$/.test(ev.name))
            for (const a of withChoices(searchApps(ev.input?.query || "", { category: ev.input?.category || "", limit: 6 }), 6)) looked.set(a.attr || a.id, a);
          if (ev.type === "text") partly += ev.text;
          // What World he will make, in his words, before the minutes it takes.
          if (ev.type === "tool" && ev.name === "world_guide" && ev.input?.plan) send("text", { text: `${String(ev.input.plan).slice(0, 400)}\n\n` });
          send(ev.type, ev);
        },
        attachments,
        beside + known,
      ).catch((e) => ({ ok: false, threw: true, error: e.message, text: "" }));
      if (unwanted) r.stopped = true;
      r.used = plus(r.used, lookedUse);
      const drew = maker.answer;
      if (r.used) spent.add(r.used, { model: r.model ?? provider.served, worlds: [...drew.worlds], sketched: drew.sketched, from: drew.from });
      if (r.used && (drew.worlds.size || drew.sketched)) r.drew = true;
      log(`model turn: first token ${r.firstToken ?? "-"} ms, total ${Date.now() - t0} ms`);
      const changes = changed();
      // A mood the model chose is named, as when it is typed.
      const honest = honestReply(r.text || (state.mood && changes.length ? `${state.mood.name}: ${state.mood.say}.` : ""), changes);
      for (const d of honest.dropped) log(`reply corrected (${d.why}): ${d.sentence}`);
      const apps = looked.size ? await marked(choicesUnder(honest.text, [...looked.values()])) : [];
      // An answer that was stopped or broke off leaves nothing waiting for a yes.
      const whole = r.ok && !r.stopped;
      if (!whole) for (const a of newAsk()) await products.answer(a.id, false).catch(() => {});
      // One thing waits: then the last sentence is its question, and no other.
      // A "yes" after it can mean nothing else.
      // What he kept or forgot is said by the code that did it, before his words.
      if (minded.length) honest.text = [minded.join("\n"), honest.text].filter(Boolean).join("\n\n");
      const one = newAsk().length === 1 ? newAsk()[0] : null;
      if (one) honest.text = askLine(honest.text, one);
      const inAccount = products.did.slice(doneBefore);
      if (!whole && inAccount.length) r.error = `${r.error || "It was stopped"}. Before that he did: ${inAccount.join("; ")}. "Undo" takes back the last one.`;
      lastly = { chat, question: isQuestion(honest.text), did: changes.length > 0 || inAccount.length > 0, proposal: proposed(), ask: one?.id };
      if (r.threw && !r.stopped) send("error", { message: r.error });
      else send("done", { ...r, text: honest.text, corrected: honest.dropped.length + (one ? 1 : 0), ...(minded.length ? { undo: true } : {}), ...(looked.size ? { apps } : {}) });
      if (r.ok && !(spoken && isAside(honest.text))) await remember(chat, wish, honest.text, attachments, { ...spot, model: r.model, used: r.used, drew: r.drew });
      // Stopped: what stood there until then is kept, as it is seen.
      else if (r.stopped && !spoken) await remember(chat, wish, partly.trim() || "Stopped.", attachments, spot);
      if (r.provider) log(`answered by ${r.provider}${r.firstTool != null ? `, first change at ${r.firstTool} ms` : ""}`);
      return { ok: r.ok, stopped: r.stopped, error: r.error, provider: r.provider, text: honest.text, changed: changes.length, changes, proposal: proposed(), asks: newAsk().map((a) => a.id), inAccount, apps };
    } catch (e) {
      send("error", { message: e.message });
      return { ok: false, error: e.message };
    } finally {
      if (other) provider.giveBack();
      maker.end();
      turnBusy = false;
      unwanted = false;
      namesStay = false;
      ownWords = null;
    }
  }

  // ── a conversation on the line ──
  // The same conversation the window would have: it is kept with the others
  // and can be opened there. A new one begins ten minutes after the last.
  const TALK_AGAIN = 10 * 60_000;
  let talkChat = null;
  let talkEnded = 0;
  let toOpen = null; // a conversation the window should show, until it has seen it
  Object.assign(aloud, {
    talk(on) {
      if (!on) return void (talkEnded = Date.now());
      provider.warm();
      if (!talkChat || Date.now() - talkEnded > TALK_AGAIN) talkChat = `s${randomBytes(9).toString("hex")}`;
    },
    chat: () => talkChat,
    quit: stopTurn,
    async ask(words, step = () => {}) {
      if (turnBusy) return { text: "I am still answering in the window. Say that again in a moment." };
      const r = await turn(words, { chat: talkChat, spoken: SPOKEN, send: (type, ev) => type === "tool" && step(stepLine(ev.name, ev.input)) });
      if (r.stopped) {
        // Broken off: nothing of it stays, and what it proposed is not built.
        if (r.changes?.length && !visible) await state.putBack(r.changes.map((c) => c.setting.id)).catch((e) => log(`put back: ${e.message}`));
        if (r.proposal) await system.cancel(r.proposal).catch((e) => log(`cancel: ${e.message}`));
        events.emit("pending", state.card());
        return { text: r.inAccount?.length ? `Stopped. Already done: ${r.inAccount.join("; ")}.` : "" };
      }
      if (r.provider === "none") {
        await aloud.show();
        return { text: "For that I need an AI. The window shows which ones there are." };
      }
      if (r.ok && isAside(r.text) && !r.changed && !r.proposal) return { aside: true };
      // Without a window there is no Keep button: what was changed stays, and
      // "undo" takes it back. A screen change still waits for its own yes.
      if (state.pending.size && !visible) await state.keep().catch((e) => log(`keep: ${e.message}`));
      if (!r.ok) {
        // What was done before it failed is said, never left in silence.
        const did = (r.changes ?? []).map((c) => sayChange(c.setting, c.from, c.to)).join("; ");
        if (state.confirming.size || r.proposal) await aloud.show();
        return { text: `${did ? `${did}. Then the AI stopped answering.` : "The AI did not answer."} ${String(r.error || "").slice(0, 300)}`.trim(), changed: Boolean(did) };
      }
      if (isAside(r.text)) r.text = "";
      if (r.apps?.length || r.proposal || r.asks?.length || r.text.length > SHORT || state.confirming.size) await aloud.show(r.apps);
      // Many changes are a list, and no line: he has said it in his own words,
      // and the whole list is in the conversation.
      const text = r.changed > 2 ? r.text.split("\n\n")[0] : r.text;
      return { text: text || (r.changed ? "Done." : "I have no answer to that."), changed: Boolean(r.changed) };
    },
    async show(apps = []) {
      toOpen = { id: talkChat, apps };
      await toggle(true, visible ? shape : "app");
      events.emit("chat", {});
    },
    /** The window asks which conversation it should show, once. */
    opened() {
      const now = toOpen ?? { id: null, apps: [] };
      toOpen = null;
      return now;
    },
  });
  const routes = {
    "GET /api/catalogue": async () => ({
      groups: catalogue.groups,
      places: catalogue.places,
      areas: catalogue.areas,
      settings: publicView(catalogue, await state.missing()),
      moods: publicMoods(moods),
      speech: await speech.view(),
      listenShortcut: env.TLONIX_GUIDE_LISTEN_SHORTCUT ?? "Meta+Alt+Space",
      model: provider.name,
      models: provider.view(),
      thinking: await thinking.view(),
      playing: radio.status(),
      welcome: !(await welcomed()),
    }),
    "GET /api/offers": async () => ({ offers: [...(await update()), ...(await heldBack()), ...(await offers()), ...setupOffer((await setup()).items), ...speechOffer(await speech.view()), ...appOffer(await system.installed())] }),
    // "Use it now": switch to the update already installed for the next
    // start. polkit lets the person at the machine start this one unit.
    "POST /api/update/apply": async () => {
      await startUnit("tlonix-update-apply.service");
      return { ok: true };
    },
    // "Get them now": over this connection, because the person said so.
    "POST /api/update/now": async () => {
      await startUnit("tlonix-update-now.service");
      return { ok: true };
    },
    // The shelves of apps, or with ?q= the few that the words name.
    // A name that has several answers (WhatsApp: its own web app, ZapZap,
    // Signal) comes with all of them, so the person chooses.
    "GET /api/apps": async (req, res, u) => {
      const installed = [...(await system.installed()), ...(await addedWebApps())];
      const q = (u.searchParams.get("q") || "").slice(0, 80);
      if (!q) return { shelves: shelves(installed) };
      return { named: isAppName(q), apps: await marked(withChoices(searchApps(q, { limit: 2 }))) };
    },
    // A web app is added or removed at once: the tap is the yes, and it is one file.
    "POST /api/webapp": async (req) => {
      const { id, remove } = await readJson(req);
      return remove ? removeWebApp(String(id || "")) : addWebApp(String(id || ""));
    },
    "POST /api/welcome/dismiss": async () => {
      await mkdir(stateDir, { recursive: true });
      await writeFile(welcomeFile, `${new Date().toISOString()}\n`);
      return { ok: true };
    },
    "POST /api/values": async (req) => ({ values: await values(((await readJson(req)).ids || []).slice(0, 40)) }),
    "GET /api/options": async (req, res, u) => ({ options: await state.options(u.searchParams.get("id")) }),
    "POST /api/preview": async (req) => {
      const b = await readJson(req);
      const t = Date.now();
      const card = await state.preview(b.changes || [{ id: b.id, value: b.value }], b.source === "local" ? "window" : "window");
      return { card, ms: Date.now() - t };
    },
    // The page of System Settings a setting is on.
    "POST /api/open-screen": async (req) => ({ opened: (await openScreen(catalogue, String((await readJson(req)).id || ""))).name }),
    "GET /api/pages": async () => ({ pages: await systemPages() }),
    "POST /api/pages/open": async (req) => ({ opened: (await openSystemPage(String((await readJson(req)).id || ""))).name }),
    "GET /api/computer": () => computer(),
    "GET /api/devices": async () => {
      const [health, devices] = await Promise.all([computer(), readFleetDevices()]);
      const advice = offloadSuggestion(health, devices, {
        hostname: hostname(),
        load: { load1: loadavg()[0], cpus: cpus().length },
      });
      return { devices, offload: advice ? { title: advice.title, body: advice.body, target: advice.target } : null };
    },
    "POST /api/keep": () => state.keep(),
    "POST /api/confirm": () => state.confirm(),
    "POST /api/put-back": async (req) => {
      const ids = ((await readJson(req)).ids || []).filter((id) => state.pending.has(id));
      await state.putBack(ids);
      state.events?.emit("pending", state.card());
      return state.card();
    },
    "POST /api/mood": async (req) => {
      const b = await readJson(req);
      const t = Date.now();
      const card = await applyMood(state, moods, String(b.id || ""), b.level ?? 1);
      return { card, ms: Date.now() - t };
    },
    "POST /api/undo": () => state.undoPending(),
    "GET /api/pending": () => state.card(),
    "GET /api/recent": async () => ({ recent: await state.recent() }),
    "POST /api/recent-list": async () => ({ recent: await state.recent() }),
    "POST /api/undo-kept": async (req) => state.undoKept(String((await readJson(req)).commit || "")),
    "POST /api/toggle": async (req) => {
      const { open, mode, page } = await readJson(req);
      if (open && /^[a-z]{1,20}$/.test(page ?? "")) {
        said = { text: "", attachments: [], page };
        events.emit("said", {});
      }
      return toggle(Boolean(open), mode === "app" ? "app" : "popup");
    },
    "GET /api/keys": async () => ({ groups: await keysNow({ held, chosen: { virgil: env.TLONIX_GUIDE_SHORTCUT, virgilSpeak: env.TLONIX_GUIDE_LISTEN_SHORTCUT } }) }),
    "POST /api/keys": () => key("sheet"),
    "POST /api/listen": () => listen(),
    "POST /api/listen/taken": () => {
      const wanted = listenWanted;
      listenWanted = false;
      return { listen: wanted, tapped };
    },
    // Something said outside the window (the launcher). The window fetches it
    // when it is ready, once: it may only just be starting.
    "POST /api/say": async (req) => {
      // Words are sent at once, files with them. Files alone wait in the
      // window's field, for the person to write what they want to know.
      const { text, attachments } = await readJson(req, 16 << 20);
      const { text: words, attachments: files } = bring(String(text || "").trim().slice(0, 2000), cleanAttachments(attachments));
      const r = await toggle(true);
      if (words || files.length) events.emit("said", {});
      return r;
    },
    "POST /api/said": () => {
      const now = said;
      bring("");
      return now;
    },
    // A conversation that was held aloud, and has something to look at.
    "POST /api/chat/shown": () => aloud.opened(),
    // The quick window's "open as a window" button.
    "POST /api/window": async () => toggle(true, "app"),
    "POST /api/hide": () => {
      tell("hide");
      return {};
    },
    "POST /api/pin": async (req) => {
      pinned = Boolean((await readJson(req)).pinned);
      tell(pinned ? "pin" : "unpin");
      return { pinned };
    },
    "POST /api/warm": () => {
      provider.warm();
      // What this machine has (a battery, a second screen), ready for the next look.
      state.missing().catch(() => {});
      return {};
    },
    "POST /api/apply-file": async (req) => {
      const { path } = await readJson(req);
      const data = JSON.parse(await readFile(path || state.settingsFile, "utf8"));
      return { results: await state.applyFile(data) };
    },
    // Something said or typed: what is plain is done here at once, also while a
    // model is still answering; `rest` is for /api/ask.
    "POST /api/take": async (req) => {
      const { text, how, chat, id } = await readJson(req);
      if (typeof text !== "string" || !text.trim() || text.length > 2000) return { error: "say something (up to 2000 characters)" };
      return takeIn(text, { how, chat, ...(MESSAGE.test(id) ? { id } : {}) });
    },
    // The button under what was just done, and the word "undo".
    "POST /api/take/undo": async () => {
      await ready;
      return { text: (await takes.undone(await takes.undo())).join(" ") };
    },
    "POST /api/ask": async (req, res) => {
      // Pictures and files may come with the words (chatkit's paperclip, a
      // pasted screenshot): up to four, shrunk in the window before they come.
      // `id` names the two messages (u<id>, a<id>), so that window and record
      // speak of the same ones. `after`: asked in other words, after this
      // message (null: the first). `again`: this question, answered anew.
      // `other`: a model of the choices, for this answer only.
      const { text, attachments: raw, chat, on, id, after, again, other } = await readJson(req, 16 << 20);
      const attachments = cleanAttachments(raw);
      if (typeof text !== "string" || (!text.trim() && !attachments.length) || text.length > MOST) return { error: `say something (up to ${MOST} characters)` };
      if (turnBusy) return { error: "still answering the last one" };
      await turn(text.trim() || "Look at what I attached.", { attachments, chat, on, send: sse(res), after, again, ...(typeof other === "string" && other ? { other } : {}), ...(MESSAGE.test(id) ? { id } : {}) });
      res.end();
    },
    // Which model answers, and the person's own key.
    // Asked when the page of the models opens: also which plans there are, and what they hold now.
    "GET /api/models": async () => {
      await provider.askPlans();
      if (chatgpt.is && !turnBusy)
        void chatgpt
          .models()
          .then((list) => turnBusy || provider.planHas(list))
          .then(() => events.emit("models", provider.view()))
          .catch((e) => log(`the models of the ChatGPT plan: ${e.message}`));
      void freeModels().catch((e) => log(`free models: ${e.message}`));
      return provider.view();
    },
    // The person's ChatGPT plan. Told as it goes (the event "models"): they are in their browser now.
    "POST /api/plan/in": async () => {
      chatgpt
        .signIn()
        .then(() => chatgpt.models())
        .then((list) => provider.planIn(list))
        .then(() => events.emit("models", provider.view()))
        .catch((e) => {
          log(`ChatGPT sign-in: ${e.message}`);
          if (!/again$|signed out/.test(e.message)) events.emit("account-trouble", { message: `${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.` });
        });
      return provider.view();
    },
    "POST /api/plan/out": async () => {
      if (turnBusy) throw new Error("still answering the last one");
      await chatgpt.signOut();
      await provider.planHas([]);
      return provider.view();
    },
    "POST /api/models/pick": async (req) => {
      if (turnBusy) throw new Error("still answering the last one");
      await provider.pick(String((await readJson(req)).id ?? ""));
      return provider.view();
    },
    "POST /api/models/check": async (req) => {
      const { vendor, key } = await readJson(req);
      return await provider.check(String(vendor), key);
    },
    "POST /api/models/own": async (req) => {
      if (turnBusy) throw new Error("still answering the last one");
      await provider.own(await readJson(req));
      return provider.view();
    },
    "POST /api/models/forget": async (req) => {
      if (turnBusy) throw new Error("still answering the last one");
      const { vendor } = await readJson(req);
      await provider.forgetKey(vendor ? String(vendor) : undefined);
      return provider.view();
    },
    // Free models online: one yes at OpenRouter in the browser, and no key to copy.
    "POST /api/free/in": async () => {
      const { models } = await compare.list();
      openRouterKey({ open: (url) => launch("xdg-open", [url]) })
        .then((key) => provider.free(key, models))
        .then(() => events.emit("models", provider.view()))
        .catch((e) => {
          log(`OpenRouter sign-in: ${e.message}`);
          events.emit("account-trouble", { message: `${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.` });
        });
      return provider.view();
    },
    // A model on this computer: fetched, then used at once; told as it goes.
    "POST /api/thinking/get": async (req) => {
      getModel(String((await readJson(req)).id));
      return thinking.view();
    },
    "POST /api/thinking/stop": () => {
      thinking.stop();
      return thinking.view();
    },
    "POST /api/thinking/remove": async (req) => {
      if (turnBusy) throw new Error("still answering the last one");
      const id = String((await readJson(req)).id);
      if (thinking.job) throw new Error("Another one is being fetched. Stop that first.");
      if (provider.saved.pick === `local:${id}`) await provider.pick("");
      await thinking.remove(id);
      provider.settle();
      events.emit("models", provider.view());
      return thinking.view();
    },
    // What online models cost: OpenRouter's public list, asked for when the
    // person opens the comparison and at no other time (server/compare.mjs).
    "GET /api/models/compare": () => compare.list(),
    // What the person has at each company and what else there is: asked for when they open it (model/market.mjs).
    "GET /api/models/market": () => market(provider.view(), (vendor) => provider.keys.read(vendor)),
    "GET /api/spent": () => spent.view(),
    // A press on one of the drafts: it counts, and stands on the desktop if its World does.
    "POST /api/world/draft": async (req) => {
      if (turnBusy) return { error: "He is still at work. When he is done, choose any of the drafts." };
      const { id, version } = await readJson(req);
      const { version: now } = await maker.pickDraft(String(id), Number(version));
      const stands = (await state.read("world").catch(() => null)) === id;
      return { version: now, ...(stands ? { card: await state.preview([{ id: "world", value: String(id) }], "window") } : {}) };
    },
    // Past conversations: on this computer only (server/chats.mjs).
    "GET /api/chats": async () => ({ chats: await chats.list() }),
    "GET /api/chats/holding": async (_req, _res, u) => ({ ids: await chats.holding((u.searchParams.get("words") || "").slice(0, 200)) }),
    "GET /api/chat": async (req, res, u) => ({ chat: await chats.view(u.searchParams.get("id")) }),
    "POST /api/chat/version": async (req) => {
      const { id, message } = await readJson(req);
      if (turnBusy && id === heard.chat) throw new Error("still answering the last one");
      await chats.open(id, String(message));
      if (id === heard.chat) heard.chat = null; // another way: whoever answers next hears it from there
      return { chat: await chats.view(id) };
    },
    "POST /api/chat/rename": async (req) => {
      const { id, title } = await readJson(req);
      await chats.name(id, title);
      return { ok: true };
    },
    "POST /api/chat/pin": async (req) => {
      const { id, pinned } = await readJson(req);
      await chats.pin(id, pinned);
      return { ok: true };
    },
    "POST /api/chat/remove": async (req) => {
      const { id } = await readJson(req);
      if (turnBusy && id === heard.chat) dropped.add(id); // what is being answered in it goes with it
      await chats.remove(id);
      return { ok: true };
    },
    "POST /api/play": async (req) => {
      const r = await doing.halt(String((await readJson(req)).action));
      return r.none ? { error: r.none } : r;
    },
    "GET /api/memory": () => memory.view(),
    "POST /api/memory": async (req) => {
      await memory.turn((await readJson(req)).on === true);
      return memory.view();
    },
    "POST /api/memory/here": async (req) => {
      const { id, here } = await readJson(req);
      await memory.here(String(id), here === true);
      return memory.view();
    },
    // One line, or all of them.
    "POST /api/memory/forget": async (req) => {
      const { id } = await readJson(req);
      const items = memory.items.filter((i) => id === undefined || i.id === id);
      return { ...(items.length ? { text: await takes.mind(items, false) } : { error: "that is not there any more" }), ...memory.view() };
    },
    "GET /api/desk": () => desk.view(),
    "POST /api/desk/stop": () => {
      if (turnBusy) stopTurn();
      desk.stop();
      return {};
    },
    "GET /api/account": async () => ({ ...(await account.view()), asks: products.waiting() }),
    // Told as it goes (the event "account"): the person is in their browser now.
    "POST /api/account/in": async () => {
      account.signIn().catch((e) => {
        log(`sign-in: ${e.message}`);
        if (!/again|signed out/.test(e.message)) events.emit("account-trouble", { message: `${e.message.charAt(0).toUpperCase()}${e.message.slice(1)}.` });
      });
      return await account.view();
    },
    "POST /api/account/out": async () => {
      const view = await account.signOut();
      await takes.record.forget("product");
      return view;
    },
    "GET /api/calendars": () => calendars.view(),
    "POST /api/calendars": async (req) => {
      const { act, link, id } = await readJson(req);
      if (act === "connect") return await calendars.connect(link);
      if (act === "disconnect") return await calendars.disconnect(String(id));
      if (act === "page") await launch("xdg-open", ["https://calendar.google.com/calendar/r/settings"]);
      return {};
    },
    "GET /api/mail": () => mail.view(),
    "POST /api/mail": async (req) => {
      const { act, address, password, imap, smtp } = await readJson(req);
      if (act === "about") return mail.about(address);
      if (act === "connect") return await mail.connect({ address, password, imap, smtp });
      if (act === "disconnect") return await mail.disconnect();
      if (act === "page") {
        const { page } = mail.about(address);
        if (page) await launch("xdg-open", [page]);
      }
      return {};
    },
    // The windows of Loki and OrangeCat.
    "POST /api/our/there": () => ({ port: PORT }),
    "GET /api/our": (req, res, url) => ourApps.read(String(url.searchParams.get("app"))),
    "POST /api/our/do": async (req) => {
      const { app, act, args } = await readJson(req);
      return await ourApps.do(String(app), String(act), args ?? {});
    },
    "POST /api/our/undo": async (req) => await ourApps.undo(String((await readJson(req)).undo)),
    "GET /api/our/talk": async (req, res, url) => ({ turns: await ourApps.turns(url.searchParams.get("with") || "loki") }),
    "POST /api/our/talk": async (req) => {
      const q = await readJson(req);
      return await ourApps.ask(q.text, String(q.with || "loki"));
    },
    "POST /api/our/talk/new": async () => (await ourApps.anew(), {}),
    "GET /api/loki": async () => {
      const v = await lokiHere.view();
      return { ...v, said: lokiInWords(v) };
    },
    "GET /api/tlonix": async () => tlonixHere.waiting(),
    "POST /api/tlonix": async () => (tlonixHere.stop(), {}),
    "GET /api/helpers": async () => {
      const v = await helpers.view();
      return { ...v, said: helpersInWords(v) };
    },
    "POST /api/helpers": async (req) => {
      const { level, folders } = await readJson(req);
      const v = await helpers.set(String(level), Array.isArray(folders) ? folders.map(String) : []);
      return { ...v, said: helpersInWords(v) };
    },
    "POST /api/loki": async (req) => {
      const { act } = await readJson(req);
      if (act === "connect") return await lokiHere.connect();
      if (act === "disconnect") return await lokiHere.disconnect();
      lokiHere.stop();
      return {};
    },
    "POST /api/ask/answer": async (req) => {
      const { id, yes } = await readJson(req);
      return await products.answer(String(id), yes === true);
    },
    "GET /api/trying": () => ({ trying: trying.list() }),
    // answer: yes to what it asked; without one, the card goes.
    "POST /api/trying": async (req) => {
      const { id, yes } = await readJson(req);
      if (yes === true) trying.answer(String(id), true);
      else trying.close(String(id));
      return {};
    },
    "POST /api/stop": () => {
      stopTurn();
      return {};
    },
    "GET /api/system": () => ({ proposals: [...system.proposals.values()].map((p) => system.view(p)) }),
    "POST /api/system/propose": async (req) => {
      const b = await readJson(req);
      const p = await system.propose({ kind: b.kind, value: b.value }, "window");
      system.build(p.id).catch((e) => log(`build: ${e.message}`));
      return p;
    },
    "GET /api/setup": () => setup(),
    // One yes: the download starts, and the rest is one build and one password.
    "POST /api/setup": async (req) => {
      const { ids = [] } = await readJson(req);
      const chosen = (await setup()).items.filter((i) => ids.includes(i.id));
      const part = systemPart(chosen.map((i) => i.id));
      if (part) {
        const p = await system.propose({ kind: "setup", value: part }, "window");
        system.build(p.id).catch((e) => log(`build: ${e.message}`));
      }
      const hears = chosen.find((i) => i.id === "speech");
      if (hears) speech.fetch(hears.model).catch((e) => log(`speech: ${e.message}`)); // told as it goes
      const thinks = chosen.find((i) => i.id === "think");
      if (thinks) getModel(thinks.model);
      return { speech: Boolean(hears), models: Boolean(thinks), system: Boolean(part) };
    },
    // Printing: the printers' page when this computer may look for them, else the question.
    "POST /api/printing": async () => {
      if (await access("/run/cups/cups.sock").then(() => true, () => false)) {
        await openPage("kcm_printer_manager");
        return { opened: "Printers" };
      }
      const p = await system.propose({ kind: "printing", value: "on" }, "window");
      system.build(p.id).catch((e) => log(`build: ${e.message}`));
      return { proposal: p };
    },
    "POST /api/system/unseen": async (req) => {
      const p = system.proposals.get(String((await readJson(req)).id));
      if (p?.status === "built") tellReady(p);
      return {};
    },
    "POST /api/system/approve": async (req) => {
      const { id } = await readJson(req);
      system.approve(id).catch((e) => log(`approve: ${e.message}`));
      return { ok: true };
    },
    "POST /api/system/cancel": async (req) => system.cancel(String((await readJson(req)).id)),
    "GET /api/events": (req, res) => {
      const send = sse(res);
      const fns = ["pending", "recent", "system", "values", "looked", "show", "playing", "speech", "thinking", "models", "said", "chat", "listen", "released", "tapped", "account", "account-trouble", "loki", "ask", "desk", "draft", "sketches", "memory", "trying"].map((ev) => {
        const fn = (data) => send(ev, data);
        events.on(ev, fn);
        return [ev, fn];
      });
      if (said) send("said", {});
      if (toOpen) send("chat", {});
      if (listenWanted) send("listen", {});
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => {
        clearInterval(ping);
        for (const [ev, fn] of fns) events.off(ev, fn);
      });
    },
    "POST /api/transcribe": async (req) => {
      const body = await readBody(req, 25 << 20);
      const part = multipartPart(body, req.headers["content-type"], "audio");
      if (!part) throw Object.assign(new Error("no audio"), { status: 400 });
      const t = Date.now();
      const text = await speech.hear(part.data);
      log(`heard in ${Date.now() - t} ms (${speech.now})`);
      return { text };
    },
    // How speech is heard: the choice, and fetching what was chosen.
    // The window is about to listen: then the line does not.
    "POST /api/speech/warm": () => {
      if (line?.rec || line?.talk) line.over();
      speech.warm();
      return {};
    },
    "POST /api/speech/get": async (req) => {
      const { id } = await readJson(req);
      speech.fetch(String(id)).catch((e) => log(`speech: ${e.message}`)); // told as it goes
      return speech.view();
    },
    "POST /api/speech/stop": () => {
      speech.stop();
      return speech.view();
    },
    "POST /api/speech/pick": async (req) => {
      await speech.pick(String((await readJson(req)).id ?? ""));
      return speech.view();
    },
    "POST /api/speech/remove": async (req) => {
      await speech.remove(String((await readJson(req)).id));
      return speech.view();
    },
    "POST /api/speech/check": async (req) => {
      const { vendor, key } = await readJson(req);
      return speech.check(String(vendor), key);
    },
    "POST /api/speech/own": async (req) => {
      const { vendor, key } = await readJson(req);
      await speech.own(String(vendor), key);
      return speech.view();
    },
    "POST /api/speech/forget": async () => {
      await speech.forgetKey();
      return speech.view();
    },
    "POST /mcp/call": async (req) => {
      const { name, args } = await readJson(req);
      try {
        return { result: await tool(name, args) };
      } catch (e) {
        return { error: e.message };
      }
    },
  };

  const pictures = (rel) => {
    // worlds/my-x.jpg is the draft that counts, worlds/my-x.3.jpg the third.
    const [, id, n] = /^worlds\/([a-z0-9-]+)(?:\.(\d{1,4}))?\.jpg$/.exec(rel) ?? [];
    if (!id || !OWN_WORLD.test(id)) return null;
    return join(n ? join(maker.home, "built", id, n) : maker.built(id), "preview.jpg");
  };
  const web = makeServer({ routes, token, uiDir, port: PORT, log, own: pictures });
  await new Promise((resolve, reject) => web.once("error", reject).listen(PORT, "127.0.0.1", resolve));
  const local = makeServer({ routes, token, uiDir, port: PORT, log, own: pictures });
  await rm(SOCKET, { force: true });
  await new Promise((resolve) => local.listen(SOCKET, resolve));
  await chmod(SOCKET, 0o600);
  log(`listening on 127.0.0.1:${PORT} and ${SOCKET}`);
  state.missing().catch(() => {});

  await exportDbus().catch((e) => log(`D-Bus name: ${e.message}`));
  announce(radio, events, { log, raise: () => toggle(true, "app").catch((e) => log(e.message)) });
  if (env.TLONIX_GUIDE_KWIN !== "0") {
    await loadKwinScript();
    await loadSwipes();
  }
  // The window waits, hidden, so the first Meta+Space is as quick as the rest.
  startShell();
  picture?.start();

  // Our own apps are in the menu of every Tlonix, until the person takes one out.
  if (env.TLONIX_GUIDE_STANDARD_APPS === "1") {
    addStandardApps(join(stateDir, "standard-apps"))
      .then((ids) => ids.length && log(`added to the menu: ${ids.join(", ")}`))
      .catch((e) => log(`standard apps: ${e.message}`));
  }

  // A new machine: Virgil says hello once, ten seconds after the first login.
  if (env.TLONIX_GUIDE_WELCOME_ON_START === "1" && !(await welcomed())) {
    const once = join(stateDir, "opened-at-first-login");
    if (!(await readFile(once, "utf8").catch(() => ""))) {
      setTimeout(async () => {
        await mkdir(stateDir, { recursive: true });
        await writeFile(once, `${new Date().toISOString()}\n`);
        toggle(true, "app").catch((e) => log(e.message));
      }, 10_000);
    }
  }

  // The settings written down win at start: a fresh machine looks like the flake says.
  if (state.settingsFile && env.TLONIX_GUIDE_APPLY_ON_START !== "0") {
    const data = await state.readSettings();
    const r = await state.applyFile(data, { start: true });
    const changed = r.filter((x) => x.status !== "same");
    if (changed.length) log(`applied at start: ${changed.map((x) => `${x.id} ${x.status}`).join(", ")}`);
  }

  const bye = async () => {
    radio.stop();
    provider.stop();
    await provider.close?.();
    shell?.kill();
    line?.cancel();
    await hush.up();
    picture?.stop();
    desk.stop();
    await call("org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting", "unloadScript", "s", ["tlonix-guide"]).catch(() => {});
    await rm(SOCKET, { force: true });
    await rm(TOKEN_FILE, { force: true });
    process.exit(0);
  };
  process.on("SIGTERM", bye);
  process.on("SIGINT", bye);
}
