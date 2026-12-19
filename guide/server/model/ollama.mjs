// A model on this machine, through Ollama's HTTP API on 127.0.0.1. Nothing
// said to Virgil leaves the computer. The model gets the same six catalogue
// tools as every other provider; the guide service runs them.

import { TOOLS } from "./tools.mjs";

// A small model follows the last thing it read: without this it writes the
// line and changes nothing.
const LOCAL = `

Every wish about the computer: call preview straight away, with 1 to 5 settings from the list and values inside their ranges; a mood (autumn, calm, cosy) is colours, warmth, brightness, the World. You do not need the current values. Only after preview has answered, write the one line. Answering without calling preview changes nothing, so it is wrong.`;

const NUDGE = "That changed nothing yet. Call preview now with the changes for my wish, then write the one line.";
const REFUSAL = /\b(no setting|cannot|can't|can not|not able|unable|isn't possible|not possible)\b/i;

// Room for the instructions, the tools and four rounds of tool results.
const OPTIONS = { temperature: 0.2, num_ctx: 8192 };

const asFunctions = () => TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.inputSchema } }));

export class Ollama {
  /** url: Ollama's address; model: its tag; runTool(name, args) runs a catalogue tool. */
  constructor({ url = "http://127.0.0.1:11434", model, systemPrompt, runTool, log = () => {}, fetch: f = fetch }) {
    this.url = url.replace(/\/$/, "");
    this.model = model;
    this.system = systemPrompt;
    this.runTool = runTool;
    this.log = log;
    this.fetch = f;
    this.history = [];
    this.ctl = null;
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

  /**
   * Load the model and read the instructions and tools once, so the first
   * wish only reads itself: on a laptop's processor the instructions alone
   * take most of a minute, and Ollama keeps what it has read for the next
   * request that starts the same way.
   */
  warm() {
    return this.fetch(`${this.url}/api/chat`, {
      method: "POST",
      body: JSON.stringify({
        model: this.model,
        messages: [{ role: "system", content: this.system + LOCAL }, { role: "user", content: "." }],
        tools: asFunctions(),
        stream: false,
        think: false,
        keep_alive: "30m",
        options: { ...OPTIONS, num_predict: 1 },
      }),
    })
      .then((r) => r.text())
      .catch(() => {});
  }

  stop() {
    this.ctl?.abort();
  }

  async ask(text, onEvent) {
    const at = Date.now();
    let firstToken = null;
    let firstTool = null;
    let said = "";
    let changed = false;
    let nudged = false;
    const messages = [{ role: "system", content: this.system + LOCAL }, ...this.history.slice(-8), { role: "user", content: text }];
    this.ctl = new AbortController();
    try {
      for (let round = 0; round < 4; round++) {
        const r = await this.fetch(`${this.url}/api/chat`, {
          method: "POST",
          signal: this.ctl.signal,
          body: JSON.stringify({ model: this.model, messages, tools: asFunctions(), stream: true, think: false, keep_alive: "30m", options: OPTIONS }),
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
          // A line and no change, though nothing says no setting fits: ask once more, for the change.
          if (!changed && !nudged && round < 3 && !REFUSAL.test(content)) {
            nudged = true;
            said = "";
            messages.push({ role: "user", content: NUDGE });
            continue;
          }
          break;
        }
        for (const c of calls) {
          const name = c.function?.name;
          let args = c.function?.arguments ?? {};
          if (typeof args === "string") args = JSON.parse(args || "{}");
          firstTool ??= Date.now() - at;
          if (name === "preview" || name === "propose_system_change" || name === "undo" || name === "keep") changed = true;
          onEvent({ type: "tool", name, input: args });
          let result;
          try {
            result = await this.runTool(name, args);
          } catch (e) {
            result = { error: e.message };
          }
          messages.push({ role: "tool", content: JSON.stringify(result), tool_name: name });
        }
      }
      this.history.push({ role: "user", content: text }, { role: "assistant", content: said });
      return { ok: true, text: said, firstToken, firstTool, ms: Date.now() - at };
    } catch (e) {
      if (this.ctl.signal.aborted) return { ok: false, stopped: true };
      return { ok: false, error: e.message };
    } finally {
      this.ctl = null;
    }
  }
}
