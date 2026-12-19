// A model on this machine, through Ollama's HTTP API on 127.0.0.1. Nothing
// said to Virgil leaves the computer. The model gets the same six catalogue
// tools as every other provider; the guide service runs them.

import { TOOLS } from "./tools.mjs";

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

  /** Load the model into memory so the first wish does not wait for it. */
  warm() {
    this.fetch(`${this.url}/api/generate`, { method: "POST", body: JSON.stringify({ model: this.model, prompt: "", keep_alive: "30m" }) }).catch(() => {});
  }

  stop() {
    this.ctl?.abort();
  }

  async ask(text, onEvent) {
    const at = Date.now();
    let firstToken = null;
    let firstTool = null;
    let said = "";
    const messages = [{ role: "system", content: this.system }, ...this.history.slice(-8), { role: "user", content: text }];
    this.ctl = new AbortController();
    try {
      for (let round = 0; round < 4; round++) {
        const r = await this.fetch(`${this.url}/api/chat`, {
          method: "POST",
          signal: this.ctl.signal,
          body: JSON.stringify({ model: this.model, messages, tools: asFunctions(), stream: true, think: false, keep_alive: "30m", options: { temperature: 0.2 } }),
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
        if (!calls.length) break;
        for (const c of calls) {
          const name = c.function?.name;
          let args = c.function?.arguments ?? {};
          if (typeof args === "string") args = JSON.parse(args || "{}");
          firstTool ??= Date.now() - at;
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
