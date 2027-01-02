import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { byokVendor } from "@bitbaum/ai-kit/byok";
import { classify, couldBeDiagnostic, when } from "./outof.mjs";

export const DEFAULT_ORDER = ["claude-cli", "codex-cli", "own:anthropic", "own:openai", "own:xai", "free", "ollama", "openai-compat", "chatgpt"];
const names = { "claude-cli": "Claude Code", "codex-cli": "Codex", chatgpt: "ChatGPT", free: "OpenRouter", ollama: "Ollama", "openai-compat": "OpenAI-compatible server", "api-key": "Anthropic API", local: "Ollama" };
export const engineName = (id) => names[id] ?? byokVendor(id.slice(4))?.label ?? id;
export const NO_ANSWER = "Virgil couldn’t get an answer. Settings by name still work.";
const funding = { "codex-cli": "subscription", chatgpt: "subscription", free: "free", local: "on this computer", ollama: "on this computer", "openai-compat": "on this computer" };

function engineFunding(id, provider) {
  if (provider.auth) return provider.auth;
  if (id !== "claude-cli") return funding[id] ?? "key";
  if (provider.plan == null) return "payment source not reported";
  return provider.plan ? "subscription" : "key";
}

export function engineSettings(saved) {
  const order = Array.isArray(saved?.order) ? saved.order.filter((id) => DEFAULT_ORDER.includes(id)) : [];
  const off = Array.isArray(saved?.off) ? saved.off.filter((id) => DEFAULT_ORDER.includes(id)) : ["own:xai", "chatgpt"];
  return { order: [...new Set([...order, ...DEFAULT_ORDER])], off: [...new Set(off)], switching: saved?.switching !== false };
}

const down = ({ id, until }) => `${engineName(id)} is out${until ? ` until ${when(until)}` : ""}`;

export function answerLabel(id, auth, model, tools = true) {
  return `${engineName(id)} · ${auth} · ${model || "model not reported"}${tools ? "" : " · answers only"}`;
}

/** Only an engine id and its known reset time survive a restart. */
export class Cooldowns {
  constructor(file, log = () => {}) {
    Object.assign(this, { file, log, resets: new Map(), writes: Promise.resolve() });
  }
  async load() {
    if (!this.file) return;
    const saved = await readFile(this.file, "utf8").then(JSON.parse).catch(() => null);
    for (const id of [...DEFAULT_ORDER, "api-key", "local"])
      if (Number.isFinite(saved?.[id]) && saved[id] > Date.now()) this.resets.set(id, saved[id]);
  }
  until(id) {
    const until = this.resets.get(id);
    if (until > Date.now()) return until;
    this.resets.delete(id);
    return null;
  }
  note(id, until) {
    if (!(until > Date.now())) return;
    this.resets.set(id, until);
    if (!this.file) return;
    const file = this.file;
    this.writes = this.writes.then(async () => {
      const current = Object.fromEntries([...this.resets].filter(([, until]) => until > Date.now()));
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(file + ".new", JSON.stringify(current) + "\n", { mode: 0o600 });
      await rename(file + ".new", file);
    }).catch((e) => this.log(`engine resets: ${e.message}`));
    return this.writes;
  }
}

// Treat new tools as potentially effectful until reviewed. The service runs
// this guard for API calls AND MCP calls, including ones still in flight.
const OBSERVE = new Set(["search_settings", "search_apps", "list_worlds", "read_setting", "installed_apps", "search_web",
  "read_page", "look_up_law", "my_products", "system_status", "read_config", "nix_option", "search_packages", "list_changes", "look_at_screen"]);

export class TurnActions {
  prior = new Map();
  current = new Map();

  async run(name, call) {
    if (OBSERVE.has(name)) return call();
    if (this.prior.size) return { already: `An earlier engine already attempted actions for this request. Continue in words or read state to verify what happened.` };
    const pending = Promise.resolve().then(call);
    const calls = this.current.get(name) ?? [];
    calls.push(pending.then((result) => {
      const applied = typeof result?.applied === "string" ? result.applied.slice(0, 400) : null;
      return applied ? `applied ${applied}` : result?.error ? "returned an error, effects may still exist" : "returned a result";
    }));
    this.current.set(name, calls);
    return pending;
  }

  async next() {
    const calls = [...this.current];
    for (const [name, pending] of calls) {
      const results = await Promise.allSettled(pending);
      this.prior.set(name, results.map((r) => r.status === "fulfilled" ? r.value : "was interrupted, effects may still exist"));
    }
    this.current.clear();
    return this.prior.size ? `\n\nVirgil already called these tools for this request: ${[...this.prior].map(([name, outcomes]) => `${name} (${outcomes.join("; ")})`).join(", ")}. Effects may already exist. Continue in words or read state to verify. Do not repeat or substitute any action.` : "";
  }

}

