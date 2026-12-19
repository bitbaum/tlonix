// The only things a model can do: the catalogue's tools. Shared by the MCP
// server (for the Claude CLI) and any other provider. Every value goes
// through the same validation as a slider in the window.

import { match } from "../../shared/match.mjs";
import { say } from "../catalogue.mjs";

export const TOOLS = [
  {
    name: "search_settings",
    description: "Find settings for a wish in everyday words. Returns ids, names, types and current values.",
    inputSchema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
  },
  {
    name: "read_setting",
    description: "Read one setting: its current value and, for choices that come from the machine, the options.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
  },
  {
    name: "preview",
    description: "Apply one or more user-level settings live, as a preview the person can keep or undo. Call it once with all the changes a wish needs.",
    inputSchema: {
      type: "object",
      properties: {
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
      required: ["changes"],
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
    description: "Propose a system-level change: install an app (kind install, value = the nixpkgs package name, e.g. vlc) or set the time zone (kind timezone, value = e.g. Europe/Zurich). The window builds it and asks the person to approve; nothing changes without them.",
    inputSchema: {
      type: "object",
      properties: { kind: { type: "string", enum: ["install", "timezone"] }, value: { type: "string" } },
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
export async function runTool(name, args, { state, system, catalogue }) {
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
      const card = await state.preview(args.changes || [], "model");
      return { applied: card.sentence, note: "Shown to the person with Keep and Undo." };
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
