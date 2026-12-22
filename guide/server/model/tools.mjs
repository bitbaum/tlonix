// The only things a model can do: the catalogue's tools. Shared by the MCP
// server (for the Claude CLI) and any other provider. Every value goes
// through the same validation as a slider in the window.

import { match, normalise } from "../../shared/match.mjs";
import { CURATED_APPS, searchApps } from "../apps.mjs";
import { say } from "../catalogue.mjs";
import { applyMood } from "../moods.mjs";

export const TOOLS = [
  {
    name: "search_settings",
    description: "Find settings for a wish in everyday words. Returns ids, names, types and current values.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
  },
  {
    name: "search_apps",
    description: "Search the curated creator app catalogue (browsers, editors/IDEs, Blender, GIMP, Inkscape, Krita, Kdenlive/DaVinci, OBS, Ardour, LibreOffice, Steam, Rust, Python, Go, Node, Docker/Podman, Tailscale, Tor Browser, SimpleX, terminals). Any valid nixpkgs package attribute can also be proposed directly with propose_system_change.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Keywords or app name, e.g. video editing, blender, privacy, browser, rust" },
        category: { type: "string", description: "Optional category: browsers, privacy, editors, creative, media, office, gaming, dev, terminals" },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_worlds",
    description: "List all Tlonix Worlds (plus today's rotating World and sky-only mode) along with the currently active World and desktop look.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "read_setting",
    description: "Read one setting: its current value and, for choices that come from the machine, the options.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
  },
  {
    name: "preview",
    description: "Apply user-level settings live, as a preview the person can keep or undo: a mood from the list by its id (mood), or the settings themselves (changes — including world, wallpaperLook, or listeningRoom), or both. Call it once with everything a wish needs.",
    inputSchema: {
      type: "object",
      properties: {
        mood: { type: "string", description: "A mood id from the list, e.g. autumn" },
        changes: {
          type: "array",
          minItems: 1,
          maxItems: 8,
          items: {
            type: "object",
            properties: { id: { type: "string" }, value: { type: ["number", "string", "boolean", "array"], items: { type: "string" } } },
            required: ["id", "value"],
            additionalProperties: false,
          },
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "keep",
    description: "Keep the previewed changes (writes them into the machine's configuration). Only when the person asks to keep them.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "undo",
    description: "Undo every previewed change that has not been kept.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "propose_system_change",
    description: "Propose a declarative, reversible system change: install any curated or nixpkgs app (kind install, value = nixpkgs attr or curated name, e.g. blender, obs-studio, kdePackages.kdenlive), switch default terminal (kind terminal, value = kitty-zellij | ghostty | alacritty | wezterm | konsole), set the time zone (kind timezone, value = e.g. Europe/Zurich), system language (kind language, value = e.g. de_CH.UTF-8) or battery charge limit (kind chargeLimit, value = e.g. 80). The window builds it first and asks the person to approve; nothing changes without them.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["install", "timezone", "language", "chargeLimit", "terminal"] }, value: { type: "string" } },
      required: ["kind", "value"],
      additionalProperties: false,
    },
  },
];

function brief(s) {
  const out = { id: s.id, name: s.name, type: s.type };
  if (s.type === "number") Object.assign(out, { min: s.min, max: s.max, step: s.step, unit: s.unit });
  if (s.options) out.options = s.options.map((o) => o.value);
  if (s.level === "system") out.level = "system";
  return out;
}

/** Run a tool. Returns plain data; throws with a message the model can read. */
/** What a small model writes, read kindly: "silver" for the Silver accent, "80" for 80. */
function coerce(s, v) {
  if (s.type === "number" && typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  if (s.type === "toggle" && (v === "true" || v === "false")) return v === "true";
  if (s.options && typeof v !== "object") {
    const raw = typeof v === "string" && s.aliases?.[v.toLowerCase()] ? s.aliases[v.toLowerCase()] : v;
    const o = s.options.find((x) => String(x.value) === String(raw) || normalise(x.label) === normalise(String(raw)));
    if (o) return o.value;
  }
  return v;
}

/** The changes of a preview call, in any of the shapes models write, split into what can be applied and what cannot. */
async function readChanges(args, state, moods) {
  let list = args.changes;
  if (list && !Array.isArray(list) && typeof list === "object") list = Object.entries(list).map(([id, value]) => ({ id, value }));
  list = (Array.isArray(list) ? list : []).filter((c) => c && typeof c === "object");
  let mood = typeof args.mood === "string" ? args.mood : null;
  const ok = [];
  const skipped = [];
  for (const c of list) {
    if (c.id === "mood") {
      if (!mood && moods?.byId.has(c.value)) mood = c.value;
      continue;
    }
    try {
      const s = state.setting(String(c.id));
      if (s.level !== "user") throw new Error("changes the system; use propose_system_change");
      const value = coerce(s, c.value);
      await state.check(s.id, value);
      ok.push({ id: s.id, value });
    } catch (e) {
      skipped.push(`${c.id}: ${e.message}`);
    }
  }
  if (mood && !moods?.byId.has(mood)) {
    skipped.push(`no mood "${mood}"; the moods are listed in your instructions`);
    mood = null;
  }
  return { mood, ok, skipped };
}

export async function runTool(name, args, { state, system, catalogue, moods }) {
  switch (name) {
    case "search_settings": {
      const hits = match(catalogue.settings, String(args.query || ""), { min: 0.35, limit: 6 });
      const out = [];
      for (const { setting } of hits) {
        const b = brief(setting);
        if (setting.level === "user") b.current = await state.read(setting.id).catch(() => null);
        out.push(b);
      }
      return out.length ? out : { none: "no setting matches; see the list in your instructions" };
    }
    case "search_apps": {
      const apps = searchApps(args.query || "", { category: args.category || "", limit: 12 });
      const categories = [...new Set(CURATED_APPS.map((a) => a.category))];
      return {
        apps,
        categories,
        note: "Propose any curated app or any valid nixpkgs attribute path with propose_system_change({ kind: 'install', value: '<attr>' }).",
      };
    }
    case "list_worlds": {
      const ws = catalogue.byId.get("world");
      const ls = catalogue.byId.get("wallpaperLook");
      const [currentWorld, currentLook] = await Promise.all([
        ws ? state.read("world").catch(() => null) : null,
        ls ? state.read("wallpaperLook").catch(() => null) : null,
      ]);
      return {
        currentWorld,
        currentLook,
        worlds: (ws?.options || []).map((o) => ({ id: o.value, name: o.label })),
        looks: (ls?.options || []).map((o) => ({ id: o.value, name: o.label })),
        aliases: ws?.aliases || { today: "auto", none: "drawn" },
      };
    }
    case "read_setting": {
      const s = state.setting(String(args.id));
      const b = brief(s);
      const v = await state.read(s.id).catch((e) => ({ error: e.message }));
      b.current = v;
      if (s.optionsFrom) b.options = (await state.options(s.id)).slice(0, 40).map((o) => ({ value: o.value, label: o.label }));
      b.said = say(s, v, b.options);
      return b;
    }
    case "preview": {
      // Whatever can be applied is; what cannot is said back, so one bad value does not lose the wish.
      const { mood, ok, skipped } = await readChanges(args, state, moods);
      if (!mood && !ok.length) throw new Error(skipped.join("; ") || "preview needs a mood or changes");
      let card = null;
      if (mood) card = await applyMood(state, moods, mood);
      if (ok.length) card = await state.preview(ok, "model");
      return { applied: card.sentence, ...(skipped.length ? { skipped } : {}), note: "Shown to the person with Keep and Undo." };
    }
    case "keep":
      return await state.keep();
    case "undo":
      return await state.undoPending();
    case "propose_system_change": {
      const p = await system.propose({ kind: args.kind, value: args.value }, "model");
      system.build(p.id).catch(() => {});
      return { proposed: p.sentence, note: "The window is building it and will ask the person to approve." };
    }
    default:
      throw new Error(`unknown tool ${name}`);
  }
}
