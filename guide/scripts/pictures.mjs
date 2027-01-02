// The window's test stand: the built window (dist/), behind the guide's real
// HTTP door, with a scripted service behind that. A headless Chrome is driven
// through every state the window has; each is measured and photographed into
// pictures/. Run after `npm run build`:
//
//   node scripts/pictures.mjs            # CHROME=/path/to/chrome if not on PATH
//   node scripts/pictures.mjs 1/1 11     # only the states whose name starts so
//   node scripts/pictures.mjs 2/3        # the second third; the parts may run side by side
//
// It fails when a number in DESIGN.md §9 is missed: the idle window is one
// line, the window is exactly as tall as the card and its margin, and no
// state is taller than the screen allows. No dependencies: Chrome is spoken
// to over its DevTools socket.
import { inWords as lokiInWords } from "../server/lokihere.mjs";
import { inWords as helpersInWords } from "../server/helpers.mjs";
import { OurApps } from "../server/ourapps.mjs";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { choicesUnder, searchApps, shelves } from "../server/apps.mjs";
import { Chats } from "../server/chats.mjs";
import { loadCatalogue, publicView } from "../server/catalogue.mjs";
import { makeServer, readJson, sse } from "../server/http.mjs";
import { Mail } from "../server/mail.mjs";
import { market } from "../server/model/market.mjs";
import { loadMoods, publicMoods } from "../server/moods.mjs";
import { keysNow } from "../server/keys.mjs";
import { Reader } from "../server/reader.mjs";
import { inWords, suggest } from "../server/setup.mjs";
import { Engine, SPEECH } from "../server/speech.mjs";
import { Thinking } from "../server/think.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "pictures");
const [PART, PARTS] = (process.argv[2] || "1/1").split("/").map(Number);
const PORT = Number(process.env.PICTURES_PORT) || 7718 + PART; // its own, to take several at once
const DEBUG = PORT + 1620; // and its own browser
const TOKEN = "pictures";
const WIDTH = 720;
const MAX = 648; // 72% of a 900 px screen, as the window program allows
const IDLE_MAX = 180;

const catalogue = loadCatalogue();
const moods = loadMoods(catalogue);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── the scripted service ────────────────────────────────────────────────────
const PROPOSAL = {
  id: "p1",
  kind: "edit",
  source: "model",
  status: "built",
  value: "configuration.nix",
  sentence: "Turn on printing, so the printer on this network is found.",
  file: "hosts/laptop/configuration.nix",
  files: ["hosts/laptop/configuration.nix"],
  lines: "hosts/laptop/configuration.nix\n    services.thermald.enable = true;\n-   services.printing.enable = false;\n+   services.printing.enable = true;\n+   services.avahi = { enable = true; nssmdns4 = true; };",
  risk: { level: "ordinary" },
  progress: "Built. Nothing has changed yet.",
  closure: ["cups: ∅ → 2.4.14, +18.2 MiB", "avahi: ∅ → 0.8, +2.1 MiB"],
};
const CAREFUL = {
  ...PROPOSAL,
  id: "p2",
  sentence: "Let other computers reach this one over SSH, with keys only.",
  lines: "hosts/laptop/configuration.nix\n+   services.openssh = { enable = true; settings.PasswordAuthentication = false; };\n+   networking.firewall.allowedTCPPorts = [ 22 ];",
  risk: { level: "careful", why: "This changes how the computer starts, who can log in, or what can reach it from the network. If it goes wrong, restart and choose the earlier entry in the list that appears." },
  closure: [],
};
const ASK = { id: "a1", product: "Loki", title: "Send work to a project", hard: false, status: "waits", lines: ["project: bakery-website", "task: Put the Christmas opening hours on the front page: 24 December until 14:00, closed on the 25th and 26th."] };
const TYPES = { id: "a2", product: "restaurant.example", title: "may he type this there, and send it?", hard: true, status: "waits", lines: ["Anna Meier", "A table for two at eight, please."] };
const WORLD = (await readFile(join(root, "scripts/world.png"))).toString("base64");
const DESK = (await readFile(join(root, "scripts/desk.png"))).toString("base64");
const CARD = {
  sentence: "Text size 10 pt → 12 pt",
  items: [
    { id: "textSize", name: "Text size", from: "10 pt", to: "12 pt", value: 12, keep: true, source: "window" },
    { id: "nightLight", name: "Night light", from: "off", to: "on", value: true, keep: true, source: "model" },
  ],
  mood: null,
};
// The five pictures of the website's page about him (site/img/guide), as a phone would show them.
const SITE = { width: 680, height: 1000 };
const MOOD = (id, name, say, items, level = 1) => ({ sentence: `${name}: ${say}`, mood: { id, name, say, level }, items: items.map(([i, n, from, to]) => ({ id: i, name: n, from, to, value: to, keep: true, source: "window" })) });
const AUTUMN = (warm, level) => MOOD("autumn", "Autumn", "moon gold accent, The garden of forking paths, warm evening light", [["world", "World", "The village street", "The garden of forking paths"], ["nightLight", "Night light", "off", "on"], ["nightLightWarmth", "Night light warmth", "4500 K", warm]], level);
const COSY = MOOD("cosy-evening", "Cosy evening", "dark, moon gold accent, very warm evening light, dimmer, slower motion", [["theme", "Light or dark", "light", "dark"], ["nightLightWarmth", "Night light warmth", "4500 K", "3000 K"], ["brightness", "Screen brightness", "70 %", "50 %"], ["animationSpeed", "How fast things move", "normal", "slower"]]);
const PLAYING = { playing: true, name: "101 Smooth Jazz", country: "The United States Of America", tags: ["jazz"], query: "jazz" };
const ANSWERS = {
  slow: {
    steps: [["system_status", {}], ["read_config", {}], ["read_config", { file: "hosts/laptop/configuration.nix" }]],
    text: "Memory is nearly full: a browser with many tabs holds most of it, and there is no compressed swap. Turning that on would give it room. Shall I?",
  },
  jazz: { steps: [["play_music", {}]], text: "Playing 101 Smooth Jazz, live radio.", playing: PLAYING },
  printer: {
    steps: [["read_config", {}], ["read_config", { file: "hosts/laptop/configuration.nix" }], ["nix_option", { path: "services.printing.enable" }], ["propose_config_edit", { summary: "Turn on printing, so the printer on this network is found." }]],
    text: "I can turn printing on, so this computer finds the printer on your network. It is ready and waits for your yes.",
    proposal: PROPOSAL,
  },
};
const MODELS = {
  name: "claude-cli", pick: "", own: null, kept: null, given: [{ kind: "claude-cli", model: "" }], served: "claude-haiku-4-5-20251001", choices: ["claude:haiku", "claude:sonnet", "claude:opus"],
  vendors: [{ id: "openrouter", label: "OpenRouter", keyUrl: "https://openrouter.ai/keys", keyHint: "sk-or-…" }, { id: "openai", label: "OpenAI", keyUrl: "https://platform.openai.com/api-keys", keyHint: "sk-…" }],
};
const ENGINE_ROWS = [
  ["claude-cli", "Claude Code", "Out until Thu 07:00", true],
  ["codex-cli", "Codex", "Ready", true],
  ["own:anthropic", "Anthropic", "Not set up", true],
  ["own:openai", "OpenAI", "Not set up", true],
  ["own:xai", "xAI", "Not set up", false],
  ["free", "OpenRouter", "Not set up", true],
  ["ollama", "Ollama", "Ready", true],
  ["openai-compat", "OpenAI-compatible server", "Not set up", true],
  ["chatgpt", "ChatGPT", "Not set up", false],
].map(([id, name, state, enabled]) => ({ id, name, state, enabled }));
const ENGINE_MODELS = {
  ...MODELS, pick: "claude:opus",
  engines: ENGINE_ROWS,
  engineSettings: { order: ENGINE_ROWS.map((e) => e.id), off: ENGINE_ROWS.filter((e) => !e.enabled).map((e) => e.id), switching: true },
};
const EXHAUSTED = { unavailable: true, offer: "localModel", provider: "none", text: "Claude Code is out until Thu 07:00. No other AI is ready. Settings by name still work." };
const SWITCHED = { model: "reported-model", label: "Codex · subscription · reported-model · answers only", notice: "Claude Code is out until Thu 07:00, so Codex answered.", provider: "codex-cli" };
const NOTHING = { ...MODELS, name: "none", served: null, choices: [], given: [] };
const WITH_KEY = { ...MODELS, name: "own:openrouter", served: null, pick: "key:openrouter:anthropic/claude-sonnet-5.6", choices: [...MODELS.choices, "key:openrouter:anthropic/claude-sonnet-5.6"], keys: [{ vendor: "openrouter", models: ["anthropic/claude-sonnet-5.6"] }], own: { vendor: "openrouter", model: "anthropic/claude-sonnet-5.6", key: "" }, kept: { vendor: "openrouter", model: "anthropic/claude-sonnet-5.6" } };
const FREE = ["nvidia/nemotron-3.5-lightning:free", "google/gemma-4-26b-a4b-it:free", "z-ai/glm-5.3:free"];
const EVERYTHING = { ...MODELS, claudePlan: "max_20x", name: "own:openrouter", served: null, pick: "key:openrouter:z-ai/glm-5.3:free", own: { vendor: "openrouter", model: "z-ai/glm-5.3:free", key: "" }, kept: { vendor: "openrouter", model: "z-ai/glm-5.3:free" }, keys: [{ vendor: "openrouter", models: FREE }, { vendor: "mistral", models: ["mistral-large-latest"] }], choices: ["claude:haiku", "claude:sonnet", "claude:opus", "chatgpt:gpt-6.2-sol", ...FREE.map((m) => `key:openrouter:${m}`), "key:mistral:mistral-large-latest"], vendors: [...MODELS.vendors, { id: "mistral", label: "Mistral" }] };
const PLAN = (o = {}) => ({ signedIn: false, name: "", asking: false, models: [], ...o });
const ON_PLAN = PLAN({ signedIn: true, name: "Anna", models: [{ id: "gpt-6.2-sol", name: "GPT-6.2 Sol" }, { id: "gpt-6-luna", name: "GPT-6 Luna" }] });
// The models for this computer, through the real rules (server/think.mjs).
const thinking = async (pc, { here = [], ...more } = {}) => {
  const t = new Thinking({ dir: "/nonexistent", engine: new Engine({ paths: "x", dir: "/nonexistent", parts: 1 }) });
  const models = t.models.models.map((m) => ({ ...m, here: here.includes(m.id), why: here.includes(m.id) ? null : t.why(m, pc), ...t.needs(m) }));
  return { best: t.best(pc), free: pc.free, metered: pc.metered, job: null, trouble: null, models, ...more };
};
const COMPARED = [
  ["anthropic/claude-opus-5.6", "Claude Opus 5.6", "Anthropic", 1000000, 4, 20, true, 6],
  ["anthropic/claude-sonnet-5.6", "Claude Sonnet 5.6", "Anthropic", 1000000, 2, 10, true, 5],
  ["example/large", "A large one", "Example", 262144, 0.6, 2.4, false, 4],
  ["example/small", "A small one", "Example", 131072, 0.04, 0.16, false, 3],
  ["example/small:free", "A small one (free)", "Example", 131072, 0, 0, false, 2],
].map(([id, name, maker, reads, input, output, pictures, since]) => ({ id, name, maker, reads, input, output, pictures, since }));
const MESSENGERS = "Most people take Telegram or Signal. For WhatsApp there is WhatsApp Web, or ZapZap, which wraps it. Element and SimpleX are open, and Discord is for groups.";
// Two computers: one with room, one with nearly none.
const speech = (more = {}) => ({
  now: null, best: "english", free: 84e9, metered: false, given: false, job: null, trouble: null, vendor: null,
  models: SPEECH.models.map((m) => ({ id: m.id, name: m.name, note: m.note, maker: m.maker, here: false, why: null, download: m.bytes + (m.engine === "sherpa" ? SPEECH.engine.bytes : 0), disk: m.disk + (m.engine === "sherpa" ? SPEECH.engine.disk : 0) })),
  vendors: [{ id: "groq", label: "Groq", keyUrl: "https://console.groq.com/keys", keyHint: "gsk_…" }, { id: "openai", label: "OpenAI", keyUrl: "https://platform.openai.com/api-keys", keyHint: "sk-…" }],
  ...more,
});
const FULL = speech({ best: "online", free: 1.1e9, metered: true });
for (const m of FULL.models) m.why = `Too little space: it needs ${((m.download + m.disk + 2e9) / 1e9).toFixed(1)} GB free while it is set up, and 1.1 GB are.`;
const GETTING = speech({ job: { id: "english", stage: "download", done: 61e6, total: 104337827 } });
const HEARS = speech({ now: "english" });
HEARS.models[0].here = true;
const CHATS = [
  { id: "c1", title: "play some jazz", updatedAt: new Date(Date.now() - 9 * 60000).toISOString() },
  { id: "c2", title: "why is it slow?", updatedAt: new Date(new Date().setHours(12, 0, 0, 0) - 86400000).toISOString() }, // yesterday at any hour
  { id: "c3", title: "Find me something to edit photos with", updatedAt: new Date(Date.now() - 6 * 86400000).toISOString() },
];
const VALUES = { brightness: 30, textSize: 10, nightLight: false, theme: "auto", world: "playa", wallpaperLook: "auto", volume: 40, touchpadSpeed: 0.2, touchpadScrollSpeed: 1, naturalScroll: true, tapToClick: true, twoFingerClick: false, tapAndDrag: true, typingGuard: true, touchpadOffWithMouse: false };

