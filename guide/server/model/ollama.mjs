// A model on this machine, through Ollama's HTTP API on 127.0.0.1. Nothing
// said to Virgil leaves the computer. The model gets the same six catalogue
// tools as every other provider; the guide service runs them.
//
// Made for a laptop's processor, where every token counts:
//   - its instructions never change, so Ollama reads them once (warm) and
//     reuses what it read for every wish that starts the same way;
//   - what changes per wish (the likely settings and their values now) comes
//     with the wish, a few dozen tokens (hint);
//   - the model stays loaded while the session runs on mains power, and for
//     ten minutes after the last wish on battery;
//   - the first change is the answer: after preview there is no second round
//     for a sentence, the window says what changed.

import { PAST_SMALL } from "./limits.mjs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { asks } from "../../shared/match.mjs";
import { ollamaMessage } from "./attachments.mjs";
import { asText, COMPACT_TOOLS } from "./tools.mjs";

const NUDGE = "That changed nothing yet. Call preview now for my wish.";
// Only "no setting fits" is an answer; a small model's reflexive "I can't assist" is asked once more.
const REFUSAL = /\bno (setting|mood)\b/i;
const ANSWERS = {
  play_music: (r) => r?.said,
  open_app: (r) => r?.said,
  try_app: (r) => r?.said,
  search_apps: (r) => r?.apps?.length && "These would do it. Ask me about any of them.",
};
const CHANGES = new Set(["preview", "propose_system_change", "undo", "keep"]);

// Room for the instructions, the tools and four rounds of tool results.
// num_predict: a tool call is a few dozen tokens; a small model that starts
// to ramble is cut off instead of keeping the processor busy for a minute.
const OPTIONS = { temperature: 0, num_ctx: 4096, num_predict: 96 };
// "What does it do?" is answered in a few sentences.
const ANSWER = { ...OPTIONS, num_predict: 240 };

const asFunctions = () => COMPACT_TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));

/** On mains power (or a desktop with no battery): stay loaded. On battery: let go after ten minutes. */
export async function onMains(dir = "/sys/class/power_supply") {
  try {
    const supplies = await readdir(dir);
    let battery = false;
    for (const s of supplies) {
      const type = (await readFile(join(dir, s, "type"), "utf8").catch(() => "")).trim();
      if (type === "Battery") battery = true;
      if (type === "Mains" && (await readFile(join(dir, s, "online"), "utf8").catch(() => "0")).trim() === "1") return true;
    }
    return !battery;
  } catch {
    return true;
  }
}

export class Ollama {
  /**
   * url: Ollama's address; model: its tag; runTool(name, args) runs a
   * catalogue tool; hint(text) adds what the matcher knows to the wish.
   */
  constructor({ url = "http://127.0.0.1:11434", model, systemPrompt, runTool, hint = async () => "", log = () => {}, fetch: f = fetch, mains = onMains, recall = () => "", past = () => null }) {
    this.recall = recall;
    this.past = past;
    this.url = url.replace(/\/$/, "");
    this.model = model;
    this.system = systemPrompt;
    this.runTool = runTool;
    this.hint = hint;
    this.log = log;
    this.fetch = f;
    this.mains = mains;
    this.history = [];
    this.ctl = null;
  }

  async keepAlive() {
    return (await this.mains()) ? -1 : "10m";
  }

  /** Is the service up and the model there? */
  async available() {
    try {
      const r = await this.fetch(`${this.url}/api/tags`, { signal: AbortSignal.timeout(1500) });
      if (!r.ok) return false;
      const { models = [] } = await r.json();
      return models.some((m) => m.name === this.model || m.model === this.model || m.name === `${this.model}:latest`);
    } catch {
      return false;
    }
  }