export class Engines {
  constructor({ candidates, first, explicit, settings, cooldowns, log = () => {} }) {
    Object.assign(this, { candidates, first, explicit, settings: engineSettings(settings), cooldowns, log, active: null, last: null, ready: new Map(), stopped: false, generation: 0 });
  }
  get name() {
    return this.last?.[0] ?? this.first ?? (this.candidates.size ? "auto" : "none");
  }
  order() {
    const { order, off, switching } = this.settings;
    const first = this.first && (this.explicit || !off.includes(this.first)) ? [this.first] : [];
    const sequence = this.first === "local" ? first : [...new Set([...first, ...order.filter((id) => !off.includes(id) && !this.candidates.get(id)?.pinOnly)])];
    return !switching && first.length ? first : sequence;
  }
  async available(id) {
    const p = this.candidates.get(id);
    if (!p) return false;
    try {
      const ready = p.available ? await p.available() : true;
      this.ready.set(id, Boolean(ready));
      return ready;
    } catch (e) {
      this.log(`${engineName(id)} availability: ${e.message}`);
      this.ready.set(id, false);
      return false;
    }
  }
  async status() {
    await Promise.all(this.settings.order.map((id) => this.cooldowns.until(id) ? null : this.available(id)));
    return this.view();
  }
  view() {
    return this.settings.order.map((id) => {
      const until = this.cooldowns.until(id);
      return { id, name: engineName(id), state: until ? `Out until ${when(until)}` : this.ready.get(id) ? "Ready" : "Not set up", enabled: !this.settings.off.includes(id) };
    });
  }
  warm() {
    const id = this.order()[0];
    const generation = this.generation;
    if (id && !this.cooldowns.until(id)) void this.available(id).then((ok) => {
      if (ok && generation === this.generation && !this.active) this.candidates.get(id).warm?.();
    }).catch((e) => this.log(`engine warm: ${e.message}`));
  }
  stop() {
    this.stopped = true;
    this.generation++;
    this.active?.stop?.();
    if (!this.active) this.last?.[1].stop?.();
  }
  async close() {
    this.stop();
    await Promise.all([...this.candidates.values()].map((p) => p.close?.() ?? p.stop?.()));
  }
  acceptsMcp(session) {
    return this.active?.acceptsMcp?.(session) === true;
  }
  async look(q) {
    return (await (this.active ?? this.last?.[1])?.look?.(q)) ?? null;
  }
  async ask(text, onEvent = () => {}, attachments, beside = "", actions, wasStopped = () => false) {
    this.stopped = false;
    this.generation++;
    const stopped = () => this.stopped || wasStopped();
    const out = [];
    const attempts = [];
    let attempted = false;
    let previous = null;
    let nextContext = "";
    for (const id of this.order()) {
      if (stopped()) break;
      const until = this.cooldowns.until(id);
      if (until) {
        out.push({ id, until });
        if (!this.settings.switching) break;
        continue;
      }
      if (!(await this.available(id)) || stopped()) continue;
      const p = this.candidates.get(id);
      if (attempted) {
        nextContext = await actions?.next() ?? "";
        if (stopped()) break;
        // A warm model could have missed turns answered by another engine.
        p.stop?.();
      } else if (this.last?.[1] !== p && this.last) {
        this.last[1].stop?.();
      }
      attempted = true;
      this.active = p;
      let streamed = "";
      let sent = false;
      let r;
      try {
        r = await p.ask(text, (ev) => {
          if (stopped()) return;
          // Even a successful CLI result can consist entirely of a quota line.
          if (ev.type !== "text") return onEvent(ev);
          streamed += ev.text;
          if (sent) onEvent(ev);
          else if (!couldBeDiagnostic(streamed)) {
            sent = true;
            onEvent({ type: "text", text: streamed });
          }
        }, attachments, beside + nextContext);
      } catch (e) {
        r = { ok: false, error: e.message, code: e.code };
      } finally {
        this.active = null;
      }
      if (stopped() || r.stopped) return { ok: false, stopped: true, used: r.used, attempts };
      const failure = classify(r.ok ? { ...r, text: r.text || streamed } : r);
      if (r.ok && failure.kind === "other") {
        this.last = [id, p];
        const auth = engineFunding(id, p);
        const notice = out.length ? `${down(out[0])}, so ${engineName(id)} answered.`
          : previous ? `${engineName(previous)} couldn’t answer, so ${engineName(id)} answered.` : "";
        const answer = r.text || streamed;
        if (answer && !sent) onEvent({ type: "text", text: answer });
        return { ...r, text: answer, provider: id, attempts, notice, label: answerLabel(id, auth, r.model, id !== "codex-cli") };
      }
      if (r.used) attempts.push({ used: r.used, model: r.model });
      if (sent) onEvent({ type: "reset" });
      p.stop?.(); // the next use will recall the whole path, without the failed turn
      const diagnostic = [r.code, r.error, r.detail].filter(Boolean).join(" ");
      this.log(`engine ${id} (${failure.kind}): ${diagnostic || r.text || streamed}`);
      if (failure.kind !== "other") {
        out.push({ id, until: failure.until });
        await this.cooldowns.note(id, failure.until);
      } else previous ??= id;
      if (!this.settings.switching) break;
    }
    if (stopped()) return { ok: false, stopped: true, attempts };
    const textOut = out.length ? `${out.map(down).join("; ")}. ${attempted && previous ? "No other AI could answer." : "No other AI is ready."} Settings by name still work.`
      : attempted ? NO_ANSWER
      : this.first && (!this.settings.switching || this.first === "local") ? "The chosen engine isn’t available. Settings by name still work."
      : "No AI is set up. Settings by name still work.";
    onEvent({ type: "text", text: textOut });
    return { ok: true, text: textOut, offer: "localModel", unavailable: true, provider: "none", attempts };
  }
}

// An allowlist for the window and the spoken reply. Provider diagnostics can
// include server bodies and headers, which belong in the service log only.
export function publicAnswer(r, text) {
  const { ok, stopped, unavailable, provider, model, label, notice, offer, used, drew, ms, firstToken, firstTool } = r;
  return { ok, stopped, unavailable, provider, model, label, notice, offer, used, drew, ms, firstToken, firstTool, text };
}

export function spokenAnswer(r) {
  return [r.notice, r.text || NO_ANSWER].filter(Boolean).join(" ");
}