// Loki and OrangeCat as they answer over MCP; the window's own rules are the real ones.
const at = (days, h, m = 0) => new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + days, h, m).toISOString();
const PRODUCTS = () => ({
  loki_projects: { projects: [{ name: "bakery-website", description: "The bakery's own site, with orders for the next morning.", liveUrl: "https://bakery.example", builderPref: null, lastDispatchAt: new Date(Date.now() - 7.2e6).toISOString() }, { name: "choir-planner", description: "Who sings when, and who brings the cake.", liveUrl: null, builderPref: "local", lastDispatchAt: null }] },
  loki_sessions: { sessions: [{ session: "bakery-website", builder: "cloud", reportedAt: new Date(Date.now() - 60000).toISOString(), openUrl: "https://loki.orangecat.ch/x" }] },
  loki_sites: { sites: [{ id: "s1", name: "Anna's Garden", previewUrl: "https://loki.orangecat.ch/s/a", publicUrl: "https://garden.example", online: true, unpublishedChanges: true, build: null }] },
  loki_pending_approvals: { pending: [{ id: "p1", type: "calendar", title: "Put the tasting on 3 January, 18:00, in your calendar", description: "Bakery, back room. Two hours.", reasoning: "You asked for a date after the holidays." }] },
  orangecat_agenda: { events: [{ id: "e1", title: "Dentist", start: at(0, 9), end: at(0, 10), all_day: false, where: "Bahnhofstrasse 12", url: "https://orangecat.ch/x" }, { id: "e2", title: "Choir", start: at(1, 19, 30), end: at(1, 21), all_day: false, where: null, url: null }] },
  orangecat_todos: { todos: todos },
  orangecat_bots: { bots: [{ id: "0b7d3c1e-1111-4222-8333-444455556666", name: "Scout", about: "Finds places, prices and people.", does_alone: [], asks_first: ["Make an event"], working_on: [{ id: "t3", title: "Find three venues for the winter concert", state: "working" }], url: "https://orangecat.ch/x" }] },
  orangecat_waiting: { waiting: [{ id: "w1", sentence: "Create event “Winter concert” on 16 January, 20:00, and post it", yes_does: "Makes the event and puts it on your page. Anyone can see it.", asked_by: { name: "Scout" }, reaches_others: true }] },
});
const TODOS = () => [{ id: "t1", title: "Send the invoice to Marta", notes: null, due: at(0, 23, 59), due_has_time: false, overdue: false, with_bot: null }, { id: "t2", title: "Buy milk", notes: null, due: at(-1, 9), due_has_time: true, overdue: true, with_bot: null }, { id: "t3", title: "Find three venues for the winter concert", notes: "Zurich, 80 people, January", due: null, due_has_time: false, overdue: false, with_bot: { name: "Scout" } }];
let todos = TODOS();
const our = new OurApps({
  file: join(await mkdtemp(join(tmpdir(), "our-apps-")), "talk.json"),
  account: {
    view: async () => ({ signedIn: false, name: "", asking: false, ...scenario.account }),
    with: async (server, work) => work({
      callTool: async (name, args) => {
        previews.push({ name, args });
        if (scenario.broken === name) return { isError: true, text: "Loki is being updated." };
        if (name === "ask_loki") return { text: "Two things moved today: **bakery-website** got its opening hours, and the choir planner waits for your answer about the cake list." };
        if (name === "orangecat_conversation") return { text: "", structured: { conversation_id: null, turns: scenario.said ?? [], url: null } };
        if (name === "orangecat_talk") return args.bot_id
          ? { text: "Scout answered, and asks for a yes.", structured: { text: "The back room at Café Lang is free on 16 January and holds sixty people. I can write to them and ask them to keep it for you.", waiting: [{ id: "w9", sentence: "Write to Café Lang: “Please keep the back room for us on 16 January, from 19:00.”", yes_does: "Sends the message in your name.", asked_by: { name: "Scout" }, reaches_others: true }] } }
          : { text: "Your Cat answered.", structured: { text: "Two things today: the dentist at 9:00, and the invoice for Marta. The milk is overdue since yesterday.", waiting: [] } };
        if (name === "orangecat_add_todo") todos = [{ ...todos[0], id: "t9", title: args.title, due: null }, ...todos];
        if (name === "orangecat_remove_todo") todos = todos.filter((t) => t.id !== args.id);
        if (name === "orangecat_update_todo") todos = todos.filter((t) => t.id !== args.id);
        const undo = name === "orangecat_add_todo" ? { tool: "orangecat_remove_todo", arguments: { id: "t9" } } : undefined;
        return { text: "Done.", structured: PRODUCTS()[name] ?? { undo } };
      },
    }),
  },
});

const kept = new Chats(await mkdtemp(join(tmpdir(), "virgil-chats-")));
let scenario = { welcome: false, offers: [], card: { items: [], sentence: "" }, proposals: [], model: "claude-cli" };
const listeners = new Set();
let previews = []; // what the window asked to be changed

