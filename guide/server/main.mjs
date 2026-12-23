#!/usr/bin/env node
// tlonix-guide: the service behind Virgil's window, and its command line.
//
//   tlonix-guide serve           run the service (a systemd user unit does this)
//   tlonix-guide toggle          open or close the quick window (Meta+Space)
//   tlonix-guide listen          open the quick window and start listening (Meta+Alt+Space)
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
//   TLONIX_GUIDE_WHISPER_MODEL  a whisper.cpp model file; voice is off without it
//   TLONIX_GUIDE_SCREEN    0: the model may never look at the screen (default: on request)

import { EventEmitter } from "node:events";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { access, chmod, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import dbusPkg from "dbus-next";
import { loadCatalogue, publicView, say } from "./catalogue.mjs";
import { asVirgil, call, sessionBus } from "./dbus.mjs";
import { makeServer, multipartPart, readBody, readJson, sse } from "./http.mjs";
import { detectOpenAiEnv } from "./model/openai-compat.mjs";
import { makeProvider } from "./model/provider.mjs";
import { systemStatus } from "./inspect.mjs";
import { appOffer, offerSource, heldOffer, updateSource } from "./offers.mjs";
import { isAppName, searchApps, shelves, withChoices } from "./apps.mjs";
import { addedWebApps, addStandardApps, addWebApp, openWebApp, removeWebApp } from "./webapps.mjs";
import { openPage, openScreen } from "./screens.mjs";
import { applyMood, loadMoods, publicMoods } from "./moods.mjs";
import { match } from "../shared/match.mjs";
import { getWish, openWish } from "../shared/play.mjs";
import { confidentMood, LEVEL_STEP, matchMoods } from "../shared/moods.mjs";
import { cleanAttachments } from "./model/attachments.mjs";
import { honestReply } from "./model/honest.mjs";
import { compactPrompt, hint, systemPrompt } from "./model/prompt.mjs";
import { runTool } from "./model/tools.mjs";
import { State } from "./state.mjs";
import { SystemChanges } from "./system.mjs";
import { transcribe, voiceReady } from "./voice.mjs";
import { choicesFromApps, decide } from "../shared/decide.mjs";
import { before, Chats } from "./chats.mjs";
import { makeDoing } from "./doing.mjs";
import { Radio } from "./radio.mjs";
import { Chosen } from "./model/choice.mjs";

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

const cmd = process.argv[2];
if (cmd === "toggle" || cmd === "open" || cmd === "listen") {
  // "open" is a click (the menu, the panel, the sky): Virgil as an app window,
  // which a click elsewhere does not close. "toggle" is the type shortcut.
  // "listen" is the speak shortcut: the window opens already listening;
  // a second press means done.
  const body = cmd === "open" ? { open: true, mode: "app" } : cmd === "listen" ? { listen: true } : { open: false };
  await viaSocket(cmd === "listen" ? "/api/listen" : "/api/toggle", body).catch((e) => {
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
if (cmd === "web") {
  await openWebApp(String(process.argv[3] || "")).catch((e) => {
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

  await mkdir(runtimeDir, { recursive: true, mode: 0o700 });
  await chmod(runtimeDir, 0o700);
  const token = randomBytes(24).toString("hex");
  await writeFile(TOKEN_FILE, token + "\n", { mode: 0o600 });

  const kind = env.TLONIX_GUIDE_PROVIDER || "auto";
  const openai = detectOpenAiEnv(env);
  const chats = new Chats(join(stateDir, "chats"));
  const radio = new Radio({ events, log });
  const doing = makeDoing({ radio });
  // What the model answering now has not heard: the conversation so far, if it
  // is new to it; else what was done since without asking it.
  const heard = { chat: null, before: "", since: [] };
  const recall = (blank) => {
    const out = blank ? heard.before : before({ messages: heard.since }, 1500);
    heard.since = [];
    return out;
  };
  const claude =
      env.TLONIX_GUIDE_CLAUDE || kind === "claude-cli"
        ? {
            command: env.TLONIX_GUIDE_CLAUDE || "claude",
            mcp: { script: join(here, "mcp.mjs"), env: { TLONIX_GUIDE_SOCKET: SOCKET, TLONIX_GUIDE_TOKEN: token } },
            workDir: join(stateDir, "model"),
          }
        : null;
  const base = () => makeProvider(kind, {
    recall,
    model: env.TLONIX_GUIDE_MODEL || undefined,
    systemPrompt: systemPrompt(catalogue, moods),
    runTool: (name, args) => runTool(name, args || {}, toolCtx()),
    openai,
    ollama: env.TLONIX_GUIDE_OLLAMA_MODEL
      ? {
          url: env.TLONIX_GUIDE_OLLAMA_URL || "http://127.0.0.1:11434",
          model: env.TLONIX_GUIDE_OLLAMA_MODEL,
          systemPrompt: compactPrompt(catalogue, moods),
          // What the matcher knows, with the values now: the small model needs no round to read them.
          hint: async (text) => {
            const sh = match(catalogue.settings, text, { limit: 3, min: 0.5 }).filter((h) => h.setting.level !== "system");
            const values = {};
            for (const { setting } of sh) values[setting.id] = await state.read(setting.id).catch(() => null);
            return hint(sh, matchMoods(moods.list, text, { min: 0.5, limit: 2 }), values);
          },
        }
      : null,
    claude,
    canOfferLocal: Boolean(env.TLONIX_GUIDE_SYSTEM_FILE && env.TLONIX_GUIDE_LOCAL_MODEL),
    log,
  });
  const provider = await new Chosen({
    file: join(stateDir, "model.json"),
    base,
    shared: { recall, log, systemPrompt: systemPrompt(catalogue, moods), runTool: (name, args) => runTool(name, args || {}, toolCtx()) },
    claude,
  }).load();
  // The welcome card: shown the first time the window opens, gone for good with one tap.
  const welcomeFile = join(stateDir, "welcomed");
  const welcomed = async () => Boolean(await readFile(welcomeFile, "utf8").catch(() => ""));

  // ── the window ──
  const uiDir = env.TLONIX_GUIDE_UI || join(root, "dist");
  let shell = null;
  let visible = false;
  let listening = false;
  let pinned = false;
  let shooting = false;
  let openedAt = 0;
  let said = ""; // what the launcher was told, until the window has fetched it
  let listenWanted = false; // the speak shortcut, until the window starts the microphone
  let hear = null; // AbortController for the take being transcribed
  const shellCmd = env.TLONIX_GUIDE_SHELL || null;
  const url = `http://127.0.0.1:${PORT}/#t=${token}`;

  function startShell() {
    if (!shellCmd || shell) return;
    const p = spawn(shellCmd, [url], { stdio: ["pipe", "pipe", "inherit"] });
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
    listening = false;
  }

  // mode: "popup", the quick window of the shortcut; "app", a normal window.
  async function toggle(open, mode = "popup", listen = false) {
    if (!shell) startShell();
    if (listen) {
      if (visible && listening) {
        tell("listen-done");
        listening = false;
        return { visible: true, listening: false };
      }
      provider.warm();
      openedAt = Date.now();
      tell("listen");
      visible = true;
      listening = true;
      return { visible: true, listening: true, mode: "popup" };
    }
    if (visible && !open) {
      tell("hide");
      listening = false;
      return { visible: false };
    }
    provider.warm();
    openedAt = Date.now();
    tell(mode === "app" ? "window" : "show");
    visible = true;
    listening = false;
    return { visible: true, mode };
  }

  async function listen() {
    if (visible && listening) {
      tell("listen-done");
      listening = false;
      listenWanted = false;
      return { visible: true, listen: false };
    }
    listenWanted = true;
    listening = true;
    const r = await toggle(true);
    events.emit("listen", {});
    return { ...r, listen: true };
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
      .replaceAll("@@SHORTCUTS@@", env.TLONIX_GUIDE_SHORTCUTS || "kwin");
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

  // ── D-Bus: com.tlonix.Guide, so the shortcut can reach the service
  async function exportDbus() {
    const { Interface } = dbusPkg.interface;
    class GuideIface extends Interface {
      Toggle() {
        toggle(false).catch((e) => log(e.message));
      }
      Listen() {
        listen().catch((e) => log(e.message));
      }
      Open() {
        toggle(true, "app").catch((e) => log(e.message));
      }
    }
    GuideIface.configureMembers({
      methods: {
        Toggle: { inSignature: "", outSignature: "" },
        Open: { inSignature: "", outSignature: "" },
        Listen: { inSignature: "", outSignature: "" },
      },
    });
    const bus = sessionBus();
    await bus.requestName("com.tlonix.Guide", 0);
    bus.export("/com/tlonix/Guide", new GuideIface("com.tlonix.Guide"));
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
  const toolCtx = () => ({ state, system, catalogue, moods, screen, doing });
  const offers = offerSource(() => systemStatus());
  async function hintsFor(systemChanges) {
    const installed = [...(await systemChanges.installed().catch(() => [])), ...(await addedWebApps().catch(() => []))];
    const hints = [];
    if (installed.includes("spotify") || installed.includes("spotify-web")) hints.push("play some jazz");
    if (installed.includes("soundcloud")) hints.push("open SoundCloud");
    if (installed.includes("telegram-desktop")) hints.push("open Telegram");
    return hints.slice(0, 3);
  }
  // An update that is ready (tlonix.updates): said once through the desktop's
  // notifications, then offered in the window until used or put off.
  const UPDATE_FILE = env.TLONIX_GUIDE_UPDATE_FILE || "/var/lib/tlonix/update/pending.json";
  const update = updateSource(() => readFile(UPDATE_FILE, "utf8"), () => realpath("/run/current-system"));
  const HELD_FILE = env.TLONIX_GUIDE_HELD_FILE || "/var/lib/tlonix/update/held.json";
  const held = async () => readFile(HELD_FILE, "utf8").then((t) => heldOffer(JSON.parse(t)), () => []).catch(() => []);
  const startUnit = (unit) =>
    new Promise((resolve, reject) =>
      spawn("systemctl", ["start", "--no-block", unit], { stdio: "ignore" })
        .on("error", reject)
        .on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`systemctl exited ${code}`)))),
    );
  const toldUpdate = new Set();
  const lookForUpdate = async () => {
    const [u] = [...(await update()), ...(await held())];
    if (!u || toldUpdate.has(u.id)) return;
    toldUpdate.add(u.id);
    const how = env.TLONIX_GUIDE_SHORTCUT || "Meta+Space";
    call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", u.text, u.action === "fetch" ? `Getting them now can use a lot of data. Press ${how} to choose.` : `Use it now, or it is used at the next restart. Press ${how}.`, [], asVirgil(), 12000]).catch((e) => log(`notification: ${e.message}`));
  };
  setInterval(lookForUpdate, 10 * 60 * 1000).unref();
  setTimeout(lookForUpdate, 60 * 1000).unref();

  // A build that finishes while the window is away says so once, through the
  // desktop's own notifications: the person asked, and should not have to watch.
  const told = new Set();
  events.on("system", (p) => {
    if (p.status !== "built" || visible || told.has(p.id)) return;
    told.add(p.id);
    const how = env.TLONIX_GUIDE_SHORTCUT || "Meta+Space";
    call("org.freedesktop.Notifications", "/org/freedesktop/Notifications", "org.freedesktop.Notifications", "Notify", "susssasa{sv}i", ["Virgil", 0, "tlonix-guide", "Ready for your approval", `${p.sentence} Press ${how}.`, [], asVirgil(), 12000]).catch((e) => log(`notification: ${e.message}`));
  });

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

  let turnBusy = false;
  const routes = {
    "GET /api/catalogue": async () => ({
      groups: catalogue.groups,
      places: catalogue.places,
      settings: publicView(catalogue, await state.missing()),
      moods: publicMoods(moods),
      voice: voiceReady(env),
      listenShortcut: env.TLONIX_GUIDE_LISTEN_SHORTCUT || "Meta+Alt+Space",
      typeShortcut: env.TLONIX_GUIDE_SHORTCUT || "Meta+Space",
      model: provider.name,
      models: provider.view(),
      playing: radio.status(),
      canTurnOnLocal: Boolean(env.TLONIX_GUIDE_SYSTEM_FILE && env.TLONIX_GUIDE_LOCAL_MODEL),
      welcome: !(await welcomed()),
      hints: await hintsFor(system),
    }),
    "GET /api/offers": async () => ({ offers: [...(await update()), ...(await held()), ...(await offers()), ...appOffer(await system.installed())] }),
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
      const have = new Set(installed);
      return { named: isAppName(q), apps: withChoices(searchApps(q, { limit: 2 })).map((a) => ({ ...a, installed: have.has(a.attr || a.id) })) };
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
      const { open, mode, listen } = await readJson(req);
      return toggle(Boolean(open), mode === "app" ? "app" : "popup", Boolean(listen));
    },
    "POST /api/listen": () => listen(),
    "POST /api/listen/taken": () => {
      const wanted = listenWanted;
      listenWanted = false;
      return { listen: wanted };
    },
    "POST /api/decide": async (req) => {
      const text = String((await readJson(req)).text || "").trim().slice(0, 2000);
      const name = getWish(text) || openWish(text);
      let choices = [];
      let here = false;
      if (name) {
        const installed = [...(await system.installed()), ...(await addedWebApps())];
        const have = new Set(installed);
        choices = choicesFromApps(withChoices(searchApps(name, { limit: 3 })).map((a) => ({ ...a, installed: have.has(a.attr || a.id) })));
        here = choices.some((c) => installed.includes(c.id));
      }
      return decide(text, { choices, here });
    },
    // Something said outside the window (the launcher). The window fetches it
    // when it is ready, once: it may only just be starting.
    "POST /api/say": async (req) => {
      said = String((await readJson(req)).text || "").trim().slice(0, 2000);
      const r = await toggle(true);
      if (said) events.emit("said", {});
      return r;
    },
    "POST /api/said": () => {
      const text = said;
      said = "";
      return { text };
    },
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
    "POST /api/ask": async (req, res) => {
      // Pictures and files may come with the words (chatkit's paperclip, a
      // pasted screenshot): up to four, shrunk in the window before they come.
      const { text, attachments: raw, chat } = await readJson(req, 16 << 20);
      const attachments = cleanAttachments(raw);
      if (typeof text !== "string" || (!text.trim() && !attachments.length) || text.length > 2000) return { error: "say something (up to 2000 characters)" };
      if (turnBusy) return { error: "still answering the last one" };
      turnBusy = true;
      const send = sse(res);
      const t0 = Date.now();
      try {
        const wish = text.trim() || "Look at what I attached.";
        if (chat && chat !== heard.chat) {
          if (heard.chat) provider.fresh();
          heard.chat = chat;
          heard.since = [];
        }
        heard.before = chat ? before(await chats.get(chat)) : "";
        const remember = async (answer) => {
          if (!chat || !answer) return;
          const at = Date.now();
          await chats.add(chat, [
            { id: `u${at}`, role: "user", content: wish, ...(attachments.length ? { attachments: attachments.map((a) => ({ kind: a.kind, name: a.name })) } : {}) },
            { id: `a${at}`, role: "assistant", content: answer },
          ]).catch((e) => log(`conversation not saved: ${e.message}`));
        };
        // Ask when there is more than one honest way; otherwise "play some
        // jazz" and "open SoundCloud" are done at once, no model needed.
        if (!attachments.length) {
          const named = getWish(wish) || openWish(wish);
          let choices = [];
          let here = false;
          if (named) {
            const installed = [...(await system.installed()), ...(await addedWebApps())];
            const have = new Set(installed);
            choices = choicesFromApps(withChoices(searchApps(named, { limit: 3 })).map((a) => ({ ...a, installed: have.has(a.attr || a.id) })));
            here = choices.some((c) => installed.includes(c.id));
          }
          const decision = decide(wish, { choices, here });
          if (decision.kind === "ask") {
            send("ask", decision);
            send("done", { ok: true, text: decision.question, ms: Date.now() - t0 });
            heard.since.push({ role: "user", content: wish }, { role: "assistant", content: decision.question });
            await remember(decision.question);
            return;
          }
          if (decision.kind === "act" && decision.action === "undo") {
            const card = await state.undoPending().catch(() => null);
            const line = card ? "Put back." : "There was nothing waiting to undo.";
            send("done", { ok: true, text: line, ms: Date.now() - t0 });
            await remember(line);
            return;
          }
        }
        const did = attachments.length ? null : await doing.atOnce(wish).catch((e) => void log(`at once: ${e.message}`));
        if (did) {
          send("tool", { name: did.tool });
          send("done", { ok: true, text: did.text, ms: Date.now() - t0 });
          log(`done at once in ${Date.now() - t0} ms`);
          heard.since.push({ role: "user", content: wish }, { role: "assistant", content: did.text });
          await remember(did.text);
          return;
        }
        // A mood, or "a bit more/less" of the one being tried: no model needed.
        const more = /^\s*(?:(?:a\s+)?(?:bit|little|tad|touch)\s+|slightly\s+)?(more|less)(?:\s+please)?\s*[.!]*\s*$/i.exec(wish);
        const sh = match(catalogue.settings, wish, { limit: 3 });
        const mh = matchMoods(moods.list, wish);
        if (!attachments.length && ((more && state.mood) || confidentMood(mh, sh))) {
          const id = more && state.mood ? state.mood.id : mh[0].mood.id;
          const level = more && state.mood ? state.mood.level + (more[1].toLowerCase() === "more" ? LEVEL_STEP : -LEVEL_STEP) : 1;
          const card = await applyMood(state, moods, id, level);
          const ms = Date.now() - t0;
          log(`mood ${id} at ${card.mood?.level.toFixed(2)} in ${ms} ms`);
          const how = card.mood.level < 1 ? " (a bit less)" : card.mood.level > 1 ? " (a bit more)" : "";
          const line = `${card.mood.name}: ${card.mood.say}${how}.`;
          send("done", { ok: true, text: line, provider: "moods", firstTool: ms, ms });
          heard.since.push({ role: "user", content: wish }, { role: "assistant", content: line });
          await remember(line);
          return;
        }
        // What this turn changed, from the state itself: whatever tool or mood did it.
        const was = new Map([...state.pending].map(([id, p]) => [id, p.value]));
        const r = await provider.ask(wish, (ev) => send(ev.type, ev), attachments);
        log(`model turn: first token ${r.firstToken ?? "-"} ms, total ${Date.now() - t0} ms`);
        const changes = [...state.pending]
          .filter(([id, p]) => !was.has(id) || was.get(id) !== p.value)
          .map(([id, p]) => ({ setting: catalogue.byId.get(id), from: p.before, to: p.value }));
        // A mood the model chose is named, as when it is typed.
        const honest = honestReply(r.text || (state.mood && changes.length ? `${state.mood.name}: ${state.mood.say}.` : ""), changes);
        for (const d of honest.dropped) log(`reply corrected (${d.why}): ${d.sentence}`);
        send("done", { ...r, text: honest.text, corrected: honest.dropped.length });
        if (r.ok) await remember(honest.text || "Done.");
        if (r.provider) log(`answered by ${r.provider}${r.firstTool != null ? `, first change at ${r.firstTool} ms` : ""}`);
      } catch (e) {
        send("error", { message: e.message });
      } finally {
        turnBusy = false;
        res.end();
      }
    },
    // Which model answers, and the person's own key.
    "GET /api/models": () => provider.view(),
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
    "POST /api/models/forget": async () => {
      await provider.forgetKey();
      return provider.view();
    },
    // Past conversations: on this computer only (server/chats.mjs).
    "GET /api/chats": async () => ({ chats: await chats.list() }),
    "GET /api/chat": async (req, res, u) => ({ chat: await chats.get(u.searchParams.get("id")) }),
    "POST /api/chat/rename": async (req) => {
      const { id, title } = await readJson(req);
      await chats.name(id, title);
      return { ok: true };
    },
    "POST /api/chat/remove": async (req) => {
      await chats.remove((await readJson(req)).id);
      return { ok: true };
    },
    "POST /api/play": async (req) => {
      const r = await doing.halt(String((await readJson(req)).action));
      return r.none ? { error: r.none } : r;
    },
    "POST /api/stop": async () => {
      provider.stop();
      hear?.abort();
      hear = null;
      listenWanted = false;
      for (const p of system.proposals.values()) {
        if (p.status === "building" || p.status === "proposed" || p.status === "built" || p.status === "failed") {
          await system.cancel(p.id).catch((e) => log(`stop: ${e.message}`));
        }
      }
      events.emit("stop", {});
      return { stopped: true };
    },
    "GET /api/system": () => ({ proposals: [...system.proposals.values()].map((p) => system.view(p)) }),
    "POST /api/system/propose": async (req) => {
      const b = await readJson(req);
      const p = await system.propose({ kind: b.kind, value: b.value }, "window");
      system.build(p.id).catch((e) => log(`build: ${e.message}`));
      return p;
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
    "POST /api/system/approve": async (req) => {
      const { id } = await readJson(req);
      system.approve(id).catch((e) => log(`approve: ${e.message}`));
      return { ok: true };
    },
    "POST /api/system/cancel": async (req) => system.cancel(String((await readJson(req)).id)),
    "GET /api/events": (req, res) => {
      const send = sse(res);
      const fns = ["pending", "recent", "system", "values", "looked", "show", "playing", "said", "listen", "stop"].map((ev) => {
        const fn = (data) => send(ev, data);
        events.on(ev, fn);
        return [ev, fn];
      });
      if (said) send("said", {});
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
      hear?.abort();
      hear = new AbortController();
      const text = await transcribe(part.data, { model: env.TLONIX_GUIDE_WHISPER_MODEL, workDir: join(runtimeDir, "voice"), signal: hear.signal }).finally(() => {
        hear = null;
      });
      log(`transcribed in ${Date.now() - t} ms`);
      return { text };
    },
    "POST /mcp/call": async (req) => {
      const { name, args } = await readJson(req);
      try {
        return { result: await runTool(name, args || {}, toolCtx()) };
      } catch (e) {
        return { error: e.message };
      }
    },
  };

  const web = makeServer({ routes, token, uiDir, port: PORT, log });
  await new Promise((resolve, reject) => web.once("error", reject).listen(PORT, "127.0.0.1", resolve));
  const local = makeServer({ routes, token, uiDir, port: PORT, log });
  await rm(SOCKET, { force: true });
  await new Promise((resolve) => local.listen(SOCKET, resolve));
  await chmod(SOCKET, 0o600);
  log(`listening on 127.0.0.1:${PORT} and ${SOCKET}`);
  state.missing().catch(() => {});

  await exportDbus().catch((e) => log(`D-Bus name: ${e.message}`));
  if (env.TLONIX_GUIDE_KWIN !== "0") {
    await loadKwinScript();
    await loadSwipes();
  }
  // The window waits, hidden, so the first Meta+Space is as quick as the rest.
  startShell();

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
    const r = await state.applyFile(data);
    const changed = r.filter((x) => x.status !== "same");
    if (changed.length) log(`applied at start: ${changed.map((x) => `${x.id} ${x.status}`).join(", ")}`);
  }

  const bye = async () => {
    radio.stop();
    provider.stop();
    await provider.close?.();
    shell?.kill();
    await call("org.kde.KWin", "/Scripting", "org.kde.kwin.Scripting", "unloadScript", "s", ["tlonix-guide"]).catch(() => {});
    await rm(SOCKET, { force: true });
    await rm(TOKEN_FILE, { force: true });
    process.exit(0);
  };
  process.on("SIGTERM", bye);
  process.on("SIGINT", bye);
}