  /** Load the model and read the instructions and tools once, so a wish only reads itself. */
  async warm() {
    return this.fetch(`${this.url}/api/chat`, {
      method: "POST",
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "system", content: this.system }, { role: "user", content: "." }],
        tools: asFunctions(),
        stream: false,
        think: false,
        keep_alive: await this.keepAlive(),
        options: { ...OPTIONS, num_predict: 1 },
      }),
    })
      .then((r) => r.text())
      .catch(() => {});
  }

  /** Let the model go (the session ends). */
  async close() {
    await this.fetch(`${this.url}/api/generate`, { method: "POST", body: JSON.stringify({ model: this.model, keep_alive: 0 }), signal: AbortSignal.timeout(2000) }).catch(() => {});
  }

  stop() {
    this.ctl?.abort();
  }

  async ask(text, onEvent, attachments = [], beside = "") {
    const at = Date.now();
    let firstToken = null;
    let firstTool = null;
    let said = "";
    let changed = false;
    let nudged = false;
    const question = asks(text);
    const extra = await this.hint(text).catch(() => "");
    const past = this.past(PAST_SMALL); // as much of the conversation as a small model has room for
    const messages = [{ role: "system", content: this.system }, ...(past ?? this.history.slice(-6)), ollamaMessage((past ? "" : this.recall(!this.history.length)) + text + beside + extra, attachments)];
    const keep_alive = await this.keepAlive();
    this.ctl = new AbortController();
    let served;
    try {
      for (let round = 0; round < 4; round++) {
        const r = await this.fetch(`${this.url}/api/chat`, {
          method: "POST",
          signal: this.ctl.signal,
          body: JSON.stringify({ model: this.model, messages, tools: asFunctions(), stream: true, think: false, keep_alive, options: question ? ANSWER : OPTIONS }),
        });
        if (!r.ok) throw new Error(`the local model answered ${r.status}: ${(await r.text()).slice(0, 200)}`);
        let content = "";
        const calls = [];
        let buf = "";
        const decoder = new TextDecoder();
        for await (const chunk of r.body) {
          buf += decoder.decode(chunk, { stream: true });
          let nl;
          while ((nl = buf.indexOf("\n")) >= 0) {
            const line = buf.slice(0, nl).trim();
            buf = buf.slice(nl + 1);
            if (!line) continue;
            const ev = JSON.parse(line);
            if (ev.error) throw new Error(ev.error);
            served = ev.model || served;
            const m = ev.message || {};
            if (m.content) {
              firstToken ??= Date.now() - at;
              content += m.content;
              onEvent({ type: "text", text: m.content });
            }
            for (const c of m.tool_calls || []) calls.push(c);
          }
        }
        said += content;
        messages.push({ role: "assistant", content, ...(calls.length ? { tool_calls: calls } : {}) });
        if (!calls.length) {
          // A line and no change, though nothing says no setting fits: ask once more,
          // for the change. To a question, the line is the answer.
          if (!changed && !nudged && !question && round < 3 && !REFUSAL.test(content)) {
            nudged = true;
            said = "";
            messages.push({ role: "user", content: NUDGE });
            continue;
          }
          break;
        }
        let failed = false;
        for (const c of calls) {
          const name = c.function?.name;
          let args = c.function?.arguments ?? {};
          if (typeof args === "string") args = JSON.parse(args || "{}");
          firstTool ??= Date.now() - at;
          onEvent({ type: "tool", name, input: args });
          let result;
          try {
            result = await this.runTool(name, args);
            if (CHANGES.has(name)) changed = true;
            // Music that plays, an app that is open and apps to choose from are
            // the answer too; asked again, a small model does something else.
            const done = ANSWERS[name]?.(result);
            if (done) {
              changed = true;
              said = done;
            }
          } catch (e) {
            failed = true;
            result = { error: e.message };
          }
          messages.push({ role: "tool", content: asText(result), tool_name: name });
        }
        // The change is the answer; the window says exactly what it was.
        if (changed && !failed) break;
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said });
      return { ok: true, model: served, text: said, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (this.ctl.signal.aborted) return { ok: false, stopped: true };
      return { ok: false, error: e.message };
    } finally {
      this.ctl = null;
    }
  }
}