const routes = {
  "GET /api/catalogue": async () => ({ groups: catalogue.groups, places: catalogue.places, areas: catalogue.areas, settings: publicView(catalogue), moods: publicMoods(moods), speech: scenario.speech || HEARS, model: scenario.model, models: scenario.models || MODELS, thinking: await thinking(scenario.pc || LAPTOP, scenario.thinking), playing: scenario.playing || { playing: false }, canTurnOnLocal: false, welcome: scenario.welcome, listenShortcut: "Meta+Alt+Space" }),
  "GET /api/our": (req, res, u) => our.read(u.searchParams.get("app")),
  "POST /api/our/do": async (req) => {
    const { app, act, args } = await readJson(req);
    return await our.do(app, act, args);
  },
  "POST /api/our/undo": async (req) => await our.undo((await readJson(req)).undo),
  "GET /api/our/talk": async (req, res, u) => ({ turns: await our.turns(u.searchParams.get("with") || "loki") }),
  "POST /api/our/talk": async (req) => {
    const q = await readJson(req);
    return await our.ask(q.text, q.with);
  },
  "POST /api/our/talk/new": async () => (await our.anew(), {}),
  "GET /api/offers": () => ({ offers: scenario.offers }),
  "GET /api/apps": (req, res, u) => {
    const q = u.searchParams.get("q");
    return q ? { apps: searchApps(q, { limit: 3 }).map((a) => ({ ...a, installed: false })) } : { shelves: shelves(["telegram-desktop"]) };
  },
  "GET /api/pending": () => scenario.card,
  "GET /api/system": () => ({ proposals: scenario.proposals }),
  "GET /api/recent": () => ({
    recent: [
      { commit: "a1b2c3d", at: Date.now() - 4 * 60000, text: "Text size 10 pt → 12 pt", undoable: true },
      { commit: "e4f5a6b", at: Date.now() - 3 * 3600000, text: "Install Blender", undoable: false },
      { commit: "c7d8e9f", at: Date.now() - 26 * 3600000, text: "Night light off → on; warmer in the evening", undoable: true },
    ],
  }),
  "GET /api/options": () => ({ options: [] }),
  "GET /api/chats": () => ({ chats: CHATS }),
  "GET /api/chats/holding": (req, res, u) => ({ ids: /tabs/.test(u.searchParams.get("words")) ? [CHATS[1].id] : [] }),
  // The real store, in a folder of its own: versions are what it says they are.
  "GET /api/chat": async (req, res, u) => ({ chat: await kept.view(u.searchParams.get("id")) }),
  "POST /api/chat/pin": async (req) => {
    const { id, pinned } = await readJson(req);
    const c = CHATS.find((x) => x.id === id);
    if (c) c.pinned = pinned;
    return { ok: true };
  },
  "POST /api/chat/version": async (req) => {
    const { id, message } = await readJson(req);
    await kept.open(id, message);
    return { chat: await kept.view(id) };
  },
  "GET /api/pages": () => ({ pages: ["Printers", "Users", "Firewall", "Shortcuts", "Window Rules", "Screen Edges", "Autostart", "File Search"].map((name) => ({ id: `kcm_${name.toLowerCase().replace(" ", "")}`, name, about: "", words: name === "Printers" ? ["cups", "print"] : [] })) }),
  "GET /api/computer": () => ({ memory: { total: 16.1e9, free: 1.2e9 }, disk: { total: 250e9, free: 122e9 }, battery: { percent: 81, status: "Discharging" }, version: "26.11.20261220", failed: [], earlier: 11, struggles: [{ kind: "stopped", at: Math.round(Date.now() / 1000) - 5400, cause: "processor", busiest: ["app-browser.scope"], button: true }] }),
  "POST /api/values": async (req) => {
    const { ids = [] } = await readJson(req);
    return { values: Object.fromEntries(ids.map((id) => [id, id in VALUES ? { value: VALUES[id], said: String(VALUES[id]) } : { error: "not on this computer" }])) };
  },
  "GET /api/events": (req, res) => {
    const send = sse(res);
    listeners.add(send);
    if (scenario.draft) send("draft", scenario.draft);
    if (scenario.said) send("said", {});
    if (press) send("listen", {}); // as the service does for a window that was only starting
    req.on("close", () => listeners.delete(send));
  },
  "POST /api/said": () => {
    const now = scenario.said ?? { text: "", attachments: [] };
    scenario.said = null;
    return now;
  },
  "POST /api/preview": async (req) => (previews.push(await readJson(req)), {}),
  // The real reader over a computer that only writes down what it was told.
  "POST /api/take": async (req) => {
    const { text } = await readJson(req);
    const did = [];
    const acts = {
      undo: async () => ({}),
      do: async ({ parts }) => {
        for (const p of parts) {
          if (p.hand === "set") previews.push({ id: p.do.id, value: p.do.to });
          if (p.hand === "music") for (const l of listeners) l("playing", song(text).playing);
          did.push(p.hand === "set" ? `${catalogue.byId.get(p.do.id).name}: ${p.do.to}.` : song(text).text);
        }
        return { id: "a", parts: parts.map((p) => ({ ...p, state: "done" })) };
      },
    };
    const reader = new Reader({ catalogue, moods, acts, read: async (id) => VALUES[id] });
    const r = await reader.take(text);
    return { text: did.join(" "), changed: r.acts.flatMap((a) => a.parts).filter((p) => p.hand === "set").map((p) => p.do.id), undo: did.length > 0, tried: false, page: r.page, get: r.get, print: r.print, rest: r.rest };
  },
  "POST /api/ask": async (req, res) => {
    const { text, chat, id, after, again } = await readJson(req);
    if (scenario.refuse) return { error: scenario.refuse };
    const a = scenario.engineAnswer ? { steps: [], text: scenario.engineAnswer.text ?? "Each lighthouse flashes in a distinctive pattern so sailors can tell which one they’re seeing." } : /aphex/i.test(text) ? ANSWERS.aphex : /basel/i.test(text) ? ANSWERS.basel : /pendulum/i.test(text) ? ANSWERS.rich : /print/i.test(text) ? ANSWERS.printer : /messenger/i.test(text) ? ANSWERS.messengers : /jazz/i.test(text) ? ANSWERS.jazz : ANSWERS.slow;
    const send = sse(res);
    for (const [name, input] of a.steps) {
      send("tool", { type: "tool", name, input });
      await sleep(60);
    }
    if (scenario.holdLive) await sleep(scenario.holdLive);
    for (const word of a.text.split(" ")) send("text", { type: "text", text: `${word} ` });
    if (a.playing) for (const l of listeners) l("playing", a.playing);
    if (a.proposal) for (const l of listeners) l("system", a.proposal);
    const said = { id: `a${id}`, role: "assistant", content: a.text, ...scenario.engineAnswer };
    await (again ? kept.add(chat, [said], again) : kept.add(chat, [{ id: `u${id}`, role: "user", content: text }, said], after));
    send("done", { ok: true, text: a.text, provider: "claude-cli", ...(a.undo ? { undo: true } : {}), ...(a.apps ? { apps: a.apps } : {}), ...scenario.engineAnswer });
    res.end();
  },
};
ANSWERS.messengers = { steps: [["search_apps", { query: "messenger" }]], text: MESSENGERS, apps: choicesUnder(MESSENGERS).map((a) => ({ ...a, installed: false })), proposal: { ...PROPOSAL, id: "telegram", sentence: "Install Telegram.", lines: "+ telegram-desktop" } };
ANSWERS.rich = {
  steps: [],
  text: [
    "A pendulum's period depends only on its length and on gravity, as long as it swings a little:",
    "$$T = 2\\pi\\sqrt{\\frac{L}{g}}$$",
    "For a length of 1 m and \\(g = 9.81\\,\\text{m/s}^2\\) that is about **2 seconds**. To try other lengths:",
    "```python\nfrom math import pi, sqrt\n\ndef period(length, g=9.81):\n    # small swings only\n    return 2 * pi * sqrt(length / g)\n\nfor metres in (0.25, 1, 4):\n    print(f\"{metres} m: {period(metres):.2f} s\")\n```",
    "| Length | Period |\n|---|---|\n| 0.25 m | 1.00 s |\n| 1 m | 2.01 s |\n| 4 m | 4.01 s |",
    "Four times as long swings half as fast.",
  ].join("\n\n"),
};
routes["GET /api/models"] = () => scenario.models ?? MODELS;
routes["GET /api/models/engines"] = routes["GET /api/models"];
routes["POST /api/models/engines"] = async (req) => {
  const engineSettings = await readJson(req);
  const old = scenario.models.engines;
  const engines = engineSettings.order.map((id) => ({ ...old.find((row) => row.id === id), enabled: !engineSettings.off.includes(id) }));
  return (scenario.models = { ...scenario.models, engineSettings, engines });
};
routes["GET /api/models/market"] = () => market(scenario.models ?? MODELS, async () => "k", { balance: async (v) => (v === "openrouter" ? { state: "told", left: [], spentThisMonth: 0, freeLeftToday: 48 } : { state: "not-told" }) });
routes["GET /api/models/compare"] = () => ({ models: COMPARED });
routes["POST /api/models/check"] = () => ({ ok: true, models: COMPARED.map((m) => m.id), suggested: COMPARED[0].id });
routes["POST /api/window"] = () => ({});
const KNOWN = [
  ["k1", "I'm vegetarian", "2026-12-02", false],
  ["k2", "I work in centimetres, never in inches", "2026-12-11", false],
  ["k3", "my left knee is bad, so no long walks", "2026-12-19", true],
].map(([id, text, day, here]) => ({ id, text, at: Date.parse(day), here }));
const song = (text) => (/aphex/i.test(text) ? ANSWERS.aphex : ANSWERS.jazz);
const mind = () => (scenario.memory ??= { on: true, items: KNOWN });
routes["GET /api/memory"] = () => mind();
routes["POST /api/memory"] = async (req) => (scenario.memory = { ...mind(), on: (await readJson(req)).on });
routes["POST /api/memory/here"] = async (req) => {
  const { id, here } = await readJson(req);
  return (scenario.memory = { ...mind(), items: mind().items.map((i) => (i.id === id ? { ...i, here } : i)) });
};
routes["POST /api/memory/forget"] = async (req) => {
  const { id } = await readJson(req);
  const gone = mind().items.filter((i) => id === undefined || i.id === id);
  scenario.memory = { ...mind(), items: mind().items.filter((i) => !gone.includes(i)) };
  return { text: gone.length > 1 ? `Forgotten: all ${gone.length} things you told me about yourself.` : `Forgotten: “${gone[0].text}”`, ...scenario.memory };
};
ANSWERS.aphex = { steps: [], text: "Playing Second by Aphex Twin, from your music.", playing: { playing: true, name: "Second", by: "Aphex Twin", file: true, query: "aphex twin", tags: [], country: "" } };
ANSWERS.basel = {
  steps: [["remember", { words: "I'm moving to Basel in May" }]],
  text: "Remembered: “I'm moving to Basel in May”\n\nPack for warm days and cool evenings, and keep the papers for the residents' office in your hand luggage: you register within two weeks of arriving.",
  undo: true,
};
routes["GET /api/desk"] = () => scenario.desk ?? { on: false };
routes["GET /api/trying"] = () => ({ trying: scenario.trying ?? [] });
routes["GET /api/account"] = () => ({ signedIn: false, name: "", asking: false, asks: [], ...scenario.account });
// A drawing in the shape `tlonix account link` gives (the real one is tried in distro/tests/account.py).
const SQUARES = Array.from({ length: 29 * 29 }, (_, i) => ((i * 7 + (i >> 3) * 5) % 11 < 5 ? `<rect x="${(i % 29) + 2}" y="${Math.floor(i / 29) + 2}" width="1" height="1"/>` : "")).join("");
const SCAN = { code: "BCDF-2345", picture: `data:image/svg+xml;base64,${Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 33 33"><path fill="#fff" d="M0 0h33v33H0z"/>${SQUARES}</svg>`).toString("base64")}` };
const LOKI = { agent: true, key: false, running: false, known: null, name: "" };
routes["GET /api/calendars"] = () => ({ calendars: [], ...scenario.calendars });
routes["GET /api/mail"] = () => ({ connected: false, ...scenario.mail });
routes["POST /api/mail"] = async (req) => {
  const { act, address } = await readJson(req);
  return act === "about" ? new Mail({}).about(address) : {};
};
routes["GET /api/tlonix"] = () => ({ linked: false, name: "", ...scenario.tlonix });
routes["GET /api/loki"] = () => {
  const v = { ...LOKI, ...scenario.loki };
  return { ...v, said: lokiInWords(v) };
};
// As `tlonix safety --json` says it.
const LEVELS = [
  { id: "open", name: "Open", means: ["They reach everything you do."], stillPossible: ["A mistake, or a text that tricks them, can touch anything of yours: files, passwords, accounts."] },
  { id: "protected", name: "Protected", means: ["They see your files and work as before, signed in as before.", "They do not see where browsers, KDE's wallet, SSH and other known programs keep passwords and keys.", "They use your GitHub sign-in without seeing its key.", "They cannot use Docker, your desktop or administrator rights."], stillPossible: ["They can read, change and delete your other files, and see passwords you wrote into them.", "They can use, and copy, their own AI sign-ins, and do on GitHub what your sign-in allows.", "They can leave something in a file that runs when you use it later.", "They can send out what they see: the network stays open."] },
  { id: "locked", name: "Locked", means: ["They see only the folder they work in; work from Loki, only the folders you name.", "They cannot use Docker, your desktop or administrator rights.", "They sign in once more, in a space of their own."], stillPossible: ["They can change and delete what is in those folders, and leave something there that runs when you use it later.", "They can send it out: the network stays open."] },
];
const helpersNow = (more = {}) => {
  const v = scenario.helpers ? { level: "open", folders: [], levels: LEVELS, weak: [], notes: [], ...scenario.helpers, ...more } : { missing: true };
  return { ...v, said: helpersInWords(v) };
};
routes["GET /api/helpers"] = () => helpersNow();
routes["POST /api/helpers"] = async (req) => {
  const q = await readJson(req);
  previews.push({ name: "helpers", args: q });
  const v = helpersNow({ ...q, running: 1 });
  for (const l of listeners) l("helpers", v);
  return v;
};
routes["GET /api/keys"] = async () => ({ groups: await keysNow({ file: "/nonexistent" }) });
const letGo = async () => {
  for (const l of listeners) l("released", {});
};
const tapped = async () => {
  for (const l of listeners) l("tapped", {});
};
// The microphone is really open, however busy the machine.
const heard = async (c) => {
  for (let i = 0; i < 50 && !(await c.js(`document.querySelector(".g-card").innerText.includes("Listening.")`)); i++) await sleep(100);
};
// A microphone with a voice in it for a moment, then quiet.
const speaksThenStops = async (c) => {
  await c.js(`navigator.mediaDevices.getUserMedia = async () => {
    const ctx = new AudioContext(), tone = ctx.createOscillator(), gain = ctx.createGain(), out = ctx.createMediaStreamDestination();
    tone.connect(gain).connect(out); gain.gain.value = 0.3; tone.start();
    setTimeout(() => (gain.gain.value = 0), 1000);
    return out.stream;
  }`);
};
// Two computers, through the real rules.
const OLD = { memory: 3.9e9, threads: 2, free: 1.1e9, metered: false, chargeLimit: null };
const LAPTOP = { memory: 16.1e9, threads: 8, free: 84e9, metered: false, chargeLimit: 100 };
routes["GET /api/setup"] = async () => {
  const pc = scenario.pc || LAPTOP;
  return { machine: inWords(pc), metered: pc.metered, items: suggest(pc, { speech: scenario.speech || HEARS, settings: {}, think: await thinking(pc), thinking: false }) };
};
// The speaking shortcut, as the service tells it: taken once.
let press = false;
routes["POST /api/listen/taken"] = () => {
  const listen = press;
  press = false;
  return { listen };
};
routes["POST /api/transcribe"] = () => ({ text: "worlds" });
const speakKeys = async () => {
  press = true;
  for (const l of listeners) l("listen", {});
};
for (const path of ["/api/warm", "/api/keep", "/api/undo", "/api/hide", "/api/open-screen", "/api/window", "/api/pin", "/api/stop", "/api/welcome/dismiss", "/api/system/cancel", "/api/system/approve"]) routes[`POST ${path}`] = () => ({});

// ── Chrome, over its DevTools socket ────────────────────────────────────────
async function chrome() {
  const profile = await mkdtemp(join(tmpdir(), "guide-pictures-"));
  const bin = process.env.CHROME || "google-chrome";
  // A runner under load can take Chrome longer than ten seconds to open its
  // port, or lose the first start outright: wait thirty, then start once more.
  let proc;
  let target;
  for (let attempt = 0; attempt < 2 && !target; attempt++) {
    proc?.kill();
    proc = spawn(bin, ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${profile}-${attempt}`, "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required", `--window-size=${WIDTH},900`, "about:blank"], { stdio: "ignore" });
    for (let i = 0; i < 300 && !target; i++) {
      await sleep(100);
      target = await fetch(`http://127.0.0.1:${DEBUG}/json`)
        .then((r) => r.json())
        .then((l) => l.find((t) => t.type === "page"))
        .catch(() => null);
    }
  }
  if (!target) throw new Error(`${bin} did not start with a DevTools port`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => ((ws.onopen = res), (ws.onerror = () => rej(new Error("no DevTools socket")))));
  let n = 0;
  const waiting = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && waiting.has(d.id)) {
      const { res, rej } = waiting.get(d.id);
      waiting.delete(d.id);
      d.error ? rej(new Error(d.error.message)) : res(d.result);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => (waiting.set(++n, { res, rej }), ws.send(JSON.stringify({ id: n, method, params }))));
  const js = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  return {
    send,
    js,
    async close() {
      // Asked to go, and made to go: some browsers stay after a polite signal, and this script with them.
      send("Browser.close").catch(() => {});
      for (let i = 0; i < 30 && proc.exitCode === null && proc.signalCode === null; i++) await sleep(100);
      proc.kill("SIGKILL");
      ws.close();
      for (const d of [profile, `${profile}-0`, `${profile}-1`]) await rm(d, { recursive: true, force: true }).catch(() => {});
    },
  };
}

// ── the states ──────────────────────────────────────────────────────────────
const type = (text) => async (c) => {
  await c.js(`document.querySelector(".ck-composer textarea").focus()`);
  await c.send("Input.insertText", { text });
};
const typeIn = (css, text) => async (c) => {
  await c.js(`(() => { const e = document.querySelector(${lit(css)}); e.focus(); e.setSelectionRange(e.value.length, e.value.length); })()`);
  await c.send("Input.insertText", { text });
};
const enter = async (c) => {
  for (const kind of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type: kind, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: kind === "keyDown" ? "\r" : undefined });
};

/** A value as it may stand in code that the page runs. */
const lit = (v) => JSON.stringify(v).replace(/[<>\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
/** Whether something is on the page and nothing lies over it. */
const seen = (c, css) => c.js(`(() => { const e = document.querySelector(${lit(css)}); if (!e) return false; const r = e.getBoundingClientRect(); const on = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return Boolean(on && (e === on || e.contains(on))); })()`);

// A press waits for its button, as a person does: on a busy computer the page
// may not have it yet.
const pressWhenThere = (find, after = "") => async (c) => {
  for (let i = 0; i < 100; i++) {
    if (await c.js(`(() => { const b = ${find}; if (!b) return false; b.click(); ${after} return true; })()`)) return;
    await sleep(100);
  }
  throw new Error(`there is nothing to press: ${find}`);
};
const named = (css, words) => `[...document.querySelectorAll(${lit(css)})].find((b) => b.textContent.trim() === ${lit(words)})`;
const click = (css) => pressWhenThere(`document.querySelector(${lit(css)})`);
const pressNamed = (words) => pressWhenThere(named(".g-models button", words), `setTimeout(() => b.scrollIntoView({ block: "start" }), 200);`);
const clickNamed = (words) => pressWhenThere(named("button", words));
const clickStart = (words) => pressWhenThere(`[...document.querySelectorAll("button")].find((b) => b.textContent.startsWith(${lit(words)}))`);
const IN = { account: { signedIn: true, name: "Anna" } };
// A PDF of one page, picked as from the file dialog.
const PDF = (words) => `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${words.length + 40}>>stream\nBT /F1 12 Tf 40 780 Td (${words}) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`;
const pick = (name, type, body) => (c) => c.js(`(() => { const d = new DataTransfer(); d.items.add(new File([${lit(body)}], ${lit(name)}, { type: ${lit(type)} })); const i = [...document.querySelectorAll('input[type="file"]')].at(-1); i.files = d.files; i.dispatchEvent(new Event("change", { bubbles: true })); })()`);
// Worlds and Apps stand in the side bar; the rest is in the menu at its foot.
const page = (name) => async (c) => {
  if (!["Worlds", "Apps"].includes(name)) await click(".g-me > button")(c);
  await sleep(200);
  await pressWhenThere(named(".g-pages button, .g-me [role=menuitem]", name))(c);
};
const models = async (c) => {
  await click(".g-model > button")(c);
  await sleep(200);
  await click(".g-model [role=menuitem]")(c);
};
const door = (name) => pressWhenThere(`[...document.querySelectorAll(".g-door")].find((b) => b.querySelector("b").textContent === ${lit(name)})`);
// Settings, Your mail: Connect, the address, Next.
const mailbox = (address) => async (c) => {
  await pressWhenThere(`document.querySelector('section[aria-label="Your mail"] .g-fact button')`)(c);
  await sleep(200);
  await c.js(`(() => { const i = document.querySelector(".g-mailbox input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ${lit(address)}); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await pressWhenThere(`document.querySelector(".g-mailbox button[type=submit]:not(:disabled)")`)(c);
  await sleep(300);
  await c.js(`document.querySelector('section[aria-label="Your mail"]').scrollIntoView({ block: "start" })`);
};
const wheelUp = (c) => c.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 700, y: 200, deltaX: 0, deltaY: -2000 });
const pause = (ms) => () => sleep(ms);
const toEnd = (c) => c.js(`(() => { const e = document.querySelector(".g-split"); e.scrollTop = e.scrollHeight; })()`);
const key = (name, text) => async (c) => {
  for (const kind of ["keyDown", "keyUp"]) await c.send("Input.dispatchKeyEvent", { type: kind, key: name, ...(name === "Escape" ? { windowsVirtualKeyCode: 27 } : {}), text: kind === "keyDown" ? text : undefined });
};

const STATES = [
  { name: "01-idle", idle: true },
  { name: "02-first-time", set: { welcome: true } },
  { name: "03-offer", set: { offers: [{ id: "failed:cups.service", text: "cups failed to start.", ask: "The unit cups.service failed. Find out why and propose a fix." }] } },
  { name: "04-typing", do: [type("brightness")] },
  { name: "05-working", set: { holdLive: 4000 }, do: [type("why is it slow?"), enter], wait: 900 },
  { name: "06-answer", do: [type("why is it slow?"), enter], wait: 1500 },
  { name: "07-ready-to-approve", do: [type("get my printer working"), enter], wait: 1500 },
  { name: "08-careful", set: { proposals: [CAREFUL] } },
  { name: "08a-getting-ready", set: { proposals: [{ ...PROPOSAL, status: "building", progress: "building '/nix/store/7k2…-cups-2.4.14.drv'" }] } },
  { name: "42a-try-asks", set: { trying: [{ id: "t1", name: "Blender", attr: "blender", about: "3D Creation/Animation/Publishing System", size: "1.3 GiB", notes: [], line: "" , status: "asks", line: "1.3 GiB" }] }, has: "Try Blender? That is 1.3 GiB." },
  { name: "42b-try-over", set: { trying: [{ id: "t1", name: "Blender", attr: "blender", about: "3D Creation/Animation/Publishing System", size: "1.3 GiB", notes: [], line: "" , status: "over" }] }, has: "Keep it?" },
  { name: "08b-done", set: { proposals: [{ ...PROPOSAL, status: "switched", progress: "Done. The new system is running." }] } },
  { name: "08c-did-not-work", set: { proposals: [{ ...PROPOSAL, status: "failed", progress: "The build failed, so nothing changed. error: attribute 'nssmdns5' missing" }] } },
  { name: "09-changed", set: { card: CARD } },
  { name: "10-worlds", do: [type("worlds"), enter], wait: 900 },
  { name: "11-recent", do: [type("recent"), enter] },
  { name: "11a-help", do: [type("help"), enter] },
  { name: "11b-apps", do: [type("apps"), enter] },
  { name: "11c-typing-an-app", do: [type("whatsapp")] },
  { name: "11d-apps-offered", set: { offers: [{ id: "apps:everyday", text: "WhatsApp, Telegram, Spotify and more are one tap away.", ask: "", open: "apps" }] } },
  // The microphone, with nothing to hear with yet: the choice.
  { name: "11e-mic-first-time", set: { speech: speech() }, do: [async (c) => c.js(`document.querySelector(".ck-mic").click()`)] },
  { name: "11f-speech-getting", set: { speech: GETTING }, do: [type("microphone"), enter] },
  { name: "11g-speech-full-disk", set: { speech: FULL }, do: [type("microphone"), enter] },
  { name: "11h-speech-in-use", app: true, do: [type("microphone"), enter] },
  { name: "11l-setup", set: { speech: speech() }, do: [type("set up"), enter], has: "Stop charging at 80%" },
  { name: "11m-setup-old-computer", set: { speech: FULL, pc: OLD }, do: [type("set up"), enter], has: "The lighter desktop" },
  { name: "11i-listening", do: [speakKeys], wait: 900, has: "Listening." },
  // "worlds" was heard: the panel of Worlds is open. It shows six of them, others each day, so none is asked for by name.
  { name: "11j-said", do: [speakKeys, heard, speakKeys], wait: 900, has: "A new World each day", hasNot: "Listening." },
  { name: "11n-held", do: [speakKeys, heard, letGo], wait: 900, has: "A new World each day", hasNot: "Listening." },
  { name: "11p-tapped", do: [speakKeys, tapped], wait: 700, has: "Stop talking when you are done" },
  { name: "11q-stopped-talking", do: [speaksThenStops, speakKeys, tapped], wait: 4500, has: "A new World each day", hasNot: "Listening." },
  { name: "11r-held-through-a-pause", do: [speaksThenStops, speakKeys], wait: 4500, has: "Listening." },
  { name: "11o-keys", do: [type("keys"), enter], has: "Terminal" },
  { name: "11k-keys-without-a-model", set: { speech: speech() }, do: [speakKeys], wait: 600, has: "Best for this computer" },
  { name: "12-no-model", set: { model: "none" }, do: [type("make it feel like autumn")] },
  // The app window: the conversation, and the stage beside it.
  { name: "20-app-empty", app: true },
  { name: "20d-app-empty-by-day", app: true, day: true, has: "What can I help with?" },
  { name: "site-01-welcome", app: SITE, has: "What can I help with?" },
  { name: "site-02-typing-autumn", app: SITE, do: [type("make it feel like autumn")], has: "Autumn" },
  { name: "site-03-autumn-card", app: SITE, set: { card: AUTUMN("3400 K") }, has: "a bit less" },
  { name: "site-04-autumn-less", app: SITE, set: { card: AUTUMN("3950 K", 0.75) }, has: "(a bit less)" },
  { name: "site-05-cosy", app: SITE, set: { card: COSY }, has: "Cosy evening" },
  { name: "21d-app-talking-by-day", app: true, day: true, do: [type("why is it slow?"), enter], wait: 1500 },
  { name: "21m-app-model-menu", app: true, do: [click(".g-model > button")], has: "All models and plans", sees: ".g-model [role=menuitem]" },
  { name: "21s-app-menu-at-the-foot", app: true, do: [click(".g-me > button")], has: "Changes", sees: ".g-me [role=menuitem]" },
  { name: "21u-app-update-ready", app: true, set: { offers: [{ id: "update:x", action: "update", text: "An update is ready: Claude Code 2.1.360 and 3 more." }] }, do: [type("why is it slow?"), enter], wait: 1500, has: "Use it now", sees: ".g-update" },
  { name: "21-app-talking", app: true, do: [type("why is it slow?"), enter], wait: 1500 },
  { name: "22-app-to-approve", app: true, do: [type("get my printer working"), enter], wait: 1500 },
  { name: "23-app-changed", app: true, set: { card: CARD } },
  { name: "26-app-first-time", app: true, set: { welcome: true } },
  { name: "27-app-desktop", app: true, do: [type("desktop"), enter] },
  { name: "28-quick-desktop", do: [type("desktop"), enter] },
  { name: "29-app-place", app: true, do: [type("touchpad settings"), enter], wait: 900 },
  { name: "30-app-playing", app: true, do: [type("play some jazz"), enter], wait: 1500 },
  { name: "31-app-folded", app: true, do: [type("why is it slow?"), enter, click(".g-rail .g-icon-button")], wait: 1500, has: "Memory is nearly full", hasNot: "New chat" },
  { name: "31c-app-long-chat", app: { width: 1100, height: 480 }, do: [type("why is it slow?"), enter, pause(1500), type("why is it slow?"), enter, pause(1500), type("why is it slow?"), enter, pause(1500), wheelUp], wait: 600, sees: ".ck-jump" },
  { name: "31a-app-worlds", app: true, do: [page("Worlds")], wait: 900, has: "A new World each day" },
  { name: "31b-app-page-and-back", app: true, do: [type("why is it slow?"), enter, pause(1500), page("Help"), clickNamed("Back to the chat")], wait: 500, has: "Memory is nearly full", hasNot: "Fix something" },
  { name: "24a-app-narrow-side-bar", app: { width: 640, height: 700 }, do: [click(".g-icon-button")], has: "New chat" },
  { name: "32-app-models", app: true, do: [models], wait: 900, has: "On this computer" },
  { name: "32a-app-models-nothing-yet", app: true, set: { model: "none", models: NOTHING, speech: speech() }, do: [type("models"), enter], has: "Best for this computer" },
  { name: "32b-app-models-getting", app: true, set: { model: "none", models: NOTHING, thinking: { job: { id: "able", stage: "download", done: 412e6, total: 4336359085 } } }, do: [type("show me the models"), enter], has: "Downloading: 412 MB" },
  { name: "32g-app-models-plan", app: true, set: { models: { ...MODELS, claudePlan: "max", chatgpt: PLAN() } }, do: [models], has: "Continue with ChatGPT", sees: ".g-app button" },
  { name: "32f-engine-order", app: { width: 390, height: 844 }, set: { models: ENGINE_MODELS }, do: [models, click('button[aria-label="Move Codex up"]')], has: "Out until Thu 07:00",
    yes: (c) => c.js(`document.querySelector('[aria-label="Engine order"] li b').textContent === "Codex"`) },
  { name: "32f-engine-switch-answer", app: true, set: { models: ENGINE_MODELS, engineAnswer: SWITCHED }, do: [type("Why does a lighthouse flash?"), enter], wait: 1500,
    has: SWITCHED.notice,
    yes: (c) => c.js(`document.querySelector(".g-answer-engine").textContent.includes("reported-model") && !document.querySelector(".g-model").textContent.includes("Claude Opus")`) },
  { name: "32f-engine-exhausted", app: true, set: { models: ENGINE_MODELS, engineAnswer: EXHAUSTED }, do: [type("Why does a lighthouse flash?"), enter], wait: 1500,
    has: EXHAUSTED.text, sees: ".g-answer-engine button", yes: (c) => c.js(`!document.querySelector(".ck-failed")`) },
  { name: "32h-app-models-plan-in-use", app: true, set: { models: { ...MODELS, name: "chatgpt", pick: "chatgpt:gpt-6.2-sol", served: "gpt-6.2-sol", choices: ["chatgpt:gpt-6.2-sol", "chatgpt:gpt-6-luna"], chatgpt: ON_PLAN } }, do: [models], has: "You're using your ChatGPT plan" },
  { name: "32i-app-models-key-but-a-plan", app: true, set: { models: { ...WITH_KEY, instead: "claude:opus", claudePlan: "max" } }, do: [models], has: "Use the plan", then: ".g-models-more" },
  { name: "32j-app-every-model", app: true, set: { models: EVERYTHING }, do: [click(".g-model > button")], has: "Your Mistral key", hasNot: "undefined" },
  { name: "32k-app-models-free", app: true, set: { models: EVERYTHING }, do: [models], has: "Free, online", hasNot: "Continue with OpenRouter" },
  { name: "32l-app-models-market", app: true, set: { models: EVERYTHING }, do: [models, pressNamed("What I have, what it costs, and what else there is")], wait: 900, has: "$200 a month", then: ".g-market", hasNot: "undefined" },
  { name: "32c-app-models-in-use", app: true, set: { model: "local", models: { ...NOTHING, name: "local", pick: "local:able", choices: ["local:able"] }, thinking: { here: ["able"] } }, do: [models], has: "In use" },
  { name: "32d-app-models-key", app: true, do: [models, pressNamed("Add a key")], has: "Get a key from" },
  { name: "32e-app-models-key-kept", app: true, set: { models: WITH_KEY }, do: [models, pressNamed("Add a key")], wait: 1500, has: "Sonnet 5.6, through OpenRouter", then: ".g-key" },
  { name: "32f-app-models-compare", app: true, set: { models: WITH_KEY }, do: [models, pressNamed("Compare online models by price")], wait: 900, has: "$0.04 in, $0.16 out", then: ".g-compare" },
  { name: "34-quick-models", do: [type("models"), enter] },
  { name: "34a-quick-models-old-computer", set: { model: "none", models: NOTHING, speech: FULL, pc: OLD }, do: [type("models"), enter], has: "Too little" },
  { name: "35-app-choices-and-a-build", app: true, do: [type("get me messengers"), enter], wait: 1500, has: "WhatsApp Web" },
  // Settings: the doors, one of them, what is behind it, and a question asked right there.
  { name: "36-app-settings", app: true, do: [page("Settings")], wait: 900, has: "What leaves this computer" },
  { name: "36a-app-settings-find", app: true, do: [page("Settings"), type("print")], wait: 700, has: "Printers", hasNot: "Paper size" },
  { name: "36b-app-settings-look", app: true, do: [page("Settings"), door("Look")], wait: 900, has: "Night light" },
  { name: "36c-app-settings-ask", app: true, do: [page("Settings"), door("Screens and sound"), type("why is it slow?"), enter], wait: 1500, has: "Memory is nearly full", sees: ".g-aside" },
  { name: "36d-app-settings-computer", app: true, do: [page("Settings"), door("This computer")], wait: 900, has: "Stopped without shutting down" },
  { name: "36u-coding-helpers", app: true, set: { helpers: { notes: ["You may use Docker, and through Docker any program of yours can take over the computer. Protected and Locked close that way."] } }, do: [page("Settings"), door("Privacy"), pause(500), clickStart("Protected")], wait: 500, has: "Use Protected" },
  { name: "36v-coding-helpers-locked", app: true, set: { helpers: { level: "protected" } }, do: [page("Settings"), door("Privacy"), pause(500), clickStart("Locked"), pause(200), clickNamed("Use Locked")], wait: 700, has: "until you name the folders", yes: () => previews.some((p) => p.name === "helpers" && p.args.level === "locked") },
  { name: "36w-coding-helpers-lower", app: true, set: { helpers: { level: "locked", folders: ["Projects"] } }, do: [page("Settings"), door("Privacy"), pause(500), clickStart("Open")], wait: 500, has: "Yes, let them reach more: Open" },
  { name: "36e-app-settings-privacy", app: true, do: [page("Settings"), door("Privacy")], wait: 700, has: "To Anthropic" },
  { name: "36f-app-settings-and-back", app: true, do: [page("Settings"), door("Look"), door("Worlds"), clickNamed("Look"), clickNamed("Settings")], wait: 700, has: "This computer" },
  { name: "36g-app-settings-narrow", app: { width: 480, height: 740 }, do: [type("settings"), enter], wait: 900, has: "Connections" },
  { name: "36h-app-settings-about-one", app: true, do: [page("Settings"), door("Screens and sound"), click('[data-id="volume"] .g-ask')], wait: 1500, sees: ".g-aside", has: "Go on in the chat" },
  // What went wrong once, held down: each is looked at, and checked by what the window did.
  { name: "37a-page-waits-for-a-yes", app: { width: 1100, height: 620 }, set: { card: CARD, proposals: [PROPOSAL] }, do: [page("Settings"), door("Look"), toEnd], wait: 600, sees: ".g-standing", has: "Turn on printing" },
  { name: "37b-a-name-changes-nothing", app: true, do: [type("bluetooth"), enter, pause(400), type("night light"), enter, pause(400), type("is bluetooth on?"), enter], wait: 900, yes: () => previews.length === 0 },
  { name: "37c-a-wish-does", app: true, do: [type("turn on night light"), enter], wait: 600, has: "Night light: true.", sees: ".g-aside", yes: () => previews.some((x) => x.id === "nightLight" && x.value === true) },
  { name: "37d-one-ear", app: true, do: [(c) => c.js("for (let i = 0; i < 10; i++) window.__guide.shown()")], wait: 1500, yes: () => listeners.size === 1 },
  { name: "37e-still-answering", app: true, set: { refuse: "still answering the last one" }, do: [type("why is it slow?"), enter], wait: 700, has: "still answering", hasNot: "Done." },
  { name: "37f-each-page-from-its-top", app: { width: 1100, height: 480 }, do: [page("Settings"), door("Look"), toEnd, pause(200), clickNamed("Settings"), door("This computer")], wait: 600, yes: (c) => c.js(`document.querySelector(".g-split").scrollTop === 0`) },
  { name: "37g-a-letter-finds-the-line", app: true, do: [page("Settings"), (c) => c.js(`document.querySelector(".g-door").focus()`), key("b", "b")], wait: 400, yes: (c) => c.js(`document.querySelector(".ck-composer textarea").value === "b"`) },
  { name: "37h-escape-closes-the-side-bar", app: { width: 640, height: 700 }, do: [click(".g-icon-button"), key("Escape")], wait: 400, hasNot: "New chat" },
  { name: "37i-asked-without-a-model", app: true, set: { model: "none", models: NOTHING }, do: [page("Settings"), door("Screens and sound"), click('[data-id="volume"] .g-ask')], wait: 700, has: "Virgil needs a model", sees: ".g-standing" },
  { name: "37j-nothing-to-connect", app: true, do: [page("Settings"), door("Connections")], wait: 700, has: "No Wi-Fi or Bluetooth was found" },
  { name: "38a-account", app: true, do: [page("Settings"), door("Virgil and models")], wait: 700, has: "Virgil never sees your password." },
  { name: "38b-account-signed-in", app: true, set: { account: { signedIn: true, name: "Anna" } }, do: [page("Settings"), door("Virgil and models")], wait: 700, has: "As Anna." },
  { name: "38e-loki-not-connected", app: true, do: [page("Settings"), door("Virgil and models")], wait: 700, has: "This computer is not on your Loki account." },
  { name: "38k-mail", app: true, do: [page("Settings"), door("Virgil and models"), mailbox("anna@gmail.com")], wait: 900, sees: ".g-mailbox input[type=password]", has: "makes a password just for Virgil" },
  { name: "38m-calendar", app: true, set: { calendars: { calendars: [{ id: "1", name: "Anna", place: "Google" }] } }, do: [page("Settings"), door("Virgil and models"), pressWhenThere(`[...document.querySelectorAll('section[aria-label="Your calendar"] .g-fact button')].at(-1)`, `setTimeout(() => document.querySelector('section[aria-label="Your calendar"]').scrollIntoView({ block: "start" }), 200);`)], wait: 900, sees: 'section[aria-label="Your calendar"] input', has: "Secret address in iCal format" },
  { name: "38l-mail-connected", app: true, set: { mail: { connected: true, address: "anna@gmail.com", place: "Gmail" } }, do: [page("Settings"), door("Virgil and models")], wait: 700, has: "anna@gmail.com (Gmail)" },
  { name: "38f-loki-connected", app: true, set: { loki: { key: true, running: true, known: true, name: "Anna" } }, do: [page("Settings"), door("Virgil and models")], wait: 700, has: "This computer is on your Loki account (Anna) and ready for work." },
  { name: "38g-loki-code", app: true, set: { loki: { code: "BCDF-2345", page: "https://loki.orangecat.ch/compute?add=code" } }, wait: 600, sees: ".g-proposal .g-code", has: "BCDF-2345" },
  { name: "38i-link-picture", app: true, set: { tlonix: SCAN }, wait: 600, sees: ".g-proposal .g-scan", has: "BCDF-2345" },
  { name: "38j-link-picture-small", set: { tlonix: SCAN }, wait: 600, sees: ".g-proposal .g-code", has: "BCDF-2345" },
  { name: "38h-loki-code-small", set: { loki: { code: "BCDF-2345", page: "https://loki.orangecat.ch/compute?add=code" } }, wait: 600, sees: ".g-proposal .g-code", has: "BCDF-2345" },
  { name: "38c-in-your-name", app: true, set: { account: { signedIn: true, name: "Anna", asks: [ASK] } }, wait: 600, sees: ".g-proposal .g-primary", has: "Nothing is sent before your yes." },
  { name: "38d-in-your-name-small", set: { account: { signedIn: true, name: "Anna", asks: [ASK] } }, wait: 600, sees: ".g-proposal .g-primary", has: "Send work to a project" },
  // "Ask Virgil" on a file in the file manager: alone it waits for the question, with words it is sent.
  { name: "39c-a-file-waits", app: true, wait: 900, has: "rent-2027.txt", set: { said: { text: "", attachments: [{ kind: "text", name: "rent-2027.txt", content: "The rent rises to 1480 francs on 1 April 2027." }, { kind: "image", name: "world.png", mimeType: "image/png", dataBase64: WORLD.replace(/^data:[^,]*,/, "") }] } } },
  // The small window and the large one draw a field each: the file is in both.
  { name: "39f-a-file-in-both-windows", app: true, wait: 900, has: "rent-2027.txt", set: { said: { text: "", attachments: [{ kind: "text", name: "rent-2027.txt", content: "The rent rises to 1480 francs on 1 April 2027." }] } }, do: [pause(600), (c) => c.js(`window.__guide.mode("popup")`), pause(300), (c) => c.js(`window.__guide.mode("app")`)] },
  { name: "39g-a-pdf", app: true, do: [pick("lease.pdf", "application/pdf", PDF("The rent is 1450 francs a month, due on the first day. The notice period is three months.")), type("When is the rent due?")], wait: 2500, has: "lease.pdf", yes: async (c) => /1450 francs/.test(await c.js(`window.__readPdf(new File([${lit(PDF("The rent is 1450 francs a month, due on the first day. The notice period is three months."))}], "x.pdf"), { maxSheets: 2, assetsUrl: "/pdfjs/" }).then((r) => r.text ?? r.kind)`)) },
  { name: "39d-a-file-with-words", app: true, wait: 1500, has: "What changes", set: { said: { text: "What changes, and when?", attachments: [{ kind: "text", name: "rent-2027.txt", content: "The rent rises to 1480 francs on 1 April 2027." }] } } },
  // The same while he still answers: words and file wait in the field together.
  {
    name: "39e-a-file-while-he-answers",
    app: true,
    set: { holdLive: 6000 },
    do: [
      type("why is it slow?"),
      enter,
      pause(500),
      async () => {
        scenario.said = { text: "What changes, and when?", attachments: [{ kind: "text", name: "rent-2027.txt", content: "The rent rises to 1480 francs on 1 April 2027." }] };
        for (const l of listeners) l("said", {});
      },
    ],
    wait: 900,
    has: "rent-2027.txt",
    hasNot: "Memory is nearly full",
  },
  // As people know it from ChatGPT.
  { name: "40a-code-and-formulas", app: { width: 1100, height: 980 }, do: [type("how long does a pendulum take?"), enter], wait: 1500, sees: ".ck-tok-keyword", has: "Copy code" },
  { name: "40h-another-ai", app: true, do: [type("why is it slow?"), enter, pause(1500), clickNamed("Ask another AI")], wait: 600, sees: ".ck-another-choice", has: "Claude Opus", hasNot: "Claude Haiku" },
  { name: "40i-pinned", app: true, do: [click(".ck-history-group:last-child .ck-history-more"), pause(300), clickNamed("Pin"), pause(500), click(".ck-history-more")], wait: 500, sees: ".ck-history-three", has: "Pinned" },
  { name: "40b-other-words", app: true, do: [type("how long does a pendulum take?"), enter, pause(1500), click('[aria-label="Edit"]')], wait: 600, sees: ".ck-edit textarea" },
  {
    name: "40c-versions",
    app: true,
    do: [type("why is it slow?"), enter, pause(1500), clickNamed("Try again"), pause(1200), click('[aria-label="Edit"]'), pause(300), typeIn(".ck-edit textarea", " And since when?"), click(".ck-edit-send"), pause(1500), click('[aria-label="Previous version"]')],
    wait: 900,
    has: "1 / 2",
    hasNot: "And since when?",
  },
  // Another chat is read while he answers, and the answer is there on coming back.
  { name: "40f-another-chat-meanwhile", app: true, set: { holdLive: 6000 }, do: [type("why is it slow?"), enter, pause(700), clickNamed("New chat"), pause(300), type("hello there"), enter], wait: 700, has: "Sends when the answer in your other chat is done", hasNot: "Reading the configuration" },
  { name: "41a-what-he-knows", app: true, do: [page("Settings"), door("Virgil and models"), door("What he knows about you")], wait: 700, sees: ".g-memory-line", has: "not told to online models" },
  { name: "41b-asked-by-name", app: true, do: [type("What do you know about me?"), enter], wait: 700, sees: ".g-memory-line", has: "I'm vegetarian" },
  { name: "41c-forgotten", app: true, do: [type("What do you know about me?"), enter, pause(500), click('[aria-label="Forget: I\'m vegetarian"]')], wait: 700, sees: ".g-memory-gone button", has: "Forgotten: “I'm vegetarian”" },
  { name: "41d-remembered-on-the-way", app: true, do: [type("I'm moving to Basel in May, what should I pack?"), enter], wait: 1500, has: "Remembered: “I'm moving to Basel in May”", yes: (c) => c.js(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Undo")`) },
  { name: "41e-what-he-knows-narrow", app: { width: 420, height: 740 }, do: [type("What do you know about me?"), enter], wait: 700, sees: ".g-memory-line", has: "Only on this computer", yes: (c) => c.js(`document.querySelector(".g-page-name").getBoundingClientRect().height < 40`) },
  { name: "41f-nothing-yet", app: true, set: { memory: { on: false, items: [] } }, do: [type("What do you know about me?"), enter], wait: 700, has: "Nothing yet." },
  { name: "40g-back-to-the-answer", app: true, set: { holdLive: 4000 }, do: [type("how long does a pendulum take?"), enter, pause(700), clickNamed("New chat"), pause(300), click(".ck-history-open")], wait: 5000, has: "Four times as long" },
  { name: "40j-named-by-the-wish", app: true, set: { holdLive: 6000 }, do: [type("Hey Virgil, can you please tell me how long a pendulum takes?"), enter, pause(700)], wait: 700, sees: ".ck-history", has: "Tell me how long a pendulum takes" },
  { name: "40e-found-inside", app: true, do: [typeIn(".ck-history-search input", "tabs")], wait: 900, sees: ".ck-history", has: "Chats", hasNot: "Earlier" },
  { name: "40d-while-he-answers", app: true, set: { holdLive: 6000 }, do: [type("why is it slow?"), enter, pause(500), type("and what can I do about it?"), enter], wait: 700, has: "Sends when this answer is done" },
  // The windows of Loki and OrangeCat.
  { name: "44a-loki-signed-out", own: "loki", has: "Sign in with OrangeCat" },
  { name: "44b-loki-asked", own: "loki", set: IN, do: [type("What happened today?"), enter], wait: 900, has: "bakery-website", sees: ".ck-composer textarea" },
  { name: "44c-loki-projects", own: "loki", set: IN, do: [clickNamed("Projects"), clickNamed("Give work")], has: "The bakery's own site", sees: ".o-say textarea" },
  { name: "44d-loki-websites", own: "loki", set: IN, do: [clickNamed("Websites")], has: "Online, with newer changes that are not" },
  { name: "44e-loki-yes", own: "loki", set: IN, do: [clickStart("Waiting for you"), pause(300), clickNamed("Yes")], has: "Your yes is given.", yes: () => previews.some((p) => p.name === "loki_decide" && p.args.action_id === "p1" && p.args.decision === "approve") },
  { name: "44f-loki-one-part-broken", own: "loki", set: { ...IN, broken: "loki_projects" }, do: [clickNamed("Projects")], has: "This could not be read: Loki is being updated." },
  { name: "44g-loki-working-now", own: "loki", set: { ...IN, loki: { key: true, running: true, known: true, name: "Anna" } }, do: [clickNamed("Working now")], wait: 700, has: "ready for work" },
  { name: "45a-orangecat-today", own: "orangecat", set: IN, has: "Bahnhofstrasse 12", yes: (c) => c.js(`document.body.innerText.includes("Buy milk") && document.body.innerText.includes("Tomorrow")`) },
  { name: "45b-orangecat-added", own: "orangecat", set: IN, do: [clickNamed("To-dos"), typeIn(".o-say input", "Call the piano tuner"), clickNamed("Add")], wait: 700, has: "Added: Call the piano tuner", sees: ".o-said button" },
  { name: "45c-orangecat-undone", own: "orangecat", set: IN, do: [clickNamed("To-dos"), typeIn(".o-say input", "Call the piano tuner"), clickNamed("Add"), pause(500), clickNamed("Undo")], wait: 700, has: "Taken back.", hasNot: "Call the piano tuner" },
  { name: "45d-orangecat-bots", own: "orangecat", set: IN, do: [clickNamed("Bots")], has: "Asks you first: Make an event" },
  { name: "45f-orangecat-talk", own: "orangecat", set: IN, do: [clickNamed("Talk")], has: "What is on your mind?", sees: ".ck-composer textarea" },
  { name: "45g-orangecat-cat-answers", own: "orangecat", set: IN, do: [clickNamed("Talk"), pause(300), type("What is on today?"), enter], wait: 900, has: "the invoice for Marta", yes: (c) => c.js(`innerHeight - document.querySelector(".ck-composer").getBoundingClientRect().bottom < 60`) },
  { name: "45h-orangecat-bot-asks", own: "orangecat", set: IN, do: [clickNamed("Talk"), pause(300), clickNamed("Scout"), pause(300), type("Find a room for the winter concert"), enter], wait: 900, has: "Sends the message in your name.", sees: ".o-asks .g-primary" },
  { name: "45j-orangecat-said-on-the-website", own: "orangecat", set: { ...IN, said: [{ from: "me", text: "What do I offer at the moment?", at: "2026-12-26T09:00:00Z" }, { from: "cat", text: "Two things: guitar lessons, and the cargo bike for a day.", at: "2026-12-26T09:00:04Z" }] }, do: [clickNamed("Talk")], wait: 700, has: "the cargo bike for a day" },
  { name: "45i-orangecat-bot-yes-narrow", own: "orangecat", app: { width: 400, height: 760 }, set: IN, do: [clickNamed("Talk"), pause(300), clickNamed("Scout"), pause(300), type("Find a room for the winter concert"), enter, pause(700), clickNamed("Yes")], wait: 700, has: "Your yes is given.", yes: () => previews.some((p) => p.name === "orangecat_decide" && p.args.id === "w9" && p.args.decision === "yes") },
  { name: "45e-orangecat-waiting-narrow", own: "orangecat", app: { width: 400, height: 760 }, set: IN, do: [clickStart("Waiting for you")], has: "Anyone can see it.", sees: ".g-primary" },
  { name: "39b-a-new-world", app: true, wait: 900, sees: ".g-desk img", has: "dusk, noon, night, snow", set: { draft: { id: "my-the-winter-light", name: "The winter light", version: 2, png: WORLD } } },
  { name: "39a-his-desktop", app: true, set: { desk: { on: true, png: DESK }, account: { asks: [TYPES] } }, wait: 600, sees: ".g-desk img", has: "may he type this there, and send it?" },
  { name: "37k-privacy-with-a-model-here", app: true, set: { model: "local", models: { ...NOTHING, name: "local", pick: "local:able", choices: ["local:able"] } }, do: [page("Settings"), door("Privacy")], wait: 700, has: "It stays on this computer.", hasNot: "To the online model" },
  { name: "33b-from-their-own-music", do: [type("play Aphex Twin for me"), enter], wait: 1500, has: "Aphex Twin · From your music", hasNot: "Another station" },
  { name: "33-quick-playing", do: [type("play some jazz"), enter], wait: 1500 },
  { name: "24-app-narrow", app: { width: 640, height: 700 }, do: [type("why is it slow?"), enter], wait: 1500 },
  // The quick window, once a conversation starts: where you type moves to the bottom.
  { name: "25-quick-talking", do: [type("why is it slow?"), enter], wait: 1500 },
];

const server = makeServer({ routes, token: TOKEN, uiDir: join(root, "dist"), port: PORT, log: () => {} });
await new Promise((res, rej) => server.once("error", rej).listen(PORT, "127.0.0.1", res));
if (PARTS === 1 && !process.argv[3]) await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
const c = await chrome();
const report = [];
const problems = [];
// Loki's and OrangeCat's windows are ordinary ones: no card, no height to say.
async function ownWindow(st) {
  todos = TODOS();
  await our.forget();
  const { width, height } = { width: 1000, height: 700, ...st.app };
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
  await c.send("Page.navigate", { url: `http://127.0.0.1:${PORT}/own.html?app=${st.own}#t=${TOKEN}` });
  for (let i = 0; i < 60 && !(await c.js(`Boolean(document.querySelector(".o-window, .o-alone h1"))`).catch(() => false)); i++) await sleep(100);
  await sleep(300);
  for (const step of st.do || []) (await step(c), await sleep(250));
  await sleep(st.wait || 500);
  const words = await c.js("document.body.innerText");
  if (st.has && !words.includes(st.has)) problems.push(`${st.name}: "${st.has}" is not in the window: ${words.slice(0, 400)}`);
  if (st.hasNot && words.includes(st.hasNot)) problems.push(`${st.name}: "${st.hasNot}" is still in the window`);
  if (st.yes && !(await st.yes(c))) problems.push(`${st.name}: that is not what the window did (${JSON.stringify(previews)})`);
  if (st.sees && !(await seen(c, st.sees))) problems.push(`${st.name}: ${st.sees} cannot be seen or pressed`);
  if (await c.js("document.documentElement.scrollWidth > innerWidth + 1")) problems.push(`${st.name}: wider than its window`);
  if (await c.js(`location.href.includes("t=")`)) problems.push(`${st.name}: the token stays in the address`);
  report.push({ state: st.name, window: height });
  const shot = await c.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
  await writeFile(join(out, `${st.name}.png`), Buffer.from(shot.data, "base64"));
}
try {
  await c.send("Page.enable");
  await c.send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: 900, deviceScaleFactor: 2, mobile: false });
  for (const st of STATES.filter((s, i) => (process.argv[3] ? s.name.startsWith(process.argv[3]) : i % PARTS === PART - 1))) {
    scenario = { welcome: false, offers: [], card: { items: [], sentence: "" }, proposals: [], model: "claude-cli", ...(st.set || {}) };
    previews = [];
    for (const x of CHATS) delete x.pinned;
    const app = st.app ? { width: 1100, height: 740, ...(typeof st.app === "object" ? st.app : {}) } : null;
    await c.send("Emulation.setDeviceMetricsOverride", { width: app ? app.width : WIDTH, height: app ? app.height : 900, deviceScaleFactor: 2, mobile: false });
    await c.send("Page.navigate", { url: "about:blank" });
    // Before the page loads: a side bar folded in the last state is read at the start.
    await c.send("Storage.clearDataForOrigin", { origin: `http://127.0.0.1:${PORT}`, storageTypes: "all" });
    if (st.own) {
      await ownWindow(st);
      continue;
    }
    await c.send("Page.navigate", { url: `http://127.0.0.1:${PORT}/#t=${TOKEN}` });
    for (let i = 0; i < 60 && !(await c.js(`Boolean(document.querySelector(".g-card .ck-composer textarea"))`).catch(() => false)); i++) await sleep(100);
    // What the window program does when it shows the window, and a desktop behind it.
    await c.js(`sessionStorage.clear(); localStorage.clear(); document.documentElement.style.setProperty("--g-max", "${MAX - 48}px"); document.documentElement.style.background = "linear-gradient(160deg, #1d2433, #3a2c3f 55%, #7a5a4a)"; window.__guide && window.__guide.shown()`);
    if (app) await c.js(`window.__guide.mode("app")`);
    // Night, as Tlonix comes; the states named "day" as a light desktop shows it.
    await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: st.day ? "light" : "dark" }] });
    await sleep(500);
    for (const step of st.do || []) {
      await step(c);
      await sleep(250);
    }
    await sleep(st.wait || 500);
    if (st.then) await c.js(`document.querySelector(${lit(st.then)}).scrollIntoView({ block: "start" })`);
    if (st.then) await sleep(200);
    const says = () => c.js(`document.querySelector(".g-card").innerText`);
    const right = (w) => (!st.has || w.includes(st.has)) && (!st.hasNot || !w.includes(st.hasNot));
    let words = await says();
    // A busy computer gets ten seconds more, not a red mark.
    for (let i = 0; i < 100 && !right(words); i++) (await sleep(100), (words = await says()));
    if (st.has && !words.includes(st.has)) problems.push(`${st.name}: "${st.has}" is not in the window: ${words.slice(0, 300)}`);
    if (st.hasNot && words.includes(st.hasNot)) problems.push(`${st.name}: "${st.hasNot}" is still in the window`);
    if (st.yes && !(await st.yes(c))) problems.push(`${st.name}: that is not what the window did (${JSON.stringify(previews)}, ${listeners.size} listening)`);
    if (st.sees && !(await seen(c, st.sees))) problems.push(`${st.name}: ${st.sees} cannot be seen or pressed`);
    // Out of sight, out of motion: whatever this state turns or breathes stands still.
    const moving = await c.js(`(() => { document.hasFocus = () => false; dispatchEvent(new Event("blur")); const on = document.getAnimations().filter((a) => a.playState === "running" && a.effect.getComputedTiming().iterations === Infinity).map((a) => a.animationName); delete document.hasFocus; dispatchEvent(new Event("focus")); return on; })()`);
    const unseen = await c.js(`[...document.querySelectorAll(".g-proposal, .g-changed, .g-row")].filter((e) => getComputedStyle(e).opacity === "0").map((e) => e.className)`);
    if (unseen.length) problems.push(`${st.name}: ${unseen.join(", ")} is there but cannot be seen`);
    if (moving.length) problems.push(`${st.name}: ${moving.join(", ")} goes on moving while the person is in another window`);
    const m = await c.js(`(() => { const card = document.querySelector(".g-card").getBoundingClientRect(); const veil = getComputedStyle(document.querySelector(".g-veil")); const shadow = getComputedStyle(document.querySelector(".g-card")).boxShadow; return { title: document.title, card: Math.ceil(card.height), top: parseFloat(veil.paddingTop), bottom: parseFloat(veil.paddingBottom), side: parseFloat(veil.paddingLeft), shadow, scroll: document.querySelector(".g-body") ? document.querySelector(".g-body").scrollHeight > document.querySelector(".g-body").clientHeight + 1 : false }; })()`);
    if (app) {
      // The app window is the size the desktop gives it: photographed whole.
      report.push({ state: st.name, window: app.height, card: m.card, scrolls: m.scroll });
      if (m.card > app.height + 1) problems.push(`${st.name}: the app's card (${m.card} px) is taller than its window (${app.height})`);
      const shot = await c.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: app.width, height: app.height, scale: 1 } });
      await writeFile(join(out, `${st.name}.png`), Buffer.from(shot.data, "base64"));
      continue;
    }
    const said = Number(m.title.split(" ").pop());
    const height = Math.min(said, MAX);
    report.push({ state: st.name, window: height, card: m.card, scrolls: m.scroll });
    if (!Number.isFinite(said)) problems.push(`${st.name}: the page did not say its height (title "${m.title}")`);
    if (Math.abs(said - (m.card + m.top + m.bottom)) > 1) problems.push(`${st.name}: the window would be ${said} px but the card and its margin are ${m.card + m.top + m.bottom} px`);
    if (st.idle && said > IDLE_MAX) problems.push(`${st.name}: the idle window is ${said} px; one line is at most ${IDLE_MAX}`);
    if (m.card > MAX - 48 + 1) problems.push(`${st.name}: the card (${m.card} px) is taller than the screen allows (${MAX - 48})`);
    // The shadow's reach (offset + blur + spread of each layer) stays inside the margin.
    const reach = Math.max(0, ...[...m.shadow.matchAll(/(-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px(?! inset)/g)].filter((x) => !/inset/.test(m.shadow.slice(x.index, x.index + x[0].length + 6))).map((x) => Number(x[2]) + Number(x[3]) + Number(x[4])));
    if (reach > m.bottom) problems.push(`${st.name}: the shadow reaches ${reach} px below the card but the margin is ${m.bottom} px, so it would be cut off`);
    const shot = await c.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: WIDTH, height: Math.max(96, height), scale: 1 } });
    await writeFile(join(out, `${st.name}.png`), Buffer.from(shot.data, "base64"));
  }
} finally {
  await c.close();
  server.close();
  server.closeAllConnections();
}
await writeFile(join(out, PARTS === 1 ? "report.json" : `report-${PART}.json`), JSON.stringify(report, null, 2) + "\n");
console.log(report.map((r) => `${r.state.padEnd(22)} window ${String(r.window).padStart(4)} px${r.scrolls ? "  (scrolls inside)" : ""}`).join("\n"));
if (problems.length) {
  console.error(`\n${problems.join("\n")}`);
  process.exit(1);
}
